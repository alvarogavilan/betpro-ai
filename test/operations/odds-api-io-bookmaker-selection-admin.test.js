import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  ensureThirdConsensusBookmaker,
  handleOddsApiIoBookmakerSelectionAdmin,
  selectionState
} from '../../src/operations/odds-api-io-bookmaker-selection-admin.js';

function response(body,status=200){return{ok:status>=200&&status<300,status,json:async()=>body};}

test('recognizes Bet365, Winamax FR and Unibet as a governed account-selected set',()=>{
  const status=selectionState({selectedBookmakers:['Bet365','Winamax FR','Unibet']});
  assert.equal(status.bet365Selected,true);
  assert.equal(status.targetSelected,true);
  assert.equal(status.accountConsensusReady,true);
  assert.equal(status.selected.length,3);
});

test('selects allowlisted Unibet once and verifies the account-selected three-bookmaker set',async()=>{
  const calls=[];
  const result=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(_url,options={})=>{
      calls.push(options.method||'GET');
      if((options.method||'GET')==='PUT')return response({selectedBookmakers:['Bet365','Winamax FR','Unibet']});
      return calls.length===1?response({selectedBookmakers:['Bet365','Winamax FR']}):response({selectedBookmakers:['Bet365','Winamax FR','Unibet']});
    }
  );
  assert.equal(result.ok,true);
  assert.equal(result.mutated,true);
  assert.equal(result.after.accountConsensusReady,true);
  assert.deepEqual(calls,['GET','PUT','GET']);
});

test('is idempotent and never mutates when the account-selected set is already ready',async()=>{
  const calls=[];
  const result=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(_url,options={})=>{calls.push(options.method||'GET');return response({selectedBookmakers:['Bet365','Winamax FR','Unibet']});}
  );
  assert.equal(result.ok,true);
  assert.equal(result.idempotent,true);
  assert.equal(result.mutated,false);
  assert.deepEqual(calls,['GET']);
});

test('fails closed without Bet365 and reports a rejected Unibet account mutation',async()=>{
  const rejectedCalls=[];
  const rejected=await ensureThirdConsensusBookmaker(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'configured'},
    async(_url,options={})=>{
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
