import assert from 'node:assert/strict';
import test from 'node:test';
import liveQuoteNormalizer from '../../src/intelligence/bet365-live-quote-normalizer.js';
import {
  rankedLiveConsensusCandidates,
  fetchLiveConsensus
} from '../../src/orchestration/governed-pick-review-cycle.js';

const now='2026-07-21T14:40:00.000Z';
const first={market:'next_goal',selection:'home',line:null,period:'live',bet365Verified:true,selectionEligible:true,expectedValue:0.31,opportunityScore:91};
const second={market:'total_goals_live',selection:'over',line:2.5,period:'live',bet365Verified:true,selectionEligible:true,expectedValue:0.22,opportunityScore:84};
function market(name,selection,line,decimalOdd){return{name,period:'LIVE',updatedAt:now,odds:[{selection,line,decimalOdd}]};}

function payload(){return{
  updatedAt:now,
  bookmakers:{
    Bet365:[market('NEXT GOAL','home',null,2.05),market('TOTAL GOALS','over',2.5,1.92)],
    'Winamax FR':[market('NEXT GOAL','home',null,2.02),market('TOTAL GOALS','over',2.5,1.9)],
    SingBet:[market('TOTAL GOALS','over',2.5,1.94)]
  }
};}

test('ranked candidates are unique, Bet365-verified and preserve value order',()=>{
  const event={radar:{bestVerifiedMarket:first,rankedVerifiedMarkets:[first,second,{...second}]}};
  const candidates=rankedLiveConsensusCandidates(event,5);
  assert.deepEqual(candidates,[first,second]);
});

// 2026-09-02: the account owner explicitly authorized a Bet365-only LIVE gate (see
// docs/LIVE_POLICY_AUTHORITY.md) -- a lone exact Bet365 quote now clears the gate immediately,
// so the highest-ranked candidate with any exact Bet365 quote wins without needing peers.
test('uses one provider response and selects the first ranked line with an exact Bet365 quote',async()=>{
  let calls=0;
  const candidates=[first,second];
  const result=await fetchLiveConsensus({
    env:{BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS:'Bet365'},
    eventId:'event-1',selected:first,selectedCandidates:candidates,nowMs:Date.parse(now),
    fetchImpl:async()=>{calls+=1;return{ok:true,status:200,json:async()=>payload()};}
  });
  assert.equal(calls,1);
  assert.equal(result.ok,true);
  assert.equal(result.selectedCandidate,first);
  assert.equal(result.candidatesExamined,1);
  assert.equal(result.bookmakerCount,1,'Winamax FR never survives under Bet365-only');
  assert.equal(result.bet365.bookmaker,'Bet365');
  assert.equal(result.source,'provider');
  assert.equal(result.providerRequests,1);
});

test('reuses a complete prefetched scan payload without a second provider request',async()=>{
  let calls=0;
  const result=await fetchLiveConsensus({
    env:{BETPRO_ODDS_API_IO_KEY:'test'},eventId:'event-1',selected:first,selectedCandidates:[first,second],
    prefetchedQuotes:liveQuoteNormalizer.normalizeLiveQuotes(payload(),Date.parse(now)),
    prefetchedConsensusComplete:true,
    nowMs:Date.parse(now),
    fetchImpl:async()=>{calls+=1;throw new Error('must_not_call_provider');}
  });
  assert.equal(calls,0);
  assert.equal(result.ok,true);
  assert.equal(result.selectedCandidate,first);
  assert.equal(result.bookmakerCount,1,'Winamax FR never survives under Bet365-only');
  assert.equal(result.source,'prefetched_scan_payload');
  assert.equal(result.providerRequests,0);
});

test('complete prefetched consensus without any exact Bet365 quote remains fail-closed without repeating the request',async()=>{
  const limited=payload();
  delete limited.bookmakers.Bet365;
  let calls=0;
  const result=await fetchLiveConsensus({
    env:{BETPRO_ODDS_API_IO_KEY:'test'},eventId:'event-1',selected:first,selectedCandidates:[first,second],
    prefetchedQuotes:liveQuoteNormalizer.normalizeLiveQuotes(limited,Date.parse(now)),
    prefetchedConsensusComplete:true,
    nowMs:Date.parse(now),
    fetchImpl:async()=>{calls+=1;throw new Error('must_not_repeat_complete_request');}
  });
  assert.equal(calls,0);
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_VERIFICATION_REQUIRED']);
  assert.equal(result.bookmakerCount,0,'Winamax FR/SingBet never survive under Bet365-only, even without Bet365 present');
  assert.equal(result.source,'prefetched_scan_payload');
});

test('incomplete prefetched batch missing Bet365 retries the provider once and can recover',async()=>{
  const limited=payload();
  delete limited.bookmakers.Bet365;
  let calls=0;
  const result=await fetchLiveConsensus({
    env:{BETPRO_ODDS_API_IO_KEY:'test'},eventId:'event-1',selected:first,selectedCandidates:[first,second],
    prefetchedQuotes:liveQuoteNormalizer.normalizeLiveQuotes(limited,Date.parse(now)),
    prefetchedConsensusComplete:false,
    nowMs:Date.parse(now),
    fetchImpl:async()=>{calls+=1;return{ok:true,status:200,json:async()=>payload()};}
  });
  assert.equal(calls,1);
  assert.equal(result.ok,true);
  assert.equal(result.source,'provider');
  assert.equal(result.providerRequests,1);
});

test('remains fail-closed when no ranked line has an exact Bet365 quote',async()=>{
  const limited=payload();
  delete limited.bookmakers.Bet365;
  const result=await fetchLiveConsensus({
    env:{BETPRO_ODDS_API_IO_KEY:'test'},eventId:'event-1',selected:first,selectedCandidates:[first,second],nowMs:Date.parse(now),
    fetchImpl:async()=>({ok:true,status:200,json:async()=>limited})
  });
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_VERIFICATION_REQUIRED']);
  assert.equal(result.bookmakerCount,0,'Winamax FR/SingBet never survive under Bet365-only, even without Bet365 present');
});
