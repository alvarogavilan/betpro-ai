const test=require('node:test');
const assert=require('node:assert/strict');
const {importFootballDataCsv,buildFootballDataArchiveRecords}=require('../../src/intelligence/football-data-world-archive-importer');
const {readEventTimeline}=require('../../src/intelligence/world-sports-immutable-archive');

function kv(){const map=new Map();return{async get(key){return map.get(key)||null;},async put(key,value){map.set(key,value);}};}

const CSV=`Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,HS,AS,HST,AST,HC,AC,HY,AY,HR,AR,B365H,B365D,B365A,B365>2.5,B365<2.5\nMX1,01/08/2024,Cruz Azul,Toluca,2,1,H,1,0,H,14,9,6,3,5,4,2,3,0,0,1.80,3.50,4.20,1.90,1.95`;

test('Football-Data import is idempotent and historical Bet365 odds stay post-match research-only',async()=>{
  const store=kv();
  const first=await importFootballDataCsv(store,CSV,{competitionId:'liga-mx',season:'2024-25',ingestedAt:'2026-09-07T04:30:00.000Z'});
  assert.equal(first.rowsReceived,1);
  assert.equal(first.recordsBuilt,3);
  assert.equal(first.persisted,3);
  assert.equal(first.productionPricingEligible,false);

  const second=await importFootballDataCsv(store,CSV,{competitionId:'liga-mx',season:'2024-25',ingestedAt:'2026-09-07T04:30:00.000Z'});
  assert.equal(second.persisted,0);
  assert.equal(second.idempotent,3);

  const eventId='2024-08-01:cruz-azul:toluca';
  const before=await readEventTimeline(store,{sport:'soccer',eventId,asOf:'2024-08-01T20:00:00.000Z'});
  assert.equal(before.length,0,'post-match imported facts/odds must not leak into pre-match replay');

  const after=await readEventTimeline(store,{sport:'soccer',eventId,asOf:'2024-08-02T13:00:00.000Z'});
  assert.equal(after.length,3);
  const odds=after.find(row=>row.dataClass==='historical_odds');
  assert.equal(odds.bookmaker,'Bet365');
  assert.equal(odds.payload.pricingUse,'RESEARCH_REFERENCE_ONLY');
  assert.equal(odds.payload.exactSnapshotTimeKnown,false);
});

test('builder emits result, stats and only explicit Bet365 bookmaker columns',()=>{
  const [result,stats,odds]=buildFootballDataArchiveRecords({Date:'01/08/2024',HomeTeam:'Cruz Azul',AwayTeam:'Toluca',FTHG:'2',FTAG:'1',FTR:'H',HST:'6',AST:'3',B365H:'1.80',B365D:'3.50',B365A:'4.20'},{season:'2024-25',ingestedAt:'2026-09-07T04:30:00.000Z'});
  assert.equal(result.dataClass,'results');
  assert.equal(stats.dataClass,'match_stats');
  assert.equal(odds.dataClass,'historical_odds');
  assert.equal(odds.bookmaker,'Bet365');
  assert.equal(odds.marketIdentity.timestampExact,false);
});
