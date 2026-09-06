'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const m=require('../src/research/the-odds-api-credit-burn-planner');

test('parses provider quota headers',()=>{
  assert.deepEqual(m.usageState({'x-requests-remaining':'18641','x-requests-used':'1359','x-requests-last':'3'}),{remaining:18641,used:1359,last:3});
});

test('targets roughly six thousand credits daily with three days left',()=>{
  assert.equal(m.targetDailyCredits({remainingCredits:18641,daysUntilReset:3}),6000);
});

test('preserves reserve and only spends on meaningful research',()=>{
  assert.equal(m.shouldSpend({remainingCredits:1000,dailySpent:100,dailyTarget:6000,cost:20,priority:90}),true);
  assert.equal(m.shouldSpend({remainingCredits:260,dailySpent:100,dailyTarget:6000,cost:20,priority:90}),false);
  assert.equal(m.shouldSpend({remainingCredits:1000,dailySpent:100,dailyTarget:6000,cost:20,priority:20}),false);
});

test('prioritizes live model gaps above archive filling',()=>{
  assert.ok(m.classifyResearchPriority({live:true,modelCoverageGap:true})>m.classifyResearchPriority({hasHistoricalGap:true}));
});

test('deduplicates market keys before batching',()=>{
  assert.deepEqual(m.planMarketBatches(['h2h','totals','h2h','player_points'],2),[['h2h','totals'],['player_points']]);
});
