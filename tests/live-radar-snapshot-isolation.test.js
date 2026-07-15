const test = require('node:test');
const assert = require('node:assert/strict');

let moduleSequence=0;
async function loadModule(){ moduleSequence+=1; return import(`../src/operations/live-radar-admin.js?snapshot-isolation=${moduleSequence}`); }

function jsonResponse(response){
  return new Response(JSON.stringify({ response,errors:{} }),{ status:200,headers:{ 'content-type':'application/json' } });
}

function fixture(id,home,away){
  return {
    fixture:{ id,status:{ short:'2H',elapsed:64 } },
    league:{ name:'Isolation League' },
    teams:{ home:{ id:id*10,name:home },away:{ id:id*10+1,name:away } },
    goals:{ home:0,away:0 }
  };
}

function statistics(homeId,awayId,home,away){
  return [
    { team:{ id:homeId,name:home },statistics:[
      { type:'Shots on Goal',value:7 },{ type:'Total Shots',value:15 },{ type:'Corner Kicks',value:8 },
      { type:'Ball Possession',value:'62%' },{ type:'expected_goals',value:'1.84' }
    ] },
    { team:{ id:awayId,name:away },statistics:[
      { type:'Shots on Goal',value:2 },{ type:'Total Shots',value:6 },{ type:'Corner Kicks',value:2 },
      { type:'Ball Possession',value:'38%' },{ type:'expected_goals',value:'0.37' }
    ] }
  ];
}

function kvMock(){
  const values=new Map();
  return {
    async get(key,options){ const raw=values.get(key); return options?.type==='json'&&raw ? JSON.parse(raw) : raw ?? null; },
    async put(key,value){ values.set(key,value); }
  };
}

test('live scan snapshots are isolated by API-Football credential',async()=>{
  const { runLiveRadarScan }=await loadModule();
  const sharedKv=kvMock();
  const calls=[];
  const fetchImpl=async (url,options={})=>{
    const key=options.headers?.['x-apisports-key'];
    calls.push({ url,key });
    const first=key==='credential-one';
    const current=first ? fixture(101,'Alpha','Beta') : fixture(202,'Gamma','Delta');
    if(url.endsWith('/fixtures?live=all')) return jsonResponse([current]);
    if(url.includes('/fixtures/statistics?fixture=')){
      return jsonResponse(first
        ? statistics(1010,1011,'Alpha','Beta')
        : statistics(2020,2021,'Gamma','Delta'));
    }
    throw new Error(`unexpected_url_${url}`);
  };

  const first=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'credential-one',LIVE_KV:sharedKv },{ fetchImpl,limit:1 });
  const second=await runLiveRadarScan({ BETPRO_API_FOOTBALL_KEY:'credential-two',LIVE_KV:sharedKv },{ fetchImpl,limit:1 });

  assert.equal(first.events[0].fixtureId,101);
  assert.equal(second.events[0].fixtureId,202);
  assert.equal(second.scanCache.reused,false);
  assert.notEqual(first.scanCache.scope,second.scanCache.scope);
  assert.equal(calls.length,4);
});
