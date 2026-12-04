const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

// Exercise notification behavior without a database, credentials, or live messages.
const notices = new Map();
let paid = true;
let sends = 0;
let mode = "success";
let lastPayload;
const warnings = [];
const token = "fake-test-token";
process.env.TELEGRAM_BOT_TOKEN = token;
process.env.TELEGRAM_CHAT_ID = "123";
process.env.NEXT_PUBLIC_APP_URL = "https://easylife.com.ng";

const mainOrder = { orderNumber: "ORD-1", grandTotal: 12500, subOrders: ["sub-1"], shippingInfo: { firstName: "Ada", lastName: "Obi" } };
const mocks = {
  "@/lib/db": { connectToDB: async () => {} },
  "@/models/MainOrder": { findOne: (filter) => {
    assert.equal(filter.paymentStatus, "paid");
    return { select: () => ({ lean: async () => paid ? mainOrder : null }) };
  } },
  "@/models/Order": { find: () => ({ select: () => ({ lean: async () => [{ storeId: "store-1" }] }) }) },
  "@/models/Store": { find: () => ({ select: () => ({ lean: async () => [{ name: "Test Store" }] }) }) },
  "@/models/OrderNotification": {
    updateOne: async (filter, update, options) => {
      const old = notices.get(filter._id);
      if (options?.upsert && !old) notices.set(filter._id, { ...update.$setOnInsert });
      else if (old && (!filter.status || old.status === filter.status)) Object.assign(old, update.$set);
    },
    findOneAndUpdate: async (filter, update) => {
      const old = notices.get(filter._id);
      if (!old || !filter.status.$in.includes(old.status)) return null;
      Object.assign(old, update.$set);
      return old;
    },
  },
};

function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", "console", code)(
    (name) => mocks[name] || require(name), mod, mod.exports,
    { warn: (...values) => warnings.push(JSON.stringify(values)) },
  );
  return mod.exports;
}
mocks["@/lib/user-name"] = load("lib/user-name.ts");
global.fetch = async (_url, options) => {
  sends++;
  lastPayload = JSON.parse(options.body);
  assert.equal(options.method, "POST");
  if (mode === "timeout") throw new Error(`Network timeout at ${token}`);
  return mode === "rejected"
    ? { ok: false, status: 429, json: async () => ({ ok: false }) }
    : { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }) };
};

(async () => {
  const { notifyPaidOrder } = load("lib/notifications/telegram.ts");
  delete process.env.TELEGRAM_BOT_TOKEN;
  assert.equal(await notifyPaidOrder("disabled"), "disabled");
  assert.equal(sends, 0);
  process.env.TELEGRAM_BOT_TOKEN = token;
  paid = false;
  assert.equal(await notifyPaidOrder("unpaid"), "not-paid");
  assert.equal(sends, 0);
  paid = true;

  const results = await Promise.all([notifyPaidOrder("race"), notifyPaidOrder("race")]);
  assert.deepEqual(results.sort(), ["already-claimed", "sent"]);
  assert.equal(sends, 1);
  assert.equal(await notifyPaidOrder("race"), "already-claimed");
  assert.equal(sends, 1);
  assert.match(lastPayload.text, /ORD-1/);
  assert.match(lastPayload.text, /Test Store/);
  assert.match(lastPayload.text, /Ada Obi/);
  assert.match(lastPayload.text, /12,500/);
  assert.match(lastPayload.text, /https:\/\/easylife.com.ng\/dashboard\/admin\/orders/);
  assert.equal(lastPayload.chat_id, "123");

  mode = "rejected";
  assert.equal(await notifyPaidOrder("rejected"), "failed");
  mode = "success";
  assert.equal(await notifyPaidOrder("rejected"), "sent");

  mode = "timeout";
  assert.equal(await notifyPaidOrder("timeout"), "uncertain");
  const before = sends;
  assert.equal(await notifyPaidOrder("timeout"), "already-claimed");
  assert.equal(sends, before);
  assert.ok(warnings.every((warning) => !warning.includes(token)));

  for (const file of ["app/api/paystack/verify/route.ts", "app/api/webhooks/paystack/route.ts"]) {
    const source = fs.readFileSync(file, "utf8");
    assert.match(source, /commitTransaction\(\)[\s\S]{0,100}await notifyPaidOrder\(reference\)/);
    assert.equal((source.match(/await notifyPaidOrder\(reference\)/g) || []).length, 2);
  }
  console.log("Telegram checks passed: paid-only delivery, message contents, concurrent/duplicate protection, rejection retry, ambiguous timeout protection, secret-safe logging, and post-commit wiring.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
