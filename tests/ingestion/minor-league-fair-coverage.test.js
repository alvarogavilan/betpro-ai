const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {selectOddsSportRows}=require('../../src/ingestion/the-odds-api-active-football');
const {isMajorMarketReference}=require('../../src/ingestion/prematch-league-priority');

function row(key,{overlap=0,targetScore=0,events=2}={}){
  return{sport:{key},overlap,targetScore,events:Array.from({length:events},(_,index)=>({id:`${key}-${index}`}))};
}

test('exact-overlap PREMATCH pool still reserves rotating capacity for active secondary leagues',()=>{
  const primary=[
    row('soccer_epl',{overlap:4}),
    row('soccer_spain_la_liga',{overlap:4}),
    row('soccer_germany_bundesliga',{overlap:3}),
    row('soccer_italy_serie_a',{overlap:3}),
    row('soccer_france_ligue_one',{overlap:2}),
    row('soccer_uefa_champs_league',{overlap:2})
  ];
  const secondary=Array.from({length:20},(_,index)=>row(`soccer_minor_${String(index).padStart(2,'0')}`,{events:3+index}));
  const rows=[...primary,...secondary];
  const first=selectOddsSportRows(rows,[{competition:'Premier League'}],20,20,0).selected;
  const second=selectOddsSportRows(rows,[{competition:'Premier League'}],20,20,7).selected;
  assert.equal(first.length,20);
  assert.ok(first.filter(item=>!isMajorMarketReference(item)).length>=6,'minor/secondary leagues must receive material price capacity');
  const firstSecondary=first.filter(item=>!primary.includes(item)).map(item=>item.sport.key).sort();
  const secondSecondary=second.filter(item=>!primary.includes(item)).map(item=>item.sport.key).sort();
  assert.notDeepEqual(secondSecondary,firstSecondary,'secondary league coverage must rotate across cycles');
});

test('fast LIVE lane monitors the full practical universe while keeping expensive deep checks bounded',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../../src/runtime/live-fast-cycle-v53.js'),'utf8');
  assert.match(source,/const FAST_SCAN_LIMIT=20;/);
  assert.match(source,/const FAST_UNIVERSE_RECORD_LIMIT=250;/);
  assert.match(source,/const FAST_BET365_QUERY_LIMIT=8;/);
  assert.match(source,/telemetry\.fullUniverse=rows\.slice\(0,FAST_UNIVERSE_RECORD_LIMIT\)/);
  assert.match(source,/bet365CatalogCount:bet365Count/);
  assert.match(source,/monitoringMode:'FULL_UNIVERSE_LIGHTWEIGHT_PLUS_ROTATING_DEEP_SCAN'/);
  assert.match(source,/const nextCursor=\(cursor\+FAST_SCAN_LIMIT\)%rows\.length;/);
});
