const test=require('node:test');
const assert=require('node:assert/strict');
const {
  MAX_TARGETED_CANDIDATES,
  fetchTargetedCandidateBet365
}=require('../../src/ingestion/api-football-bet365-reference');

function response(payload){
  return {
    ok:true,
    status:200,
    headers:{get(){return null;}},
    async json(){return payload;}
  };
}

test('targeted Bet365 recovery evaluates twelve same-date candidates before giving up',async()=>{
  assert.equal(MAX_TARGETED_CANDIDATES,12);
  const nowMs=Date.parse('2026-08-19T08:00:00.000Z');
  const candidates=Array.from({length:12},(_,index)=>({
    id:`candidate-${index+1}`,
    homeTeam:`Home ${index+1}`,
    awayTeam:`Away ${index+1}`,
    startsAt:'2026-08-19T18:00:00.000Z'
  }));
  let fixtureRequests=0;
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/fixtures')){
      fixtureRequests+=1;
      return response({response:[]});
    }
    throw new Error(`unexpected request: ${url}`);
  };

  const result=await fetchTargetedCandidateBet365(
    {LIVE_KV:null},
    fetchImpl,
    nowMs,
    candidates,
    'test-key',
    {maxQuoteAgeMs:900000,stopAtFirstMatch:false}
  );

  assert.equal(fixtureRequests,1);
  assert.equal(result.targetCandidatesAttempted,12);
  assert.equal(result.events.length,0);
  assert.equal(result.rateLimited,false);
  assert.equal(result.attempts.filter(row=>row.stage==='CANDIDATE_MATCH').length,12);
  assert.ok(result.attempts.filter(row=>row.stage==='CANDIDATE_MATCH').every(row=>row.reason==='API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'));
});
