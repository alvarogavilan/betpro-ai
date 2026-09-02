const test = require('node:test');
const assert = require('node:assert/strict');
const adapter = require('../../src/intelligence/api-football-live-radar-adapter');
const radar = require('../../src/intelligence/live-radar-engine');
const probabilityModel = require('../../src/intelligence/live-market-probability-model');
const lineExpander = require('../../src/intelligence/live-market-line-expander');
const quoteNormalizer = require('../../src/intelligence/bet365-live-quote-normalizer');
const ranker = require('../../src/intelligence/live-market-opportunity-ranker');

const NOW = Date.parse('2026-07-22T17:20:00.000Z');

function statistics() {
  return [
    { team:{ id:10,name:'Home' },statistics:[
      { type:'Expected Goals',value:'0.85' },{ type:'Shots on Goal',value:4 },{ type:'Total Shots',value:9 },
      { type:'Dangerous Attacks',value:31 },{ type:'Corner Kicks',value:4 },{ type:'Ball Possession',value:'59%' }
    ]},
    { team:{ id:20,name:'Away' },statistics:[
      { type:'Expected Goals',value:'0.35' },{ type:'Shots on Goal',value:1 },{ type:'Total Shots',value:4 },
      { type:'Dangerous Attacks',value:16 },{ type:'Corner Kicks',value:1 },{ type:'Ball Possession',value:'41%' }
    ]}
  ];
}

function fixture(status='1H',minute=32){
  return { fixture:{ id:100,status:{ short:status,elapsed:minute } },teams:{ home:{ id:10,name:'Home' },away:{ id:20,name:'Away' } },goals:{ home:0,away:0 } };
}

test('API-Football adapter preserves the raw first-half period',()=>{
  const result=adapter.buildApiFootballLiveRadar({fixture:fixture('1H',32),statistics:statistics()});
  assert.equal(result.period,'1H');
  assert.equal(result.model,'live-radar-v4');
});

test('radar signals a first-half total only during a verified first-half window',()=>{
  const firstHalf=adapter.buildApiFootballLiveRadar({fixture:fixture('1H',32),statistics:statistics()});
  const candidate=firstHalf.recommendedMarkets.find(item=>item.market==='first_half_total_goals_live');
  assert.ok(candidate);
  assert.equal(candidate.period,'1h');
  assert.equal(candidate.selection,'over');
  assert.deepEqual(candidate.evidence.scoreline,{home:0,away:0,total:0});
  assert.ok(candidate.evidence.totalXg>=1.2);

  const secondHalf=adapter.buildApiFootballLiveRadar({fixture:fixture('2H',55),statistics:statistics()});
  assert.equal(secondHalf.recommendedMarkets.some(item=>item.market==='first_half_total_goals_live'),false);

  const lateFirstHalf=adapter.buildApiFootballLiveRadar({fixture:fixture('1H',43),statistics:statistics()});
  assert.equal(lateFirstHalf.recommendedMarkets.some(item=>item.market==='first_half_total_goals_live'),false);
});

test('first-half exact lines are bounded, monotonic and fail closed without a score',()=>{
  const candidate={market:'first_half_total_goals_live',selection:'over',period:'1h',evidence:{minute:32,signalCount:5,momentumScore:73,scoreline:{home:0,away:0,total:0},totalXg:1.2,totalShotsOnTarget:5}};
  // 2026-08-31 (commit 17e2da9c, "prefer one-more-goal lines for live overs"): OVER now expands
  // to exactly the next half-line only -- the most disciplined "one more goal" line -- not a
  // 3-line stack. UNDER keeps the bounded 3-line ladder because its risk geometry differs.
  const overExpanded=lineExpander.expandCandidate(candidate);
  assert.deepEqual(overExpanded.map(item=>item.line),[0.5]);
  assert.ok(overExpanded[0].modelProbability>0&&overExpanded[0].modelProbability<1);
  assert.equal(overExpanded[0].probabilitySource,'CONSERVATIVE_OBSERVED_PACE_MODEL_V1');

  const underCandidate={...candidate,selection:'under'};
  const underExpanded=lineExpander.expandCandidate(underCandidate);
  assert.deepEqual(underExpanded.map(item=>item.line),[0.5,1.5,2.5]);
  assert.ok(underExpanded.every(item=>item.modelProbability>0&&item.modelProbability<1));
  assert.ok(underExpanded[0].modelProbability>underExpanded[1].modelProbability);
  assert.ok(underExpanded[1].modelProbability>underExpanded[2].modelProbability);
  assert.equal(underExpanded.every(item=>item.probabilitySource==='CONSERVATIVE_OBSERVED_PACE_MODEL_V1'),true);

  assert.equal(lineExpander.projectedLines({...candidate,evidence:{...candidate.evidence,scoreline:null}}).length,0);
  assert.equal(probabilityModel.probabilityForExactLine({...candidate,evidence:{...candidate.evidence,totalXg:null,totalShotsOnTarget:null}},0.5),null);
});

