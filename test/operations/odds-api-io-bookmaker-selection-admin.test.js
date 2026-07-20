import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIT_KEY,
  COOLDOWN_KEY,
  handleOddsApiIoBookmakerSelectionAdmin
} from '../../src/operations/odds-api-io-bookmaker-selection-admin.js';

class MemoryKV{
  constructor(entries=[]){this.values=new Map(entries);}
  async get(key){return this.values.get(key)??null;}
  async put(key,value){this.values.set(key,String(value));}
}
function request(body={},token='admin'){
  return new Request('https://example.test/api/admin/providers/odds-api-io/selected-bookmakers',{
    method:'POST',
    headers:{'content-type':'application/json','x-admin-token':token},
    body:JSON.stringify(body)
  });
}
function response(body,status=200){return{ok:status>=200&&status<300,status,json:async()=>body};}
function env(LIVE_KV=new MemoryKV()){return{BETPRO_ADMIN_TOKEN:'admin',BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV};}

test('rejects unauthorized calls without touching the provider',async()=>{
  let calls=0;
  const result=await handleOddsApiIoBookmakerSelectionAdmin(request({action:'ensure_minimum',bookmaker:'Unibet',confirmProviderSelection:true},'wrong'),env(),{fetchImpl:async()=>{calls+=1;return response({});}});
  assert.equal(result.status,401);
  assert.equal(calls,0);
});

test('is idempotent when the account already has three selected bookmakers',async()=>{
  const calls=[];
  const result=await handleOddsApiIoBookmakerSelectionAdmin(
    request({action:'ensure_minimum',bookmaker:'Unibet',confirmProviderSelection:true}),
    env(),
    {fetchImpl:async(url,options={})=>{calls.push({url,method:options.method});return response({selectedBookmakers:['Bet365','Winamax FR','Unibet']});}}
  );
  const body=await result.json();
  assert.equal(body.ok,true);
  assert.equal(body.idempotent,true);
  assert.equal(body.mutated,false);
  assert.equal(calls.length,1);
  assert.equal(calls[0].method,'GET');
});

test('adds Unibet, preserves Bet365 and verifies a three-bookmaker account',async()=>{
  const LIVE_KV=new MemoryKV(),calls=[];
  let reads=0;
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),method=options.method||'GET';
    calls.push({method,bookmakers:parsed.searchParams.get('bookmakers'),apiKey:parsed.searchParams.get('apiKey')});
    if(method==='PUT')return response({ok:true});
    reads+=1;
    return response({selectedBookmakers:reads===1?['Bet365','Winamax FR']:['Bet365','Winamax FR','Unibet']});
  };
  const result=await handleOddsApiIoBookmakerSelectionAdmin(
    request({action:'ensure_minimum',bookmaker:'Unibet',confirmProviderSelection:true}),
    env(LIVE_KV),
    {fetchImpl,nowMs:Date.parse('2026-07-20T21:10:00Z')}
  );
  const body=await result.json();
  assert.equal(result.status,200);
  assert.equal(body.ok,true);
  assert.equal(body.mutated,true);
  assert.equal(body.bet365Preserved,true);
  assert.equal(body.minimumSatisfied,true);
  assert.deepEqual(body.before,['Bet365','Winamax FR']);
  assert.deepEqual(body.after,['Bet365','Winamax FR','Unibet']);
  assert.deepEqual(calls.map(call=>call.method),['GET','PUT','GET']);
  assert.equal(calls[1].bookmakers,'Unibet');
  assert.equal(calls.every(call=>call.apiKey==='test'),true);
  const audit=JSON.parse(await LIVE_KV.get(AUDIT_KEY));
  assert.equal(audit.ok,true);
  assert.equal(audit.target,'Unibet');
});

test('reports a plan denial without claiming the account changed',async()=>{
  const LIVE_KV=new MemoryKV(),calls=[];
  const fetchImpl=async(url,options={})=>{
    const method=options.method||'GET';calls.push(method);
    if(method==='GET')return response({selectedBookmakers:['Bet365','Winamax FR']});
    return response({message:'plan denied'},403);
  };
  const result=await handleOddsApiIoBookmakerSelectionAdmin(request({action:'ensure_minimum',bookmaker:'Unibet',confirmProviderSelection:true}),env(LIVE_KV),{fetchImpl});
  const body=await result.json();
  assert.equal(result.status,403);
  assert.equal(body.ok,false);
  assert.equal(body.error,'BOOKMAKER_SELECTION_PLAN_OR_AUTH_DENIED');
  assert.deepEqual(calls,['GET','PUT']);
  assert.equal(JSON.parse(await LIVE_KV.get(AUDIT_KEY)).providerStatus,403);
});

test('never mutates the account when Bet365 is absent',async()=>{
  let calls=0;
  const result=await handleOddsApiIoBookmakerSelectionAdmin(
    request({action:'ensure_minimum',bookmaker:'Unibet',confirmProviderSelection:true}),
    env(),
    {fetchImpl:async()=>{calls+=1;return response({selectedBookmakers:['Winamax FR']});}}
  );
  const body=await result.json();
  assert.equal(result.status,409);
  assert.equal(body.error,'BET365_SELECTION_MUST_BE_PRESERVED');
  assert.equal(calls,1);
});

test('supports an explicit reversible removal while preserving Bet365',async()=>{
  const calls=[];let reads=0;
  const result=await handleOddsApiIoBookmakerSelectionAdmin(
    request({action:'remove',bookmaker:'Unibet',confirmProviderSelection:true}),
    env(),
    {fetchImpl:async(url,options={})=>{
      const method=options.method||'GET';calls.push(method);
      if(method==='DELETE')return response({ok:true});
      reads+=1;return response({selectedBookmakers:reads===1?['Bet365','Winamax FR','Unibet']:['Bet365','Winamax FR']});
    }}
  );
  const body=await result.json();
  assert.equal(body.ok,true);
  assert.equal(body.bet365Preserved,true);
  assert.deepEqual(calls,['GET','DELETE','GET']);
});

test('honours the shared provider cooldown and makes no network request',async()=>{
  const now=Date.parse('2026-07-20T21:00:00Z'),LIVE_KV=new MemoryKV([[COOLDOWN_KEY,JSON.stringify({until:'2026-07-20T21:05:00Z',reason:'ODDS_API_IO_RATE_LIMITED'})]]);
  let calls=0;
  const result=await handleOddsApiIoBookmakerSelectionAdmin(
    request({action:'ensure_minimum',bookmaker:'Unibet',confirmProviderSelection:true}),
    env(LIVE_KV),
    {nowMs:now,fetchImpl:async()=>{calls+=1;return response({});}}
  );
  const body=await result.json();
  assert.equal(result.status,429);
  assert.equal(body.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN');
  assert.equal(calls,0);
});