import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  ensureThirdConsensusBookmaker,
  handleOddsApiIoBookmakerSelectionAdmin,
  selectionState,
  crossProviderReady,
  TARGET_BOOKMAKER,
  AUDIT_KEY
} from '../../src/operations/odds-api-io-bookmaker-selection-admin.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}

test('recognizes Bet365, Winamax FR and Unibet as a governed account-selected set',()=>{
  const state=selectionState({selectedBookmakers:['Bet365','Winamax FR','Unibet']});
  assert.equal(state.bet365Selected,true);
  assert.equal(state.targetSelected,true);
  assert.equal(state.accountConsensusReady,true);
  assert.equal(state.consensusReady,true);
  assert.deepEqual(state.usable,['Bet365','Unibet','Winamax FR']);
});

test('selects allowlisted Unibet once and verifies the account-selected three-bookmaker set',async()=>{
  const LIVE_KV=new MemoryKV(),calls=[],apiKey='test';
  let readCount=0;
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),method=options.method||'GET';
    calls.push({path:parsed.pathname,method,apiKey:parsed.searchParams.get('apiKey'),bookmakers:parsed.searchParams.get('bookmakers')});
    if(method==='PUT')return response({ok:true});
    readCount++;
    return response({selectedBookmakers:readCount===1?['Bet365','Winamax FR']:['Bet365','Winamax FR','Unibet']});
  };
  const env={BETPRO_ODDS_API_IO_KEY:apiKey,BETPRO_API_FOOTBALL_KEY:'configured',LIVE_KV};
  const before=selectionState({selectedBookmakers:['Bet365','Winamax FR']});
  assert.equal(crossProviderReady(env,before),true);
  const result=await ensureThirdConsensusBookmaker(env,fetchImpl,Date.parse('2026-07-23T11:00:00Z'));
  assert.equal(result.ok,true);
  assert.equal(result.mutated,true);
  assert.equal(result.idempotent,false);
  assert.equal(result.mode,'ACCOUNT_SELECTED_THREE_BOOKMAKER');
  assert.equal(result.target,TARGET_BOOKMAKER);
  assert.equal(result.before.accountConsensusReady,false);
  assert.equal(result.after.accountConsensusReady,true);
  assert.equal(result.after.targetSelected,true);
  assert.deepEqual(calls.map(call=>call.method),['GET','PUT','GET']);
  assert.equal(calls[1].path,'/v3/bookmakers/selected/select');
  assert.equal(calls[1].bookmakers,'Unibet');
  assert.equal(calls.every(call=>call.apiKey===apiKey),true);
  const audit=await LIVE_KV.get(AUDIT_KEY);
  assert.ok(audit);
  assert.equal(audit.includes(apiKey),false);
  assert.equal(JSON.parse(audit).mutated,true);
});

test('is idempotent and never mutates when the account-selected set is already ready',async()=>{
  const calls=[];
  const result=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{calls.push(options.method||'GET');return response({selectedBookmakers:['Bet365','Winamax FR','Unibet']});}
  );
  assert.equal(result.ok,true);
  assert.equal(result.idempotent,true);
  assert.equal(result.mutated,false);
  assert.equal(result.mode,'ACCOUNT_SELECTED_THREE_BOOKMAKER');
  assert.deepEqual(calls,['GET']);
});

test('fails closed without Bet365 and reports a rejected Unibet account mutation',async()=>{
  const noBet365Calls=[];
  const noBet365=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'configured'},
    async(url,options={})=>{noBet365Calls.push(options.method||'GET');return response({selectedBookmakers:['Winamax FR']});}
  );
  assert.equal(noBet365.ok,false);
  assert.equal(noBet365.error,'BET365_MUST_ALREADY_BE_SELECTED');
  assert.deepEqual(noBet365Calls,['GET']);

  const rejectedCalls=[];
  const rejected=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'configured'},
    async(url,options={})=>{
      const method=options.method||'GET';
      rejectedCalls.push(method);
      return method==='PUT'?response({error:'not allowed'},403):response({selectedBookmakers:['Bet365','Winamax FR']});
    }
  );
  assert.equal(rejected.ok,false);
  assert.equal(rejected.error,'BOOKMAKER_SELECTION_FAILED');
  assert.equal(rejected.mode,'ACCOUNT_SELECTION_REQUIRED');
  assert.equal(rejected.mutated,false);
  assert.equal(rejected.crossProviderFallbackAvailable,true);
  assert.deepEqual(rejectedCalls,['GET','PUT']);
  // 2026-08-07 real evidence (issue #837): a real 403 from odds-api.io's own /select endpoint
  // must surface its exact response body, not just the bare status -- the body was already
  // being fetched and silently dropped before this fix.
  assert.deepEqual(rejected.providerResponseBody,{error:'not allowed'});
});

test('admin endpoint requires authorization and exact explicit confirmation',async()=>{
  const env={BETPRO_ADMIN_TOKEN:'admin',BETPRO_ODDS_API_IO_KEY:'test'};
  const unauthorized=await handleOddsApiIoBookmakerSelectionAdmin(new Request('https://worker/api/admin/providers/odds-api-io/select-peer',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),env);
  assert.equal(unauthorized.status,401);
  const unconfirmed=await handleOddsApiIoBookmakerSelectionAdmin(new Request('https://worker/api/admin/providers/odds-api-io/select-peer',{method:'POST',headers:{'x-admin-token':'admin','content-type':'application/json'},body:JSON.stringify({confirmed:false,bookmaker:'Unibet'})}),env);
  assert.equal(unconfirmed.status,400);
  assert.equal((await unconfirmed.json()).error,'EXPLICIT_UNIBET_SELECTION_CONFIRMATION_REQUIRED');
});

test('worker router exposes only the protected admin route through its audited base router',()=>{
  const wrapper=fs.readFileSync('src/runtime/worker-router.js','utf8');
  const base=fs.readFileSync('src/runtime/worker-router-base.js','utf8');
  assert.match(wrapper,/export \* from '\.\/worker-router-base\.js'/);
  assert.match(base,/handleOddsApiIoBookmakerSelectionAdmin/);
  assert.match(base,/\/api\/admin\/providers\/odds-api-io\/select-peer/);
});
