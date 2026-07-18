import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivateTelegramPickAdmin } from '../src/operations/private-telegram-pick-admin.js';

const ADMIN='TEST_ONLY_ADMIN_VALUE';
function kvWith(records,latestId){
  const store=new Map();
  for(const record of records)store.set(`betpro:shadow:picks:${record.recordId}`,JSON.stringify(record));
  const latest=records.find(record=>record.recordId===latestId);
  store.set('betpro:shadow:picks:latest',JSON.stringify({key:`betpro:shadow:picks:${latestId}`,recordId:latestId,createdAt:latest.createdAt,state:latest.state}));
  return {store,async get(key){return store.get(key)??null;},async put(key,value){store.set(key,String(value));}};
}
function record(recordId){return {recordId,state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:recordId,market:'match_winner',selection:'home',odds:2.2,createdAt:'2026-07-18T00:00:00.000Z',humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,publication:{homeTeam:'Local',awayTeam:'Visitante',competition:'Liga',market:'match_winner',selection:'home',odds:2.2,bookmaker:'Bet365',sportsThesis:'Tesis deportiva suficientemente detallada para conservar las garantías de revisión humana y evidencia verificable.',bet365Verified:true,committeeApproved:true,evidence:{historical:{},sporting:{},market:{}}},telegram:{sent:false},auditTrail:[]};}
function request(path,body){return new Request(`https://example.test${path}`,{method:'POST',headers:{'x-admin-token':ADMIN,'content-type':'application/json'},body:JSON.stringify(body)});}

test('rejects a non-latest shadow record by recordId without repointing latest',async()=>{
  const older=record('older-record'),latest=record('latest-record'),LIVE_KV=kvWith([older,latest],latest.recordId);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:older.recordId,reason:'La cuota dejó de ser válida'}),{BETPRO_ADMIN_TOKEN:ADMIN,LIVE_KV});
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.recordId,older.recordId);
  const storedOlder=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${older.recordId}`));
  const storedLatest=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${latest.recordId}`));
  const pointer=JSON.parse(LIVE_KV.store.get('betpro:shadow:picks:latest'));
  assert.equal(storedOlder.state,'HUMAN_REJECTED');
  assert.equal(storedLatest.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(pointer.recordId,latest.recordId);
  assert.equal(pointer.key,`betpro:shadow:picks:${latest.recordId}`);
});

test('returns not found for an explicit unknown recordId',async()=>{
  const latest=record('latest-record'),LIVE_KV=kvWith([latest],latest.recordId);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:'missing-record',reason:'No existe'}),{BETPRO_ADMIN_TOKEN:ADMIN,LIVE_KV});
  assert.equal(response.status,404);
  assert.equal((await response.json()).error,'SHADOW_PICK_NOT_FOUND');
});