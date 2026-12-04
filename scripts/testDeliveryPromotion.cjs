const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, name => load(path.resolve(path.dirname(file), name + '.ts')));
  return mod.exports;
}
const { applyDeliveryPromotion } = load('lib/delivery-promotion.ts');
const { isValidBoundary, isInsideDeliveryZone } = load('lib/delivery-zone.ts');
const { calculateMaxDeliveryFee, calculateDeliveryFee, getDeliveryFeeForDistance } = load('lib/delivery-fee.ts');
// Synthetic test area, not a real Ogrute boundary.
const zone = { enabled: true, points: [{lat:6,lng:7},{lat:6,lng:8},{lat:7,lng:8},{lat:7,lng:7}] };
const destination = { address: 'Enugu Ezike, Enugu State, Nigeria', customerCoords: {lat:6.5,lng:7.5} };
const outside = { address: 'Ogrute', customerCoords: {lat:8,lng:7.5} };
const start = Date.parse('2026-12-01T00:00:00+01:00');
const lastSecond = Date.parse('2026-12-10T23:59:59+01:00');
const cutoff = Date.parse('2026-12-11T00:00:00+01:00');
assert.ok(isValidBoundary(zone.points));
assert.equal(isValidBoundary([]), false);
assert.equal(isValidBoundary([{lat:6,lng:7},{lat:6,lng:7},{lat:7,lng:8}]), false);
assert.equal(isValidBoundary([{lat:6,lng:7},{lat:7,lng:8},{lat:6,lng:8},{lat:7,lng:7}]), false);
assert.equal(isValidBoundary([{lat:6,lng:7},{lat:7,lng:8},{lat:8,lng:9}]), false);
assert.equal(isValidBoundary([{lat:91,lng:7},...zone.points]), false);
for (const customerCoords of [{lat:6,lng:7.5},{lat:6,lng:7},{lat:6.5,lng:7.5}]) {
  assert.equal(isInsideDeliveryZone(customerCoords, zone), true);
}
assert.equal(isInsideDeliveryZone(outside.customerCoords, zone), false);
assert.equal(isInsideDeliveryZone({lat:NaN,lng:7}, zone), false);
assert.equal(isInsideDeliveryZone(destination.customerCoords, {...zone,enabled:false}), false);
// Concave polygons: a point in the cutout must remain outside.
const concave = {enabled:true,points:[{lat:0,lng:0},{lat:0,lng:2},{lat:1,lng:1},{lat:2,lng:2},{lat:2,lng:0}]};
assert.ok(isValidBoundary(concave.points));
assert.equal(isInsideDeliveryZone({lat:1,lng:1.8}, concave), false);
assert.equal(isInsideDeliveryZone({lat:1,lng:0.5}, concave), true);
for (const fee of [1000, 2500, 5000, 7500, 10000]) {
  assert.equal(applyDeliveryPromotion(fee, destination, start - 1, zone), fee);
  assert.equal(applyDeliveryPromotion(fee, destination, start, zone), 0);
  assert.equal(applyDeliveryPromotion(fee, destination, lastSecond, zone), 0);
  assert.equal(applyDeliveryPromotion(fee, destination, cutoff, zone), fee);
  assert.equal(applyDeliveryPromotion(fee, outside, start, zone), fee);
  assert.equal(applyDeliveryPromotion(fee, {address:'Ogrute'}, start, zone), fee);
  assert.equal(applyDeliveryPromotion(fee, destination, start, null), fee);
  assert.equal(applyDeliveryPromotion(fee, destination, start, {...zone,enabled:false}), fee);
}
assert.equal(applyDeliveryPromotion(1000,destination,Date.parse('2026-11-30T23:00:00Z'),zone),0);
assert.equal(applyDeliveryPromotion(1000,destination,Date.parse('2026-12-10T23:00:00Z'),zone),1000);
assert.equal(calculateDeliveryFee([7.5,6.45],6.45,7.5).distanceKm,0);
assert.equal(calculateDeliveryFee([7.5,6.45],6.45,7.5).fee,1000);
assert.equal(calculateDeliveryFee([7.5,6.45],6.451,7.501).fee,1000);
assert.equal(calculateMaxDeliveryFee([],6.45,7.5).fee,1000);
assert.equal(calculateMaxDeliveryFee([{coordinates:[0,0]}],6.45,7.5).fee,1000);
assert.throws(()=>calculateDeliveryFee([NaN,6.45],6.45,7.5),/Invalid delivery coordinates/);
assert.throws(()=>getDeliveryFeeForDistance(NaN),/Invalid delivery distance/);
const stores=[{coordinates:[7.5,6.45]},{coordinates:[7.6,6.6]}];
assert.equal(calculateMaxDeliveryFee(stores,6.46,7.51).fee,Math.max(...stores.map(s=>calculateDeliveryFee(s.coordinates,6.46,7.51).fee)));
console.log('Delivery checks passed: polygon validation, edges, concave areas, coordinate-only eligibility, disabled/unconfigured areas, Nigeria-time cutoff, local and multi-store rates.');

// Exercise route authorization and validation without a database or network.
async function testRoute() {
  let role = null;
  let writes = 0;
  let saved;
  const mocks = {
    'next/server': { NextResponse: { json: (body, init = {}) => ({ body, status: init.status || 200 }) } },
    '@/lib/auth': { getUserFromCookies: async () => role ? {role} : null },
    '@/lib/delivery-zone-store': { getDeliveryZone: async () => zone },
    '@/lib/delivery-zone': { isValidBoundary },
    '@/models/DeliveryZone': { __esModule: true, default: { findByIdAndUpdate: async (id, update) => { assert.equal(id,'ogrute'); writes++; saved=update.$set; } } },
    '@/lib/db': { connectToDB: async () => {} },
  };
  const js = ts.transpileModule(fs.readFileSync('app/api/delivery-zone/route.ts','utf8'), {
    compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020},
  }).outputText;
  const mod = {exports:{}};
  new Function('module','exports','require',js)(mod, mod.exports, name => {
    assert.ok(name in mocks, 'Unexpected route dependency: '+name); return mocks[name];
  });
  const route = mod.exports;
  const request = body => ({json:async()=>body});
  assert.equal((await route.PUT(request(zone))).status,403);
  role='buyer';
  assert.equal((await route.PUT(request(zone))).status,403);
  assert.equal(writes,0);
  role='admin';
  assert.equal((await route.PUT(request({enabled:true,points:[]}))).status,400);
  assert.equal((await route.PUT(request({enabled:'true',points:zone.points}))).status,400);
  assert.equal(writes,0);
  assert.equal((await route.PUT(request(zone))).status,200);
  assert.deepEqual(saved,zone);
  assert.equal((await route.PUT(request({enabled:false,points:[]}))).status,200);
  assert.equal(saved.enabled,false);
  assert.deepEqual((await route.GET()).body,zone);
  console.log('Delivery area API checks passed: admin-only writes, invalid boundary rejection, saving, disabling, and public reads.');
}
testRoute().catch(error=>{console.error(error);process.exitCode=1});
