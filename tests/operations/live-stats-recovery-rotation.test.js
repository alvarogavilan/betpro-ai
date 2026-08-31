import assert from 'node:assert/strict';
import test from 'node:test';
import {
  prioritizedRecoveryTargets,
  recentNoSignalRecoveryFixtureIds
} from '../../src/operations/live-radar-verified-scan.js';

function event(fixtureId,{minute=60,recommendedMarkets=[],signalCount=0,momentumScore=0}={}){
  return {
    fixtureId,
    minute,
    statisticsError:'LIVE_STATS_DEFERRED',
    radar:{blockers:['LIVE_STATS_MISSING'],recommendedMarkets,signalCount,momentumScore,marketCoverage:{completeForPick:false}}
  };
}

const payloads={1:{bookmakers:{Bet365:[]}},2:{bookmakers:{Bet365:[]}},3:{bookmakers:{Bet365:[]}},4:{bookmakers:{Bet365:[]}}};

test('two no-signal fixtures sampled last cycle rotate behind untouched Bet365-matched fixtures without increasing the two-request cap',()=>{
  const previous={result:{
    matchedStatisticsRecovery:{targetedFixtureIds:[1,2]},
    events:[event(1),event(2),event(3),event(4)]
  }};
  const recent=recentNoSignalRecoveryFixtureIds(previous);
  assert.deepEqual([...recent].sort(),['1','2']);
  const selected=prioritizedRecoveryTargets([event(1),event(2),event(3),event(4)],payloads,2,recent);
  assert.deepEqual(selected.map(item=>item.fixtureId),[3,4]);
  assert.equal(selected.length,2);
});

test('a currently promising fixture is never rotated out merely because it was sampled last cycle',()=>{
  const previous={result:{
    matchedStatisticsRecovery:{targetedFixtureIds:[1,2]},
    events:[event(1),event(2)]
  }};
  const recent=recentNoSignalRecoveryFixtureIds(previous);
  const promising=event(1,{recommendedMarkets:[{market:'total_goals_live'}],signalCount:3,momentumScore:68});
  const selected=prioritizedRecoveryTargets([promising,event(2),event(3),event(4)],payloads,2,recent);
  assert.equal(selected[0].fixtureId,1);
  assert.equal(selected.length,2);
});
