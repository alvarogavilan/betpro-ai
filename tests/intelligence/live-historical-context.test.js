const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function load(){sequence+=1;return import(`../../src/intelligence/live-historical-context.js?test=${sequence}`);}
function fixture(id,date,homeTeamId,awayTeamId,home,away){return{canonicalId:`api-football:fixture:${id}`,observedAt:date,data:{date,homeTeamId,awayTeamId,teamIds:[homeTeamId,awayTeamId],goals:{home,away}}};}

test('summarizeTeam derives results, goals, BTTS, totals and home-away splits from stored fixtures',async()=>{
  const {summarizeTeam}=await load();
  const team='api-football:team:1';
  const rows=[
    fixture(1,'2026-08-29T20:00:00Z',team,'api-football:team:2',2,1),
    fixture(2,'2026-08-20T20:00:00Z','api-football:team:3',team,0,0),
    fixture(3,'2026-08-10T20:00:00Z',team,'api-football:team:4',1,3)
  ];
  const result=summarizeTeam(rows,team);
  assert.equal(result.matches,3);
  assert.equal(result.wins,1);
  assert.equal(result.draws,1);
  assert.equal(result.losses,1);
  assert.equal(result.goalsFor,3);
  assert.equal(result.goalsAgainst,4);
  assert.equal(result.home.matches,2);
  assert.equal(result.away.matches,1);
  assert.equal(result.bttsPct,66.7);
  assert.equal(result.over25Pct,66.7);
});

test('summarizeHeadToHead keeps both team perspectives over the same meetings',async()=>{
  const {summarizeHeadToHead}=await load();
  const home='api-football:team:1',away='api-football:team:2';
  const rows=[fixture(1,'2026-08-29T20:00:00Z',home,away,2,1),fixture(2,'2026-01-10T20:00:00Z',away,home,3,1)];
  const result=summarizeHeadToHead(rows,home,away);
  assert.equal(result.matches,2);
  assert.equal(result.homeTeam.wins,1);
  assert.equal(result.homeTeam.losses,1);
  assert.equal(result.awayTeam.wins,1);
  assert.equal(result.awayTeam.losses,1);
});

test('pair cache key is symmetric so the same two teams reuse one historical snapshot',async()=>{
  const {cacheKey}=await load();
  assert.equal(cacheKey('api-football:team:20','api-football:team:10'),cacheKey('api-football:team:10','api-football:team:20'));
});