const test = require('node:test');
const assert = require('node:assert/strict');

async function loadModule(){ return import('../src/operations/live-radar-admin.js'); }

function jsonResponse(response,status=200){
  return new Response(JSON.stringify({ response,errors:{} }),{ status,headers:{ 'content-type':'application/json' } });
}

function liveFixture(){
  return {
    fixture:{ id:123,status:{ short:'2H',elapsed:64 } },
    league:{ name:'Minor League' },
    teams:{ home:{ id:10,name:'Alpha FC' },away:{ id:20,name:'Beta United' } },
    goals:{ home:0,away:0 }
  };
}

function liveStatistics(){
  return [
    { team:{ id:10,name:'Alpha FC' },statistics:[
      { type:'Shots on Goal',value:7 },{ type:'Total Shots',value:15 },{ type:'Corner Kicks',value:8 },
      { type:'Ball Possession',value:'62%' },{ type:'expected_goals',value:'1.84' },
      { type:'Fouls',value:12 },{ type:'Yellow Cards',value:2 }
    ] },
    { team:{ id:20,name:'Beta United' },statistics:[
      { type:'Shots on Goal',value:2 },{ type:'Total Shots',value:6 },{ type:'Corner Kicks',value:2 },
      { type:'Ball Possession',value:'38%' },{ type:'expected_goals',value:'0.37' },
      { type:'Fouls',value:10 },{ type:'Yellow Cards',value:1 }
    ] }
  ];
}

test('live radar admin scan returns read-only actionable diagnostics',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([liveFixture()]);
    if(url.includes('/fixtures/statistics?fixture=123')) return jsonResponse(liveStatistics());
    throw new Error(`unexpected_url_${url}`);
  };
  const result=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'test-key' },{ fetchImpl,limit:4 });
  assert.equal(result.ok,true);
  assert.equal(result.liveFixturesReceived,1);
  assert.equal(result.eventsAnalyzed,1);
  assert.equal(result.actionableEvents,1);
  assert.equal(result.candidates[0].radar.dominantSide,'home');
  assert.ok(result.candidates[0].radar.recommendedMarkets.some(item=>item.market==='next_goal'));
  assert.equal(result.marketCoverage.marketFamiliesCatalogued,8);
  assert.ok(result.marketCoverage.signalsGenerated>=5);
  assert.equal(result.marketCoverage.quotedMarkets,0);
  assert.equal(result.marketCoverage.bet365VerifiedMarkets,0);
  assert.equal(result.marketCoverage.picksReady,0);
  assert.equal(result.marketCoverage.blocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(result.safety.externalEffectsExecuted,false);
  assert.equal(result.safety.humanReviewRequired,true);
  assert.equal(calls.length,2);
});

test('live radar admin scan fails closed without API-Football credentials',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const result=await runLiveRadarScan({}, { fetchImpl:async()=>{ throw new Error('must_not_call'); } });
  assert.equal(result.ok,false);
  assert.equal(result.error,'api_football_not_configured');
  assert.equal(result.events.length,0);
});

test('live radar admin handler requires the admin token',async()=>{
  const { handleLiveRadarAdmin }=await loadModule();
  const request=new Request('https://example.test/api/admin/live/radar/scan',{ method:'POST',body:'{}',headers:{ 'content-type':'application/json' } });
  const response=await handleLiveRadarAdmin(request,{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_API_FOOTBALL_KEY:'key' });
  assert.equal(response.status,401);
  const body=await response.json();
  assert.equal(body.error,'unauthorized');
  assert.equal(body.safety.externalEffectsExecuted,false);
});