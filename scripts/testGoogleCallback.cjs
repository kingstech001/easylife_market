const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = ts.transpileModule(fs.readFileSync('app/api/auth/google/callback/route.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
async function run(scenario) {
  const logs=[];
  const user={_id:{toString:()=> 'user-id'},email:'buyer@example.com',role:'buyer',firstName:'Buyer',lastName:''};
  const response = url => ({url:String(url),headers:{set(){}},cookies:{set(){}}});
  const mocks={
    'next/server':{NextResponse:{redirect:response}},
    'jose':{createRemoteJWKSet:()=>({}),jwtVerify:async()=>({payload:{}})},
    'jsonwebtoken':{sign:()=> 'test-session'},
    'crypto':require('crypto'),
    '@/lib/auth/google':{GOOGLE_FLOW_COOKIE:'google_auth_flow',flowCookieOptions:{},googleConfig:()=>({origin:'http://localhost:3000',clientId:'test',clientSecret:'secret',callback:'http://localhost:3000/api/auth/google/callback',secret:new Uint8Array()}),readGoogleFlow:async()=>{if(scenario==='flow')throw Error('private detail');return {mode:'login',role:'buyer',nonce:'n',verifier:'v'}},googleIdentity:()=>({id:'google-id',email:'buyer@example.com',authoritative:true})},
    '@/lib/db':{connectToDB:async()=>{if(scenario==='database')throw Error('private database URI')}},
    '@/models/User':{findOne:async()=>scenario==='new' ? null : user},
    '@/models/Store':{}, '@/models/Product':{},
  };
  const mod={exports:{}};
  const fakeFetch=async()=>{if(scenario==='network')throw Error('private network URL');return {ok:scenario!=='credentials',json:async()=>scenario==='credentials'?{error:'invalid_client',error_description:'private detail'}:{id_token:'private token'}}};
  new Function('module','exports','require','fetch','console',source)(mod,mod.exports,name=>{assert.ok(name in mocks,name);return mocks[name]},fakeFetch,{error:(...args)=>logs.push(args)});
  const result=await mod.exports.GET({nextUrl:new URL('http://localhost:3000/api/auth/google/callback?state=test&code=private-code'),cookies:{get:()=>({value:'private-cookie'})}});
  assert.equal(JSON.stringify(logs).includes('private'),false);
  return {url:new URL(result.url),logs};
}
(async()=>{
  for(const [scenario,expected] of [['flow','session_expired'],['credentials','configuration'],['network','google_unreachable'],['database','database_unavailable'],['new','signup_required']]) {
    const result=await run(scenario);
    assert.equal(result.url.searchParams.get('google_error'),expected);
    assert.equal(result.logs.length,1);
  }
  assert.equal((await run('success')).url.pathname,'/stores');
  console.log('Google callback checks passed: session errors, rejected credentials, network failures, database failures, signup redirect, successful login, and sanitized diagnostics.');
})().catch(error=>{console.error(error);process.exitCode=1});
