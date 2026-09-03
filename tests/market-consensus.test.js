import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeFeed } from '../src/ingestion/feed-pipeline.js';

function event(odds, startsAt = '2099-01-01T12:00:00.000Z') {
  return { source:'test', fetchedAt:new Date().toISOString(), events:[{
    id:'EV1', sport:'football', competition:'Test League', startsAt,
    homeTeam:'Home', awayTeam:'Away', status:'scheduled', odds
  }]};
}
function matchWinner(bookmaker,home,draw,away,timestamp=new Date().toISOString()){
  return [
    {bookmaker,market:'match_winner',selection:'home',decimalOdd:home,timestamp},
    {bookmaker,market:'match_winner',selection:'draw',decimalOdd:draw,timestamp},
    {bookmaker,market:'match_winner',selection:'away',decimalOdd:away,timestamp}
  ];
}

test('Bet365 is the sole bookmaker retained in governed PREMATCH candidates',()=>{
  const raw=event([
    ...matchWinner('Bet365',2.1,3.4,3.5),
    ...matchWinner('Pinnacle',2.2,3.3,3.4),
    ...matchWinner('Winamax FR',2.15,3.35,3.45)
  ]);
  const {accepted}=normalizeFeed(raw,{requireRealMetrics:true});
  assert.equal(accepted.length,3);
  assert.equal(accepted.every(item=>item.bookmaker.toLowerCase()==='bet365'),true);
  assert.equal(accepted.every(item=>item.consensusTrace.validBookmakers===1),true);
  assert.equal(accepted.every(item=>item.consensusTrace.minValidBookmakers===1),true);
  assert.equal(accepted.every(item=>!Object.hasOwn(item.consensusTrace,'peerBookmakersObserved')),true);
  assert.equal(accepted.every(item=>item.availableOdds.length===1&&item.availableOdds[0].bookmaker.toLowerCase()==='bet365'),true);
});

test('non-Bet365-only input cannot create a governed candidate',()=>{
  const {accepted}=normalizeFeed(event(matchWinner('Pinnacle',2.1,3.4,3.5)),{requireRealMetrics:true});
  assert.equal(accepted.length,0);
});

test('Bet365 identity is canonicalized across selection rows without creating peer depth',()=>{
  const raw=event([
    {bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:new Date().toISOString()},
    {bookmaker:'bet365',market:'match_winner',selection:'draw',decimalOdd:3.4,timestamp:new Date().toISOString()},
    {bookmaker:'BET365',market:'match_winner',selection:'away',decimalOdd:3.5,timestamp:new Date().toISOString()}
  ]);
  const {accepted,rejected}=normalizeFeed(raw,{requireRealMetrics:true});
  assert.equal(accepted.length,3);
  assert.equal(rejected.some(item=>item.reason==='insufficient_bookmakers'),false);
  assert.equal(accepted.every(item=>item.consensusTrace.validBookmakers===1),true);
});

test('stale or invalid Bet365 quotes still fail closed',()=>{
  const stale=new Date(Date.now()-20*60*1000).toISOString();
  const staleResult=normalizeFeed(event(matchWinner('Bet365',2,3,4,stale)),{requireRealMetrics:true});
  assert.equal(staleResult.accepted.length,0);
  assert.equal(staleResult.rejected.filter(item=>item.reason==='stale_quote').length,3);

  const invalidResult=normalizeFeed(event(matchWinner('Bet365',1,3,4)),{requireRealMetrics:true});
  assert.equal(invalidResult.rejected.some(item=>item.reason==='invalid_decimal_odd'),true);
});
