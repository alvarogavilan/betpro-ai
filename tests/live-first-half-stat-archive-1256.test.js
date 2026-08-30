const test=require('node:test');
const assert=require('node:assert/strict');

class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}

test('archives exact first-half LIVE stats by fixture and team without provider calls',async()=>{
  const mod=await import('../src/intelligence/live-first-half-stat-archive.js');
  const kv=new MemoryKV();
  const generatedAt='2026-08-30T21:25:00.000Z';
  await kv.put(mod.SNAPSHOT_KEY,JSON.stringify({generatedAt,events:[{fixtureId:901,homeTeamId:'api-football:team:10',awayTeamId:'api-football:team:20',homeTeam:'Local',awayTeam:'Visitante',minute:32,status:'1H',scoreline:'0-0',radar:{period:'1H',values:{home:{shotsOnTarget:4,totalShots:9,xg:0.78,corners:3,dangerousAttacks:28},away:{shotsOnTarget:2,totalShots:5,xg:0.41,corners:1,dangerousAttacks:17}},momentumScore:69,signalCount:4}}]}));
  const result=await mod.archiveFirstHalfLiveStats({LIVE_KV:kv});
  assert.equal(result.ok,true);
  assert.equal(result.archived,1);
  const home=await mod.loadFirstHalfTeamHistory({LIVE_KV:kv},'10');
  assert.equal(home.fixtures.length,1);
  assert.equal(home.fixtures[0].total.shotsOnTarget,6);
  assert.equal(home.fixtures[0].own.shotsOnTarget,4);
  assert.equal(home.fixtures[0].opponent.shotsOnTarget,2);
  assert.equal(home.fixtures[0].minute,32);
  assert.equal(home.fixtures[0].pace45.totalShotsOnTarget,8.44);
});

test('keeps the latest first-half snapshot for each team fixture and summarizes normalized pace',async()=>{
  const mod=await import('../src/intelligence/live-first-half-stat-archive.js');
  const kv=new MemoryKV();
  const writeScan=async(minute,sot,shots,xg,at)=>kv.put(mod.SNAPSHOT_KEY,JSON.stringify({generatedAt:at,events:[{fixtureId:902,homeTeamId:'10',awayTeamId:'20',homeTeam:'A',awayTeam:'B',minute,status:'1H',radar:{period:'1H',values:{home:{shotsOnTarget:sot,totalShots:shots,xg},away:{shotsOnTarget:1,totalShots:3,xg:0.2}}}}]}));
  await writeScan(20,2,5,0.4,'2026-08-30T20:20:00.000Z');await mod.archiveFirstHalfLiveStats({LIVE_KV:kv});
  await writeScan(40,5,12,1.1,'2026-08-30T20:40:00.000Z');await mod.archiveFirstHalfLiveStats({LIVE_KV:kv});
  const home=await mod.loadFirstHalfTeamHistory({LIVE_KV:kv},'10');
  assert.equal(home.fixtures.length,1);
  assert.equal(home.fixtures[0].minute,40);
  const summary=mod.summarizeFirstHalfStatHistory(home);
  assert.equal(summary.matches,1);
  assert.equal(summary.fivePlusSotPacePct,100);
  assert.equal(summary.tenPlusShotsPacePct,100);
});

test('does not archive second-half snapshots',async()=>{
  const mod=await import('../src/intelligence/live-first-half-stat-archive.js');
  assert.equal(mod.eligible({minute:61,status:'2H',radar:{period:'2H'}}),false);
});
