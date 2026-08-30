const test=require('node:test');
const assert=require('node:assert/strict');

class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
let seq=0;async function load(path){seq+=1;return import(`${path}?test=${seq}`);}

test('batches fixture enrichment and materializes lineup, players, team/player stats and events locally',async()=>{
  const {runFixtureIndividualBackfill}=await load('../../src/intelligence/api-football-individual-backfill.js'),{getTeamIndividualContext}=await load('../../src/intelligence/football-individual-warehouse.js'),LIVE_KV=new MemoryKV(),urls=[];
  const payload={response:[{fixture:{id:777},league:{id:39,season:2025},lineups:[{team:{id:10,name:'Alpha'},formation:'4-3-3',coach:{id:1,name:'Coach'},startXI:[{player:{id:99,name:'Player 99',pos:'F'}}],substitutes:[]}],statistics:[{team:{id:10,name:'Alpha'},statistics:[{type:'Shots on Goal',value:7}]}],players:[{team:{id:10,name:'Alpha'},players:[{player:{id:99,name:'Player 99'},statistics:[{games:{minutes:82,rating:'7.4'},shots:{total:5,on:3}}]}]}],events:[{time:{elapsed:21},team:{id:10,name:'Alpha'},player:{id:99,name:'Player 99'},assist:{id:null},type:'Goal',detail:'Normal Goal'}]}]};
  const result=await runFixtureIndividualBackfill({LIVE_KV,BETPRO_API_FOOTBALL_KEY:'test-key'},{fixtureIds:['777','778'],maxRequests:1},{fetchImpl:async url=>{urls.push(url);return new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}});}});
  assert.equal(result.requests,1);
  assert.equal(result.fixturesSeen,1);
  assert.equal(result.stored,6);
  assert.match(urls[0],/ids=777-778/);
  const context=await getTeamIndividualContext({LIVE_KV},'api-football:team:10');
  assert.equal(context.counts.player,1);
  assert.equal(context.counts.lineup,1);
  assert.equal(context.counts.statistic,2);
  assert.equal(context.counts.observation,1);
  assert.equal(context.providerRequests,0);
});