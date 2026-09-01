import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  stableLiveFixtureFingerprint,
  FIXTURE_NOTIFIED_KEY_PREFIX,
  FIXTURE_IN_FLIGHT_MESSAGE_ID,
  FIXTURE_IN_FLIGHT_CHAT_ID
} from '../../src/runtime/live-candidate-private-telegram-once.js';
import {
  sendShadowLivePendingReview,
  liveFixtureFingerprint,
  FIXTURE_PREFIX
} from '../../src/operations/shadow-live-review-telegram.js';

test('FAST LIVE uses the fixture-once sender instead of the volatile legacy sender',()=>{
  const source=readFileSync(new URL('../../src/runtime/live-fast-cycle-v53.js',import.meta.url),'utf8');
  assert.match(source,/sendPrivateLiveNearMissTelegramOnce/);
  assert.doesNotMatch(source,/import\s*\{\s*sendPrivateLiveNearMissTelegram\s*\}\s*from\s*['"]\.\/live-candidate-private-telegram\.js['"]/);
});

test('fixture fingerprint ignores volatile odds, minute, score and explanation changes',()=>{
  const base={fixtureId:'arg-cc-slo-001',homeTeam:'Central Cordoba',awayTeam:'San Lorenzo',competition:'Liga Profesional',minute:19,scoreline:'0-0',odds:1.72,explanation:'version antigua'};
  const changed={...base,minute:61,scoreline:'1-1',odds:1.91,explanation:'version nueva'};
  assert.equal(stableLiveFixtureFingerprint(base),stableLiveFixtureFingerprint(changed));
});

test('FAST in-flight reservation blocks the Shadow sender for the same fixture',async()=>{
  assert.equal(FIXTURE_NOTIFIED_KEY_PREFIX,FIXTURE_PREFIX);
  const nowMs=Date.parse('2026-09-01T01:00:00.000Z');
  const record={
    state:'SHADOW_PENDING_HUMAN_REVIEW',
    recordId:'shadow-1',
    fixtureId:'fixture-9001',
    market:'total_goals_live',
    selection:'over',
    odds:1.80,
    observedAt:new Date(nowMs-10_000).toISOString(),
    publication:{
      live:true,
      status:'live',
      fixtureId:'fixture-9001',
      homeTeam:'Betis',
      awayTeam:'Valencia',
      competition:'LaLiga',
      market:'total_goals_live',
      selection:'over',
      line:2.5,
      period:'full_time',
      odds:1.80,
      bet365Verified:true,
      modelProbability:0.62,
      impliedProbability:1/1.80,
      edge:0.0644,
      expectedValue:0.116,
      fairOdds:1/0.62,
      committeeApproved:true,
      evidence:{market:{bet365Reference:{period:'full_time'}}}
    }
  };
  const values=new Map();
  const fixtureFingerprint=liveFixtureFingerprint(record);
  values.set(`${FIXTURE_PREFIX}${fixtureFingerprint}`,JSON.stringify({
    state:'sending',
    reserved:true,
    fixtureFingerprint,
    messageId:FIXTURE_IN_FLIGHT_MESSAGE_ID,
    chatId:FIXTURE_IN_FLIGHT_CHAT_ID
  }));
  const store={
    async get(key){return values.get(key)??null;},
    async put(key,value){values.set(key,value);},
    async delete(key){values.delete(key);},
    async list(){return{keys:[]};}
  };
  let networkCalls=0;
  const result=await sendShadowLivePendingReview(
    {LIVE_KV:store,BETPRO_ADMIN_TOKEN:'test-secret'},
    record,
    'shadow:key:1',
    {token:'telegram-token',chatId:'telegram-chat'},
    {nowMs,fetchImpl:async()=>{networkCalls+=1;throw new Error('Telegram must not be called');}}
  );
  assert.equal(result.ok,true);
  assert.equal(result.duplicate,true);
  assert.equal(result.messageId,FIXTURE_IN_FLIGHT_MESSAGE_ID);
  assert.equal(result.chatId,FIXTURE_IN_FLIGHT_CHAT_ID);
  assert.equal(networkCalls,0);
});
