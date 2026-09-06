import assert from 'node:assert/strict';
import test from 'node:test';
import radarEngine from '../../src/intelligence/live-radar-engine.js';
import {
  emptyStatisticsAttempts,
  statisticsRecoveryLimit,
  recoverMatchedFixtureStatistics
} from '../../src/operations/live-radar-verified-scan.js';

const { buildLiveRadar } = radarEngine;

function event(fixtureId){
  return {
    fixtureId,
    homeTeamId:fixtureId*10,
    awayTeamId:fixtureId*10+1,
    homeTeam:`Home ${fixtureId}`,
    awayTeam:`Away ${fixtureId}`,
    status:'2H',
    minute:60,
    scoreline:'1-0',
    statisticsError:'LIVE_STATS_DEFERRED',
    radar:{blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[]}
  };
}

const payloads={1:{bookmakers:{}},2:{bookmakers:{}},3:{bookmakers:{}}};

// 2026-09-06: MAX_STATS_RECOVERY_LIMIT was raised from 2 to 10 (CTO P0, real production
// evidence: the API-Football Ultra plan upgrade, 75,000 requests/day, made the old ceiling --
// sized for the exhausted Pro-tier quota -- leave 19-20 real eligible LIVE fixtures unrecovered
// every minute). DEFAULT_STATS_RECOVERY_LIMIT (used when no explicit limit is configured, as in
// the calls below) stays 2 -- unaffected.
test('governed LIVE statistics recovery defaults to two fixtures and one request per fixture, with a real, higher ceiling now available',async()=>{
  assert.equal(statisticsRecoveryLimit({statisticsRecoveryLimit:99}),10);
  assert.equal(emptyStatisticsAttempts({}),1);
  assert.equal(emptyStatisticsAttempts({emptyStatisticsAttempts:99}),2);
  let calls=0;
  const result=await recoverMatchedFixtureStatistics(
    {BETPRO_API_FOOTBALL_KEY:'test'},
    {events:[event(1),event(2),event(3)]},
    payloads,
    {requireBet365Match:true,fetchImpl:async()=>{calls+=1;return{ok:true,status:200,json:async()=>({errors:{},response:[]})};}}
  );
  assert.equal(calls,2);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[1,2]);
  assert.equal(result.diagnostics.emptyStatisticsAttemptsPerFixture,1);
  assert.equal(result.diagnostics.emptyStatisticsRetries.length,0);
  assert.equal(result.diagnostics.rateLimitRetries.length,0);
});

// 2026-08-06 real evidence (audit-only scan run 31130500220): a real per-minute rate limit with
// no Retry-After header used to still trigger requestApiFootballRows()'s one bounded retry,
// wasting a real, doomed extra request. api-football-backpressure.js only retried when the
// provider gave an explicit, actionable Retry-After -- with none here, the first response used
// to be final and this fixture's recovery attempt stopped immediately.
//
// 2026-08-09 (issue #837, CEO-directed follow-up, authoritative dashboard evidence): a real
// production cycle showed this exact response shape (MINUTE_RATE_LIMITED, no Retry-After) after
// only 2-3 real requests -- far too few to exhaust a real account-level per-minute window -- while
// the live API-Football dashboard confirmed only 321/75,000 daily requests used. API-Football's
// own docs confirm rate limiting factors in the calling IP address, and Cloudflare Workers share a
// rotating egress IP pool, so this is far more likely a brief shared-IP blip than a genuine
// exhaustion. api-football-backpressure.js now gives a MINUTE_RATE_LIMITED response with no
// Retry-After one short (seconds, not ~60s), bounded retry before finally stopping.
test('a provider minute limit with no Retry-After gets one short bounded retry, then stops recovery on the first fixture',async()=>{
  let calls=0;
  const result=await recoverMatchedFixtureStatistics(
    {BETPRO_API_FOOTBALL_KEY:'test'},
    {events:[event(1),event(2)]},
    payloads,
    {requireBet365Match:true,fetchImpl:async()=>{calls+=1;return{ok:true,status:200,json:async()=>({errors:{rateLimit:'Too many requests. You have exceeded the limit of requests per minute.'},response:[]})};}}
  );
  assert.equal(calls,2,'one short bounded retry now attempted before stopping, matching MAX_RETRIES');
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[1]);
  assert.equal(result.diagnostics.rateLimitRetries.length,0);
});

test('partial LIVE statistics become refresh-eligible only for fixtures already matched to a Bet365 payload',async()=>{
  const partialRadar=buildLiveRadar({
    status:'IN_PROGRESS',
    minute:60,
    homeTeam:'Home',
    awayTeam:'Away',
    liveStats:{home:{shotsOnTarget:2},away:{shotsOnTarget:1}}
  });
  assert.equal(partialRadar.allowed,true);
  assert.deepEqual(partialRadar.blockers,['LIVE_STATS_MISSING']);
  assert.ok(partialRadar.advisories.includes('LIVE_STATS_INSUFFICIENT'));

  const partialWithPayload={
    ...event(4),
    statisticsError:null,
    radar:partialRadar
  };
  const partialWithoutPayload={
    ...event(5),
    statisticsError:null,
    radar:partialRadar
  };
  const result=await recoverMatchedFixtureStatistics(
    {},
    {events:[partialWithPayload,partialWithoutPayload]},
    {4:{bookmakers:{Bet365:{}}}},
    {requireBet365Match:true}
  );
  assert.equal(result.diagnostics.needsStatisticsRecovery,2);
  assert.equal(result.diagnostics.eligibleFixtures,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[4]);
  assert.equal(result.diagnostics.eligibilityReasons.ELIGIBLE,1);
  assert.equal(result.diagnostics.eligibilityReasons.NO_PAYLOAD_ENTRY,1);
  assert.equal(result.diagnostics.failed.length,1);
  assert.equal(result.diagnostics.failed[0].error,'API_FOOTBALL_KEY_MISSING');
});
