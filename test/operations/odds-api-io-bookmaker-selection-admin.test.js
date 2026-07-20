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

test('accepts Bet365 plus Winamax with API-Football as a non-mutating third-source preflight',async()=>{
  const LIVE_KV=new MemoryKV(),calls=[],apiKey='test';
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),method=options.method||'GET';
    calls.push({path:parsed.pathname,method,apiKey:parsed.searchParams.get('apiKey')});
    return response({selectedBookmakers:['Bet365','Winamax FR']});
  };
  const env={BETPRO_ODDS_API_IO_KEY:apiKey,BETPRO_API_FOOTBALL_KEY:'configured',LIVE_KV};
  const before=selectionState({selectedBookmakers:['Bet365','Winamax FR']});
  assert.equal(crossProviderReady(env,before),true);
  const result=await ensureThirdConsensusBookmaker(env,fetchImpl,Date.parse('2026-07-20T20:30:00Z'));
  assert.equal(result.ok,true);
  assert.equal(result.mutated,false);
  assert.equal(result.mode,'CROSS_PROVIDER_THREE_BOOKMAKER');
  assert.equal(result.target,'API_FOOTBALL_THIRD_BOOKMAKER');
  assert.equal(result.before.accountConsensusReady,false);
  assert.equal(result.after.crossProviderConsensusReady,true);
  assert.equal(result.after.consensusReady,true);
  assert.deepEqual(calls.map(call=>call.method),['GET']);
  assert.equal(calls[0].apiKey,apiKey);
  const audit=await LIVE_KV.get(AUDIT_KEY);
  assert.ok(audit);
  assert.equal(audit.includes(apiKey),false);
  assert.equal(JSON.parse(audit).mutated,false);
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

test('fails closed without Bet365 or another governed third source and never performs PUT',async()=>{
  const noBet365Calls=[];
  const noBet365=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'configured'},
    async(url,options={})=>{noBet365Calls.push(options.method||'GET');return response({selectedBookmakers:['Winamax FR']});}
  );
  assert.equal(noBet365.ok,false);
  assert.equal(noBet365.error,'BET365_MUST_ALREADY_BE_SELECTED');
  assert.deepEqual(noBet365Calls,['GET']);

  const noThirdCalls=[];
  const noThird=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{noThirdCalls.push(options.method||'GET');return response({selectedBookmakers:['Bet365','Winamax FR']});}
  );
  assert.equal(noThird.ok,false);
  assert.equal(noThird.error,'THIRD_BOOKMAKER_SOURCE_REQUIRED');
  assert.equal(noThird.mode,'NO_MUTATION_PERMITTED');
  assert.deepEqual(noThirdCalls,['GET']);
});

test('admin endpoint requires authorization and exact explicit confirmation',async()=>{
  const env={BETPRO_ADMIN_TOKEN:'admin',BETPRO_ODDS_API_IO_KEY:'test'};
  const unauthorized=await handleOddsApiIoBookmakerSelectionAdmin(new Request('https://worker/api/admin/providers/odds-api-io/select-peer',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),env);
  assert.equal(unauthorized.status,401);
  const unconfirmed=await handleOddsApiIoBookmakerSelectionAdmin(new Request('https://worker/api/admin/providers/odds-api-io/select-peer',{method:'POST',headers:{'x-admin-token':'admin','content-type':'application/json'},body:JSON.stringify({confirmed:false,bookmaker:'Unibet'})}),env);
  assert.equal(unconfirmed.status,400);
  assert.equal((await unconfirmed.json()).error,'EXPLICIT_UNIBET_SELECTION_CONFIRMATION_REQUIRED');
});

test('worker router exposes only the protected admin route',()=>{
  const router=fs.readFileSync('src/runtime/worker-router.js','utf8');
  assert.match(router,/handleOddsApiIoBookmakerSelectionAdmin/);
  assert.match(router,/\/api\/admin\/providers\/odds-api-io\/select-peer/);
});
