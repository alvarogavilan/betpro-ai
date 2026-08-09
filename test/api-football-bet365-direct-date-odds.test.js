const assert = require('node:assert/strict');
const { fetchTargetedCandidateBet365 } = require('../src/ingestion/api-football-bet365-reference');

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
  assert.match(urls[0],/\/odds\?/);
  assert.match(urls[0],/bookmaker=8/);
  assert.doesNotMatch(urls[0],/\/fixtures\?/);
  assert.equal(result.attempts[0].stage,'ODDS_DATE');
  assert.equal(result.targetCandidatesAttempted,1);
  console.log('api-football targeted Bet365 recovery uses direct date odds without fixtures lookup');
})().catch(error=>{console.error(error);process.exit(1);});
