import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  ensureThirdConsensusBookmaker,
  handleOddsApiIoBookmakerSelectionAdmin,
  selectionState,
  TARGET_BOOKMAKER,
  AUDIT_KEY
} from '../../src/operations/odds-api-io-bookmaker-selection-admin.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}

test('recognizes Bet365, Winamax FR and Unibet as a governed three-bookmaker set',()=>{
  const state=selectionState({selectedBookmakers:['Bet365','Winamax FR','Unibet']});
  assert.equal(state.bet365Selected,true);
  assert.equal(state.targetSelected,true);
  assert.equal(state.consensusReady,true);
  assert.deepEqual(state.usable,['Bet365','Unibet','Winamax FR']);
});

test('selects Unibet once, re-reads the account and audits without credentials',async()=>{
  const LIVE_KV=new MemoryKV(),calls=[],apiKey='test-provider-credential';
  let selected=['Bet365','Winamax FR'];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),method=options.method||'GET';
    calls.push({path:parsed.pathname,method,bookmakers:parsed.searchParams.get('bookmakers'),apiKey:parsed.searchParams.get('apiKey')});
    if(parsed.pathname.endsWith('/bookmakers/selected/select')){
      assert.equal(method,'PUT');
      selected=[...selected,'Unibet'];
      return response({ok:true});
    }
    return response({selectedBookmakers:selected});
  };
  const result=await ensureThirdConsensusBookmaker({BETPRO_ODDS_API_IO_KEY:apiKey,LIVE_KV},fetchImpl,Date.parse('2026-07-20T20:30:00Z'));
  assert.equal(result.ok,true);
  assert.equal(result.mutated,true);
  assert.equal(result.target,TARGET_BOOKMAKER);
  assert.deepEqual(result.before.selected,['Bet365','Winamax FR']);
  assert.deepEqual(result.after.selected,['Bet365','Winamax FR','Unibet']);
  assert.equal(result.after.consensusReady,true);
  assert.deepEqual(calls.map(call=>call.method),['GET','PUT','GET']);
  assert.equal(calls[1].bookmakers,'Unibet');
  assert.equal(calls.every(call=>call.apiKey===apiKey),true);
  const audit=await LIVE_KV.get(AUDIT_KEY);
  assert.ok(audit);
  assert.equal(audit.includes(apiKey),false);
  assert.equal(JSON.parse(audit).after.consensusReady,true);
});

test('is idempotent and never mutates when the governed set is already ready',async()=>{
  const calls=[];
  const result=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{calls.push(options.method||'GET');return response({selectedBookmakers:['Bet365','Winamax FR','Unibet']});}
  );
  assert.equal(result.ok,true);
  assert.equal(result.idempotent,true);
  assert.equal(result.mutated,false);
  assert.deepEqual(calls,['GET']);
});

test('fails closed and performs no PUT when Bet365 is not selected',async()=>{
  const calls=[];
  const result=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{calls.push(options.method||'GET');return response({selectedBookmakers:['Winamax FR']});}
  );
  assert.equal(result.ok,false);
  assert.equal(result.error,'BET365_MUST_ALREADY_BE_SELECTED');
  assert.deepEqual(calls,['GET']);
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