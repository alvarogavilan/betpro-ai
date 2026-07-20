const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-scan.js?rotation=${sequence}`); }
function response(data){ return new Response(JSON.stringify({ response:data,errors:{} }),{ status:200,headers:{ 'content-type':'application/json' } }); }
function stats(){ return [
  { team:{ id:1,name:'Second' },statistics:[{ type:'Shots on Goal',value:5 },{ type:'Total Shots',value:11 },{ type:'Corner Kicks',value:6 },{ type:'Ball Possession',value:'57%' }] },
  { team:{ id:2,name:'Ready' },statistics:[{ type:'Shots on Goal',value:2 },{ type:'Total Shots',value:5 },{ type:'Corner Kicks',value:2 },{ type:'Ball Possession',value:'43%' }] }
]; }

test('uses the same two-call empty-statistics budget across two Bet365 fixtures',async()=>{
  const { recoverMatchedFixtureStatistics }=await loadModule();
  const base={ events:[
    { fixtureId:111,homeTeamId:1,homeTeam:'First',awayTeamId:2,awayTeam:'Empty',scoreline:'0-0',status:'2H',minute:60,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } },
    { fixtureId:222,homeTeamId:1,homeTeam:'Second',awayTeamId:2,awayTeam:'Ready',scoreline:'0-0',status:'2H',minute:40,statisticsError:'LIVE_STATS_EMPTY',radar:{ blockers:['LIVE_STATS_MISSING'],recommendedMarkets:[] } }
  ] };
  const payloads={ 111:{ eventId:'a' },222:{ eventId:'b' } };
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('fixture=111')) return response([]);
    if(url.includes('fixture=222')) return response(stats());
    throw new Error(`unexpected_${url}`);
  };
  const result=await recoverMatchedFixtureStatistics(
    { BETPRO_API_FOOTBALL_KEY:'rotation-key' },
    base,
    payloads,
    { fetchImpl,matchedStatisticsRetryDelayMs:0,statisticsRecoveryLimit:2,emptyStatisticsAttempts:1 }
  );
  assert.equal(result.diagnostics.targetLimit,2);
  assert.equal(result.diagnostics.emptyStatisticsAttemptsPerFixture,1);
  assert.deepEqual(result.diagnostics.targetedFixtureIds,[111,222]);
  assert.deepEqual(result.diagnostics.recoveredFixtureIds,[222]);
  assert.deepEqual(result.diagnostics.emptyStatisticsRetries,[]);
  assert.deepEqual(result.diagnostics.failed[0],{ fixtureId:111,stage:'statistics',attempt:1,error:'LIVE_STATS_EMPTY' });
  assert.equal(calls.length,2);
  assert.equal(result.events[1].statisticsError,null);
});