const test=require('node:test');
const assert=require('node:assert/strict');
const replay=require('../../src/intelligence/as-of-time-travel-replay.js');

const CLOCK='2026-09-01T12:00:00.000Z';
const target={eventId:'evt-1',market:'more_corners',selection:'Sevilla',line:null};

test('rejects every datum first available after the replay clock',()=>{
  const rows=[
    {kind:'form',value:'known',availableAt:'2026-09-01T11:59:00.000Z'},
    {kind:'lineup',value:'future',availableAt:'2026-09-01T12:01:00.000Z'},
    {kind:'result',value:'1-1',observedAt:'2026-09-02T22:00:00.000Z'},
    {kind:'untimestamped',value:'must not leak'}
  ];
  const gated=replay.filterEvidenceAsOf(rows,CLOCK);
  assert.equal(gated.accepted.length,1);
  assert.equal(gated.accepted[0].value,'known');
  assert.deepEqual(gated.rejected.map(item=>item.reason),[
    'FUTURE_EVIDENCE_REJECTED','FUTURE_EVIDENCE_REJECTED','EVIDENCE_TIMESTAMP_REQUIRED'
  ]);
});

test('a later exact Bet365 quote can never replace a missing historical quote',()=>{
  const quotes=[
    {...target,bookmaker:'Bet365',price:1.90,observedAt:'2026-09-01T12:00:01.000Z'}
  ];
  const selected=replay.selectHistoricalBet365Quote(quotes,target,CLOCK);
  assert.equal(selected.ok,false);
  assert.equal(selected.state,'UNPRICEABLE');
  assert.equal(selected.reason,'NO_PRE_CUTOFF_EXACT_BET365_QUOTE');
  assert.equal(selected.laterExactQuotes,1);
});

test('selects only exact market selection line identity at or before cutoff',()=>{
  const quotes=[
    {...target,bookmaker:'Bet365',price:1.80,observedAt:'2026-09-01T11:40:00.000Z'},
    {...target,bookmaker:'Bet365',price:1.95,observedAt:'2026-09-01T11:58:00.000Z'},
    {...target,line:1.5,bookmaker:'Bet365',price:2.50,observedAt:'2026-09-01T11:59:00.000Z'},
    {...target,bookmaker:'Other',price:3.00,observedAt:'2026-09-01T11:59:30.000Z'}
  ];
  const selected=replay.selectHistoricalBet365Quote(quotes,target,CLOCK);
  assert.equal(selected.ok,true);
  assert.equal(selected.quote.price,1.95);
  assert.equal(selected.quote.availableAt,'2026-09-01T11:58:00.000Z');
});

test('same replay context and decision are deterministic',()=>{
  const input={
    replayClock:CLOCK,
    event:{eventId:'evt-1',homeTeam:'Espanyol',awayTeam:'Sevilla',kickoff:'2026-09-01T19:00:00.000Z'},
    target,
    evidence:[{kind:'team-form',availableAt:'2026-09-01T09:00:00.000Z',value:{awayCornersAvg:5.2}}],
    quotes:[{...target,bookmaker:'Bet365',odd:1.92,capturedAt:'2026-09-01T11:55:00.000Z'}],
    modelVersion:'model-test-v1',configVersion:'config-test-v1'
  };
  const firstContext=replay.buildReplayContext(input);
  const secondContext=replay.buildReplayContext(input);
  assert.equal(firstContext.contextFingerprint,secondContext.contextFingerprint);
  const decision={action:'PICK',probability:0.59,fairOdd:1/0.59,expectedValue:0.1328,edge:0.0692,confidence:74,blockers:[]};
  const first=replay.freezeReplayDecision(firstContext,decision);
  const second=replay.freezeReplayDecision(secondContext,decision);
  assert.equal(first.decisionFingerprint,second.decisionFingerprint);
  assert.deepEqual(first,second);
});

test('PICK is forcibly downgraded when exact historical Bet365 price is unavailable',()=>{
  const context=replay.buildReplayContext({replayClock:CLOCK,event:{eventId:'evt-1'},target,evidence:[],quotes:[]});
  const frozen=replay.freezeReplayDecision(context,{action:'PICK',probability:0.65,fairOdd:1.54,expectedValue:0.2,edge:0.1});
  assert.equal(frozen.action,'NO_PICK');
  assert.ok(frozen.blockers.includes('HISTORICAL_EXACT_BET365_QUOTE_REQUIRED'));
});

test('settlement can only be attached after a frozen decision exists',()=>{
  assert.throws(()=>replay.settleFrozenReplay({}, {outcome:'WON'}),/frozen_replay_decision_required/);
  const context=replay.buildReplayContext({
    replayClock:CLOCK,event:{eventId:'evt-1'},target,evidence:[],
    quotes:[{...target,bookmaker:'Bet365',price:1.90,availableAt:'2026-09-01T11:59:00.000Z'}]
  });
  const frozen=replay.freezeReplayDecision(context,{action:'NO_PICK',blockers:['MODEL_EDGE_TOO_LOW']});
  const settled=replay.settleFrozenReplay(frozen,{outcome:'WON',settledAt:'2026-09-01T21:00:00.000Z',resultRef:'official:evt-1'});
  assert.equal(settled.settlement.outcome,'WON');
  assert.equal(settled.decisionFingerprint,frozen.decisionFingerprint);
});
