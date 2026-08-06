import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyStatisticsAttempts,
  statisticsRecoveryLimit,
  recoverMatchedFixtureStatistics
} from '../../src/operations/live-radar-verified-scan.js';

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

test('governed LIVE statistics recovery is capped at two fixtures and one request per fixture',async()=>{
  assert.equal(statisticsRecoveryLimit({statisticsRecoveryLimit:99}),2);
  assert.equal(emptyStatisticsAttempts({emptyStatisticsAttempts:99}),1);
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
// wasting a real, doomed extra request. api-football-backpressure.js now only retries when the
// provider gave an explicit, actionable Retry-After -- with none here, the first response is
// final and this fixture's recovery attempt stops immediately.
test('a provider minute limit with no Retry-After stops recovery on the first fixture without a doomed retry',async()=>{
  let calls=0;
  const result=await recoverMatchedFixtureStatistics(
    {BETPRO_API_FOOTBALL_KEY:'test'},
    {events:[event(1),event(2)]},
    payloads,
    {requireBet365Match:true,fetchImpl:async()=>{calls+=1;return{ok:true,status:200,json:async()=>({errors:{rateLimit:'Too many requests. You have exceeded the limit of requests per minute.'},response:[]})};}}
  );
  assert.equal(calls,1,'no blind retry without an explicit Retry-After signal');
  assert.equal(result.diagnostics.stoppedAfterRateLimit,true);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[1]);
  assert.equal(result.diagnostics.rateLimitRetries.length,0);
});
