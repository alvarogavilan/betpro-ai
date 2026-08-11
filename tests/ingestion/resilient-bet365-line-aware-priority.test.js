const test=require('node:test');
const assert=require('node:assert/strict');
const resilient=require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');

function handicapRows(bookmaker,line,selections=['home','away']){
  return selections.map((selection,index)=>({bookmaker,market:'asian_handicap',period:'full_match',selection,line,decimalOdd:1.9+index*0.05,timestamp:'2099-01-01T12:09:00Z'}));
}

test('Bet365 recovery priority counts complete peers on the same exact line without merging lines',()=>{
  const exact={id:'exact',startsAt:'2099-01-01T16:00:00Z',odds:[...handicapRows('Pinnacle',-0.5),...handicapRows('Unibet',-0.5)]};
  const split={id:'split',startsAt:'2099-01-01T15:00:00Z',odds:[...handicapRows('Pinnacle',-0.5),...handicapRows('Unibet',-1.0)]};
  const incomplete={id:'incomplete',startsAt:'2099-01-01T14:00:00Z',odds:[...handicapRows('Pinnacle',-0.5),...handicapRows('Unibet',-0.5,['home'])]};

  assert.equal(resilient.lineAwarePeerBookmakerCount(exact.odds),2);
  assert.equal(resilient.lineAwarePeerBookmakerCount(split.odds),1,'different numeric lines must never combine into depth two');
  assert.equal(resilient.lineAwarePeerBookmakerCount(incomplete.odds),1,'an incomplete bookmaker on the exact line must not count');
  assert.equal(resilient.prioritizeBet365RecoveryCandidates([incomplete,split,exact])[0].id,'exact');
});
