const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {normalizeFeed,governedConsensusCandidate}=require('../../src/ingestion/feed-pipeline');

function singleBookmakerFeed(){
  const now=new Date().toISOString();
  return{
    source:'the-odds-api',
    fetchedAt:now,
    events:[{
      id:'real-event-1',
      sport:'football',
      competition:'Real League',
      startsAt:new Date(Date.now()+60*60*1000).toISOString(),
      homeTeam:'Home',
      awayTeam:'Away',
      status:'scheduled',
      odds:[
        {market:'match_winner',selection:'home',decimalOdd:2.1,bookmaker:'Bet365',timestamp:now},
        {market:'match_winner',selection:'draw',decimalOdd:3.2,bookmaker:'Bet365',timestamp:now},
        {market:'match_winner',selection:'away',decimalOdd:3.4,bookmaker:'Bet365',timestamp:now}
      ]
    }]
  };
}

test('a Bet365-only market is evaluated without peer-bookmaker depth',()=>{
  const result=normalizeFeed(singleBookmakerFeed(),{requireRealMetrics:true});
  assert.equal(result.accepted.length,3);
  assert.equal(result.accepted.every(item=>item.bookmaker.toLowerCase()==='bet365'),true);
  assert.equal(result.accepted.every(item=>item.consensusTrace.validBookmakers===1),true);
  assert.equal(result.accepted.every(item=>item.consensusTrace.minValidBookmakers===1),true);
  assert.equal(result.accepted.every(item=>item.availableOdds.length===1&&item.availableOdds[0].bookmaker.toLowerCase()==='bet365'),true);
  assert.equal(result.rejected.some(item=>item.reason==='insufficient_bookmakers'),false);
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): a bookmaker quote is a price,
  // never the independent BetPro model -- de-vigging Bet365's own price and comparing it back
  // against Bet365's own odds is circular and can never be a real value signal. Rather than
  // blocking every Bet365-only market on that self-referential math (which would make PREMATCH
  // produce zero real picks forever), such candidates pass through as ANALYZE/PASSED with
  // expectedValue/expectedEdge honestly reported as pending (0), tagged
  // valueLane:'BET365_INDEPENDENT' -- real value judgment is deferred to the independent sporting
  // probability model (sporting-probability-model.js's applyIndependentModel), never fabricated
  // here. Verified empirically.
  assert.equal(result.accepted.filter(governedConsensusCandidate).length,3);
  assert.equal(result.accepted.every(item=>item.radarState==='ANALYZE'),true);
  assert.equal(result.accepted.every(item=>item.valueLane==='BET365_INDEPENDENT'),true);
  assert.equal(result.accepted.every(item=>item.expectedValue===0&&item.expectedEdge===0),true);
});
test('production requests two bookmaker regions and the governed prematch market set',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  assert.match(wrangler,/BETPRO_THE_ODDS_API_REGIONS = "eu,uk"/);
  assert.match(wrangler,/BETPRO_THE_ODDS_API_MARKETS = "h2h,totals,btts,spreads"/);
  // 2026-08-28 (f1dbfd3d, "Restore governed LIVE-only mode and keep approved X publishing"):
  // an explicit CEO recovery decision re-enabled the repo's existing LIVE-only isolation so
  // PREMATCH acquisition stops consuming provider capacity while LIVE, private human review,
  // Shadow Ledger and approved X publishing stay intact -- deliberately "true".
  assert.match(wrangler,/BETPRO_LIVE_SKIP_PREMATCH_FEED = "true"/);
});
