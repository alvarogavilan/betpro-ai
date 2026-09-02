const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function loadModule(){
  sequence += 1;
  return import(`../src/operations/live-radar-verified-scan.js?query-plan=${sequence}`);
}

function fixture(fixtureId, homeTeam, awayTeam, minute = 30, signal = false){
  return {
    fixtureId,
    homeTeam,
    awayTeam,
    minute,
    status:'1H',
    radar:{
      recommendedMarkets:signal?[{market:'total_goals',selection:'over',line:2.5}]:[],
      signalCount:signal?3:0,
      momentumScore:signal?64:0
    }
  };
}

test('automatic Bet365 plan spends no paid request when no LIVE signal can become a pick', async()=>{
  const { bet365AutomaticQueryPlan } = await loadModule();
  const events = Array.from({ length:12 },(_,index)=>fixture(index + 1,`Home ${index + 1}`,`Away ${index + 1}`,20 + index));
  const plan = bet365AutomaticQueryPlan(events,2);

  assert.equal(plan.targets.length,0);
  assert.equal(plan.maxOddsQueries,0);
  assert.equal(plan.skippedReason,'NO_CURRENT_LIVE_SIGNAL_CANDIDATES');
});

test('automatic Bet365 plan keeps every signalled candidate while bounding paid odds calls', async()=>{
  const { bet365AutomaticQueryPlan } = await loadModule();
  const events = [
    fixture(1,'No Signal Home','No Signal Away',25,false),
    fixture(2,'Signal Home A','Signal Away A',30,true),
    fixture(3,'Signal Home B','Signal Away B',55,true)
  ];
  const plan = bet365AutomaticQueryPlan(events,1);

  assert.deepEqual(new Set(plan.targets.map(event=>event.fixtureId)),new Set([2,3]));
  assert.equal(plan.maxOddsQueries,1);
  assert.equal(plan.skippedReason,null);
});

test('cached catalog ordering never shrinks the supplied candidate set before fresh catalog matching', async()=>{
  const { catalogMatchedBet365Candidates } = await loadModule();
  const events = [
    fixture(1,'Missing One','Missing Two'),
    fixture(2,'Also Missing','Still Missing'),
    fixture(3,'Deportes Iquique','Antofagasta'),
    fixture(4,'Union Omaha','Richmond Kickers'),
    fixture(5,'Huntsville City','Inter Miami II')
  ];
  const catalog = [
    { id:'event-3',homeTeam:'Deportes Iquique',awayTeam:'Antofagasta' },
    { id:'event-4',homeTeam:'Union Omaha',awayTeam:'Richmond Kickers' },
    { id:'event-5',homeTeam:'Huntsville City',awayTeam:'Inter Miami II' }
  ];

  const ordered = catalogMatchedBet365Candidates(events,catalog);
  assert.equal(ordered.length,5);
  assert.deepEqual(ordered.slice(0,3).map(event=>event.fixtureId),[3,4,5]);
  assert.deepEqual(new Set(ordered.map(event=>event.fixtureId)),new Set([1,2,3,4,5]));
});
