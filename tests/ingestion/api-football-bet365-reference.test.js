const test=require('node:test');
const assert=require('node:assert/strict');
const reference=require('../../src/ingestion/api-football-bet365-reference');

const now=Date.parse('2099-01-01T12:10:00Z');

test('isFreshBet365 accepts only real Bet365 quotes inside the unchanged 15-minute window',()=>{assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),true);assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T11:54:00Z'},now),false);assert.equal(reference.isFreshBet365({bookmaker:'Other',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),false);});

test('sameFixture tolerates harmless club-name noise but keeps kickoff matching strict',()=>{const candidate={homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:08:00Z'}),true);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:11:00Z'}),false);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee United',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:00:00Z'}),false);});

test('remapToCandidates preserves provider candidate identity while adding only matched Bet365 odds',()=>{const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[{bookmaker:'Peer A',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'}]};const refEvent={id:'api-football-fixture',homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:04:00Z',odds:[{bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:'2099-01-01T12:08:00Z'}]};const mapped=reference.remapToCandidates([refEvent],[candidate]);assert.equal(mapped.length,1);assert.equal(mapped[0].id,'the-odds-event');assert.equal(mapped[0].apiFootballReferenceEventId,'api-football-fixture');assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Bet365'),true);assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Peer A'),true);});
