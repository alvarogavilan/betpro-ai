const test=require('node:test');
const assert=require('node:assert/strict');
const resilient=require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');

test('Bet365 recovery never scores peer bookmaker depth and orders by kickoff only',()=>{
  const laterWithPeers={id:'later',startsAt:'2099-01-01T16:00:00Z',odds:[
    {bookmaker:'Pinnacle',market:'match_winner',selection:'home',decimalOdd:2.1},
    {bookmaker:'Unibet',market:'match_winner',selection:'away',decimalOdd:3.1}
  ]};
  const earlier={id:'earlier',startsAt:'2099-01-01T14:00:00Z',odds:[]};
  assert.equal(resilient.lineAwarePeerBookmakerCount(laterWithPeers.odds),0);
  assert.equal(resilient.bet365RecoveryPeerDepth(laterWithPeers),0);
  assert.equal(resilient.bet365RecoveryFreshPeerDepth(laterWithPeers),0);
  assert.equal(resilient.prioritizeBet365RecoveryCandidates([laterWithPeers,earlier])[0].id,'earlier');
});
