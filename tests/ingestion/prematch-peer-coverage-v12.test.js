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

test('a Bet365-only market is not counted as an accepted governed opportunity',()=>{
  const result=normalizeFeed(singleBookmakerFeed(),{requireRealMetrics:true});
  assert.equal(result.accepted.length,3);
  assert.equal(result.accepted.filter(governedConsensusCandidate).length,0);
  assert.equal(result.rejected.filter(item=>item.reason==='insufficient_bookmakers').length,3);
  for(const item of result.accepted){
    assert.equal(item.radarState,'BLOCKED');
    assert.equal(item.ruleStatus,'BLOCKED');
    assert.equal(item.reasonCodes[0],'INSUFFICIENT_BOOKMAKERS');
    assert.equal(item.reasonCodes.includes('MODEL_METRICS_MISSING'),true);
  }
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
