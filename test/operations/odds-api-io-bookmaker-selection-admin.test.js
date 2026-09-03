import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  ensureThirdConsensusBookmaker,
  handleOddsApiIoBookmakerSelectionAdmin,
  selectionState,
  crossProviderReady,
  TARGET_BOOKMAKER,
  CONSENSUS_BOOKMAKERS,
  AUDIT_KEY
} from '../../src/operations/odds-api-io-bookmaker-selection-admin.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('account selection state exposes Bet365 only and no peer depth',()=>{
  const state=selectionState({selectedBookmakers:['Bet365','Winamax FR','Unibet']});
  assert.equal(state.bet365Selected,true);
  assert.equal(state.accountConsensusReady,true);
  assert.equal(state.peerDepthOptional,false);
  assert.deepEqual(state.usable,['Bet365']);
  assert.deepEqual(CONSENSUS_BOOKMAKERS,['Bet365']);
  assert.equal(TARGET_BOOKMAKER,'Bet365');
  assert.equal(crossProviderReady({},state),false);
});

test('legacy third-bookmaker operation is fail-closed and never calls the provider',async()=>{
  const LIVE_KV=new MemoryKV();
  let calls=0;
  const result=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV},
    async()=>{calls++;throw new Error('must not call provider');},
    Date.parse('2026-09-03T09:00:00Z')
  );
  assert.equal(result.ok,false);
  assert.equal(result.error,'PEER_BOOKMAKER_SELECTION_DISABLED_BET365_ONLY');
  assert.equal(result.httpStatus,410);
  assert.equal(result.mutated,false);
  assert.equal(result.mode,'BET365_ONLY');
  assert.equal(calls,0);
  const audit=JSON.parse(await LIVE_KV.get(AUDIT_KEY));
  assert.equal(audit.mutated,false);
});

test('admin endpoint requires authorization and always refuses peer selection',async()=>{
  const env={BETPRO_ADMIN_TOKEN:'admin',BETPRO_ODDS_API_IO_KEY:'test'};
  const unauthorized=await handleOddsApiIoBookmakerSelectionAdmin(
    new Request('https://worker/api/admin/providers/odds-api-io/select-peer',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),env
  );
  assert.equal(unauthorized.status,401);
  const refused=await handleOddsApiIoBookmakerSelectionAdmin(
    new Request('https://worker/api/admin/providers/odds-api-io/select-peer',{method:'POST',headers:{'x-admin-token':'admin','content-type':'application/json'},body:JSON.stringify({confirmed:true,bookmaker:'Unibet'})}),env
  );
  assert.equal(refused.status,410);
  const payload=await refused.json();
  assert.equal(payload.error,'PEER_BOOKMAKER_SELECTION_DISABLED_BET365_ONLY');
  assert.equal(payload.mutated,false);
  assert.equal(payload.safety.externalEffectsExecuted,false);
});

test('worker router keeps the legacy route protected while its handler is permanently disabled',()=>{
  const wrapper=fs.readFileSync('src/runtime/worker-router.js','utf8');
  const base=fs.readFileSync('src/runtime/worker-router-base.js','utf8');
  assert.match(wrapper,/export \* from '\.\/worker-router-base\.js'/);
  assert.match(base,/handleOddsApiIoBookmakerSelectionAdmin/);
  assert.match(base,/\/api\/admin\/providers\/odds-api-io\/select-peer/);
});
