import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeLiveCandidateSnapshot } from '../../src/runtime/live-candidate-preview-page.js';

const NOW=Date.parse('2026-08-31T12:00:30.000Z');

function snapshot(){
  return {
    result:{
      generatedAt:'2026-08-31T12:00:20.000Z',
      verifiedCandidates:[{
        fixtureId:'12345',
        competition:'La Liga',
        homeTeam:'Real Betis',
        awayTeam:'Athletic Club',
        minute:62,
        scoreline:'1-0',
        radar:{
          bestVerifiedMarket:{
            market:'totals',selection:'over',line:2.5,period:'live',
            bet365Verified:true,selectionEligible:true,edge:0.041,expectedValue:0.072,
            bet365Quote:{bookmaker:'Bet365',market:'totals',selection:'over',line:2.5,period:'live',decimalOdd:1.82,timestamp:'2026-08-31T12:00:10.000Z'}
          },
          prefetchedConsensusQuotes:[
            {bookmaker:'Bet365',market:'totals',selection:'over',line:2.5,period:'live',decimalOdd:1.82,timestamp:'2026-08-31T12:00:10.000Z'}
          ]
        }
      }]
    }
  };
}

test('shows a real Bet365 LIVE near-miss instead of hiding it when the full approval gate fails',()=>{
  const preview=summarizeLiveCandidateSnapshot(snapshot(),{},NOW);
  assert.equal(preview.visible,true);
  assert.equal(preview.approved,false);
  assert.equal(preview.previewGatePassed,false);
  assert.equal(preview.blocker,'THREE_BOOKMAKER_CONSENSUS_REQUIRED');
  assert.equal(preview.fixtureId,'12345');
  assert.equal(preview.homeTeam,'Real Betis');
  assert.equal(preview.awayTeam,'Athletic Club');
  assert.equal(preview.minute,62);
  assert.equal(preview.scoreline,'1-0');
  assert.equal(preview.bet365.price,1.82);
  assert.equal(preview.bookmakerCount,1);
  assert.equal(preview.minimumBookmakersRequired,3);
  assert.equal(preview.edge,0.041);
  assert.equal(preview.expectedValue,0.072);
});

test('shows the nearest real LIVE fixture even before a Value-eligible market exists',()=>{
  const raw={result:{generatedAt:'2026-08-31T12:00:20.000Z',events:[{
    fixtureId:'67890',competition:'Premier League',homeTeam:'Brighton',awayTeam:'Manchester City',minute:31,scoreline:'0-1',statisticsError:'LIVE_STATS_DEFERRED',
    radar:{signalCount:0,recommendedMarkets:[],blockers:['LIVE_STATS_MISSING'],marketCoverage:{blocker:'LIVE_STATS_MISSING',quoted:[]}}
  }]}};
  const preview=summarizeLiveCandidateSnapshot(raw,{},NOW);
  assert.equal(preview.visible,true);
  assert.equal(preview.approved,false);
  assert.equal(preview.previewGatePassed,false);
  assert.equal(preview.fixtureId,'67890');
  assert.equal(preview.homeTeam,'Brighton');
  assert.equal(preview.awayTeam,'Manchester City');
  assert.equal(preview.minute,31);
  assert.equal(preview.scoreline,'0-1');
  assert.equal(preview.blocker,'LIVE_STATS_MISSING');
  assert.equal(preview.market,null);
  assert.equal(preview.bet365.verified,false);
});
