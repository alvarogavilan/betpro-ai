const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../src/operations/live-radar-verified-scan.js?catalog-priority=${sequence}`);}

function event(fixtureId,homeTeam,awayTeam,minute=60){return{fixtureId,homeTeam,awayTeam,minute,status:'2H',radar:{recommendedMarkets:[],signalCount:0,momentumScore:0}};}

test('prioritizes fixtures already known in the cached Bet365 catalog without increasing the query budget',async()=>{
  const { catalogMatchedBet365Targets }=await loadModule();
  const events=[
    event(1,'Missing One','Missing Two',70),
    event(2,'Also Missing','Still Missing',65),
    event(3,'Nizhniy Novgorod','Dinamo Moscow',55),
    event(4,'Another Missing','Another Away',50)
  ];
  const catalog=[{id:'evt-3',home:'Nizhny Novgorod',away:'Dynamo Moscow'}];
  const targets=catalogMatchedBet365Targets(events,catalog,2);
  assert.equal(targets.length,2);
  assert.equal(targets[0].fixtureId,3);
  assert.equal(new Set(targets.map(item=>item.fixtureId)).size,2);
});

test('falls back to normal radar priority when cached catalog has no demonstrated match',async()=>{
  const { prioritizedBet365Targets,catalogMatchedBet365Targets }=await loadModule();
  const events=[event(11,'Alpha','Beta',72),event(12,'Gamma','Delta',62),event(13,'Epsilon','Zeta',52)];
  const expected=prioritizedBet365Targets(events,2).map(item=>item.fixtureId);
  const actual=catalogMatchedBet365Targets(events,[{id:'unrelated',home:'Other','away':'Else'}],2).map(item=>item.fixtureId);
  assert.deepEqual(actual,expected);
});
