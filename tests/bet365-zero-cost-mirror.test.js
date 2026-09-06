'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../src/operations/bet365-zero-cost-mirror.js');

const NOW=Date.parse('2026-09-06T22:00:00.000Z');

test('hot live events outrank ordinary live and cold prematch',()=>{
  const events=[
    {id:'cold',sport:'tennis',status:'scheduled',startsAt:'2026-09-07T20:00:00.000Z'},
    {id:'live',sport:'basketball',status:'live'},
    {id:'hot',sport:'football',status:'live'}
  ];
  const ranked=m.rankEvents(events,{},m.emptyState(NOW),{}, {hotCandidateIds:['hot']},NOW);
  assert.deepEqual(ranked.map(x=>x.id),['hot','live','cold']);
  assert.equal(ranked[0].decision.tier.tier,'live_hot');
});

test('fresh cache prevents spending a free request',()=>{
  const event={id:'e1',status:'live'};
  const cached={fetchedAt:new Date(NOW-20_000).toISOString()};
  const decision=m.shouldRefresh(event,cached,m.emptyState(NOW),{}, {},NOW);
  assert.equal(decision.refresh,false);
  assert.equal(decision.reason,'cache_fresh');
});

test('quota guard fails closed when daily free allowance is exhausted',()=>{
  const state={...m.emptyState(NOW),dailyUsed:500,hourlyUsed:10};
  const decision=m.shouldRefresh({id:'e1',status:'live'},null,state,{}, {},NOW);
  assert.equal(decision.refresh,false);
  assert.equal(decision.reason,'free_quota_guard');
});

test('state rolls hourly counters without losing the daily counter',()=>{
  const state={...m.emptyState(NOW),dailyUsed:37,hourlyUsed:99,hour:'2026-09-06T21'};
  const rolled=m.rollState(state,NOW);
  assert.equal(rolled.dailyUsed,37);
  assert.equal(rolled.hourlyUsed,0);
  assert.equal(rolled.hour,'2026-09-06T22');
});

test('fingerprint detects market changes and recordSnapshot preserves change state',()=>{
  let state=m.emptyState(NOW);
  const event={id:'x',sport:'football',status:'live'};
  const s1={fetchedAt:new Date(NOW).toISOString(),quotes:[{family:'total',selection:'over',line:2.5,decimalOdd:1.90}]};
  state=m.recordSnapshot(state,event,s1,NOW);
  assert.equal(state.events.x.changed,true);
  state=m.recordSnapshot(state,event,s1,NOW+1000);
  assert.equal(state.events.x.changed,false);
  const s2={...s1,quotes:[{family:'total',selection:'over',line:2.5,decimalOdd:1.95}]};
  state=m.recordSnapshot(state,event,s2,NOW+2000);
  assert.equal(state.events.x.changed,true);
});

test('capacity report makes the hard free-quota limit explicit',()=>{
  const c=m.projectedCapacity({});
  assert.equal(c.dailyRequests,500);
  assert.ok(c.maxLiveEventsAt60sIf24h<1);
});
