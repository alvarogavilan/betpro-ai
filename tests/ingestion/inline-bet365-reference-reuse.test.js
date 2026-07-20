const assert = require('node:assert/strict');
const test = require('node:test');
const {
  attachInlineBet365Reference,
  reuseInlineBet365References,
  enrichWithBet365,
  crossProviderCoverage,
  hasValidBet365Reference
} = require('../../src/ingestion/feed-pipeline');

function opportunity(selection,odd){
  return {
    opportunityId:`blocked-${selection}`,
    eventId:'event-1',
    homeTeam:'Home',
    awayTeam:'Away',
    kickoff:new Date(Date.now()+60*60*1000).toISOString(),
    market:'match_winner',
    selection,
    odd,
    entryOdd:odd,
    currentOdd:odd,
    bookmaker:'Bet365',
    provider:'Bet365',
    quoteTimestamp:new Date(Date.now()-60*1000).toISOString(),
    radarState:'BLOCKED',
    ruleStatus:'BLOCKED',
    blockedReasons:['INSUFFICIENT_BOOKMAKERS'],
    reasonCodes:['INSUFFICIENT_BOOKMAKERS']
  };
}

test('attaches a valid reference from the exact Bet365 quote already carried by the event',()=>{
  const joined=attachInlineBet365Reference(opportunity('home',2.4));
  assert.equal(hasValidBet365Reference(joined),true);
  assert.equal(joined.bet365Reference.bookmaker,'Bet365');
  assert.equal(joined.bet365Reference.market,'match_winner');
  assert.equal(joined.bet365Reference.selection,'home');
  assert.equal(joined.bet365Reference.decimalOdd,2.4);
  assert.equal(joined.bet365Reference.source,'inline_provider_quote');
  assert.equal(joined.bet365JoinDiagnostics.remoteRequestAvoided,true);
});

test('does not manufacture a Bet365 reference from another bookmaker',()=>{
  const peer={...opportunity('home',2.5),bookmaker:'Winamax FR',provider:'Winamax FR'};
  const joined=attachInlineBet365Reference(peer);
  assert.equal(hasValidBet365Reference(joined),false);
  assert.equal(joined.bet365Reference,undefined);
});

test('skips the redundant remote Bet365 feed request when every blocked selection already has Bet365',async()=>{
  const accepted=[opportunity('home',2.4),opportunity('draw',3.1),opportunity('away',2.8)];
  let requests=0;
  const result=await enrichWithBet365({
    accepted,
    env:{BETPRO_ODDS_API_IO_KEY:'test'},
    source:'remote',
    selectedProvider:'the-odds-api',
    fetchImpl:async()=>{requests+=1;throw new Error('remote_request_must_not_run');}
  });
  assert.equal(requests,0);
  assert.equal(result.metrics.requested,false);
  assert.equal(result.metrics.reused,3);
  assert.equal(result.metrics.joined,3);
  assert.equal(result.metrics.unmatched,0);
  assert.equal(result.metrics.diagnostics.remoteRequestAvoided,true);
  assert.equal(result.accepted.every(hasValidBet365Reference),true);
  assert.equal(result.accepted.every(item=>item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')),true);
});

test('the mandatory coverage gate preserves the true consensus blocker after inline reuse',()=>{
  const reused=reuseInlineBet365References([opportunity('home',2.4),opportunity('draw',3.1),opportunity('away',2.8)]);
  const coverage=crossProviderCoverage(reused.opportunities,{required:true});
  assert.equal(coverage.metrics.candidatesReceived,3);
  assert.equal(coverage.metrics.candidatesCovered,3);
  assert.equal(coverage.metrics.candidatesRejected,0);
  assert.equal(coverage.metrics.reason,null);
  assert.equal(coverage.covered.every(item=>item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')),true);
});