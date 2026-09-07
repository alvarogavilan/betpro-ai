const test=require('node:test');
const assert=require('node:assert/strict');
const {buildFootballDataUrl,importFootballDataSeason}=require('../../src/operations/world-archive-football-data-import');
function kv(){const map=new Map();return{map,async get(k){return map.get(k)||null;},async put(k,v){map.set(k,v);}};}

test('buildFootballDataUrl only accepts season/division tokens',()=>{
  assert.equal(buildFootballDataUrl('2526','E0'),'https://www.football-data.co.uk/mmz4281/2526/E0.csv');
  assert.throws(()=>buildFootballDataUrl('../x','E0'),/SEASON_INVALID/);
  assert.throws(()=>buildFootballDataUrl('2526','../../x'),/DIVISION_INVALID/);
});

test('imports a real-shaped season CSV into immutable archive without production pricing',async()=>{
  const store=kv();const csv='Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HST,AST,B365H,B365D,B365A\nE0,16/08/25,Liverpool,Bournemouth,4,2,H,10,3,1.40,5.00,7.00\n';
  let requested='';const result=await importFootballDataSeason({LIVE_KV:store},{season:'2526',division:'E0',nowMs:Date.parse('2026-09-07T04:35:00Z'),fetchImpl:async url=>{requested=String(url);return{ok:true,status:200,async text(){return csv;}};}});
  assert.equal(result.ok,true);assert.equal(result.rowsReceived,1);assert.equal(result.productionPricingEligible,false);assert.equal(result.season,'2526');assert.equal(result.division,'E0');assert.equal(requested,'https://www.football-data.co.uk/mmz4281/2526/E0.csv');assert.ok(result.persisted>=2);
});
