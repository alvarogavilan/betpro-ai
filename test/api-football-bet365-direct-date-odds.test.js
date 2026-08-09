const assert = require('node:assert/strict');
const { fetchTargetedCandidateBet365 } = require('../src/ingestion/api-football-bet365-reference');

// 2026-08-09 (issue #837, PR #921 real production evidence): the targeted recovery now resolves
// the exact real fixture ID via /fixtures?date=X first (mirroring api-football-third-bookmaker.js),
// then requests /odds?fixture=ID&bookmaker=8 directly, instead of paginating every Bet365-quoted
// fixture on that date. When the fixture catalogue has no exact match, no odds request is made at
// all -- one wasted-avoided real request compared to the old date+bookmaker pagination approach.
(async()=>{
  const urls=[];
  const nowMs=Date.parse('2026-08-09T15:00:00Z');
  const candidates=[{id:'candidate-1',homeTeam:'Home',awayTeam:'Away',startsAt:'2026-08-09T18:00:00Z',odds:[]}];
  const fetchImpl=async url=>{
    urls.push(String(url));
    return {
      ok:true,
      status:200,
      headers:{get(){return null;}},
      async json(){return {response:[]};}
    };
  };
  const result=await fetchTargetedCandidateBet365({LIVE_KV:null},fetchImpl,nowMs,candidates,'test-key');
  assert.equal(urls.length,1);
  assert.match(urls[0],/\/fixtures\?/);
  assert.doesNotMatch(urls[0],/\/odds\?/);
  assert.equal(result.attempts[0].stage,'FIXTURES');
  assert.equal(result.targetCandidatesAttempted,1);
  console.log('api-football targeted Bet365 recovery resolves the exact fixture ID before requesting odds');
})().catch(error=>{console.error(error);process.exit(1);});