test('Bet365 verification requires the exact first-half period and line',()=>{
  const payload={timestamp:NOW,bookmakers:{Bet365:[
    {name:'Total Goals',period:'live',odds:[{selection:'over',line:0.5,decimalOdd:1.85,timestamp:NOW}]},
    {name:'Total Goals',period:'1H',odds:[{selection:'over',line:0.5,decimalOdd:2.05,timestamp:NOW}]}
  ]}};
  const quotes=quoteNormalizer.normalizeBet365LiveQuotes(payload,NOW);
  const exact=quoteNormalizer.verifyBet365LiveCandidate({market:'first_half_total_goals_live',selection:'over',line:0.5,period:'1h'},quotes);
  assert.equal(exact.verified,true);
  assert.equal(exact.quote.period,'1h');
  assert.equal(exact.quote.decimalOdd,2.05);

  const fullTimeOnly=quotes.filter(quote=>quote.period==='live');
  const rejected=quoteNormalizer.verifyBet365LiveCandidate({market:'first_half_total_goals_live',selection:'over',line:0.5,period:'1h'},fullTimeOnly);
  assert.equal(rejected.verified,false);
});

test('Bet365 LIVE infers first-half period from the market label only when explicit period is absent',()=>{
  const inferredPayload={timestamp:NOW,bookmakers:{Bet365:[
    {name:'First Half Total Goals',odds:[{selection:'over',line:0.5,decimalOdd:2.05,timestamp:NOW}]}
  ]}};
  const inferredQuotes=quoteNormalizer.normalizeBet365LiveQuotes(inferredPayload,NOW);
  const inferred=quoteNormalizer.verifyBet365LiveCandidate({market:'first_half_total_goals_live',selection:'over',line:0.5,period:'1h'},inferredQuotes);
  assert.equal(inferred.verified,true);
  assert.equal(inferred.quote.period,'1h');

  const explicitLivePayload={timestamp:NOW,bookmakers:{Bet365:[
    {name:'First Half Total Goals',period:'LIVE',odds:[{selection:'over',line:0.5,decimalOdd:2.05,timestamp:NOW}]}
  ]}};
  const explicitLiveQuotes=quoteNormalizer.normalizeBet365LiveQuotes(explicitLivePayload,NOW);
  assert.equal(explicitLiveQuotes[0].period,'live');
  const rejected=quoteNormalizer.verifyBet365LiveCandidate({market:'first_half_total_goals_live',selection:'over',line:0.5,period:'1h'},explicitLiveQuotes);
  assert.equal(rejected.verified,false,'an explicit provider period must override label inference');
});

test('documented Odds-API.io Totals HT stays first-half and cannot contaminate a full-live total',()=>{
  const payload={timestamp:NOW,bookmakers:{Bet365:[
    {name:'Totals HT',updatedAt:NOW,odds:[{hdp:0.5,over:'2.05',under:'1.75'}]}
  ]}};
  const quotes=quoteNormalizer.normalizeBet365LiveQuotes(payload,NOW);
  assert.equal(quotes.length,2);
  assert.ok(quotes.every(quote=>quote.market==='total_goals'));
  assert.ok(quotes.every(quote=>quote.period==='1h'));
  assert.ok(quotes.every(quote=>quote.line===0.5));

  const firstHalf=quoteNormalizer.verifyBet365LiveCandidate({market:'first_half_total_goals_live',selection:'over',line:0.5,period:'1h'},quotes);
  assert.equal(firstHalf.verified,true);

  const fullLive=quoteNormalizer.verifyBet365LiveCandidate({market:'total_goals_live',selection:'over',line:0.5},quotes);
  assert.equal(fullLive.verified,false,'period-less LIVE candidates must default to the full live market, never HT');

  const expanded=lineExpander.expandLiveMarketCandidates([{market:'total_goals_live',selection:'over',evidence:{scoreline:{total:0},minute:32,signalCount:5,totalXg:1.2,totalShotsOnTarget:5}}]);
  assert.ok(expanded.length>0);
  assert.ok(expanded.every(candidate=>candidate.period==='live'));
});

test('ranker treats first-half totals as exact-line markets and preserves current quality gates',()=>{
  const eligible=ranker.evaluateMarketOpportunity({
    market:'first_half_total_goals_live',selection:'over',period:'1h',line:0.5,
    minute:32,signalCount:5,modelProbability:0.62,bet365Verified:true,bet365Quote:{decimalOdd:2.05},
    evidence:{minute:32,signalCount:5,momentumScore:73,scoreline:{home:0,away:0,total:0},totalXg:1.2,totalShotsOnTarget:5}
  });
  assert.equal(eligible.qualityGates.exactLineRequired,true);
  assert.equal(eligible.rejectionReasons.includes('SUPPORTED_LIVE_MARKET_REQUIRED'),false);
  assert.equal(eligible.rejectionReasons.includes('EXACT_LIVE_LINE_REQUIRED'),false);
  assert.equal(eligible.selectionEligible,true);

  const missingLine=ranker.evaluateMarketOpportunity({...eligible,line:null});
  assert.ok(missingLine.rejectionReasons.includes('EXACT_LIVE_LINE_REQUIRED'));
});
