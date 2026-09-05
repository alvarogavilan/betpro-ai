const test=require('node:test');
const assert=require('node:assert/strict');
const {isMajorMarketReference,comparePrematchDiscoveryRows,balancePrematchDiscoveryRows}=require('../../src/ingestion/prematch-league-priority');

function row(key,{overlap=0,targetScore=0,events=1}={}){return{sport:{key},overlap,targetScore,events:Array.from({length:events},(_,i)=>({id:`${key}-${i}`}))};}

test('classifies only explicit top-market references as major',()=>{
  assert.equal(isMajorMarketReference(row('soccer_epl')),true);
  assert.equal(isMajorMarketReference(row('soccer_spain_la_liga')),true);
  assert.equal(isMajorMarketReference(row('soccer_england_league1')),false);
  assert.equal(isMajorMarketReference(row('soccer_norway_eliteserien')),false);
});

test('exact Bet365 overlap remains stronger than minor-league preference',()=>{
  const major=row('soccer_epl',{overlap:2,events:2});
  const minor=row('soccer_england_league1',{overlap:1,events:20});
  assert.equal([major,minor].sort(comparePrematchDiscoveryRows)[0],major);
});

test('target competition relevance remains stronger than minor-league preference',()=>{
  const major=row('soccer_spain_la_liga',{targetScore:225,events:2});
  const minor=row('soccer_spain_segunda_division',{targetScore:125,events:20});
  assert.equal([minor,major].sort(comparePrematchDiscoveryRows)[0],major);
});

test('when overlap and target relevance tie, under-covered league outranks major even with fewer events',()=>{
  const major=row('soccer_epl',{events:10});
  const minor=row('soccer_england_league1',{events:2});
  assert.equal([major,minor].sort(comparePrematchDiscoveryRows)[0],minor);
});

test('default five-sport request window keeps four under-covered lanes plus one major calibration lane',()=>{
  const rows=[
    row('soccer_epl',{events:20}),
    row('soccer_england_league1',{events:6}),
    row('soccer_england_league2',{events:5}),
    row('soccer_scotland_premiership',{events:4}),
    row('soccer_norway_eliteserien',{events:3}),
    row('soccer_finland_veikkausliiga',{events:2})
  ];
  const first=balancePrematchDiscoveryRows(rows,5).slice(0,5);
  assert.equal(first.filter(isMajorMarketReference).length,1);
  assert.equal(first.filter(row=>!isMajorMarketReference(row)).length,4);
});
