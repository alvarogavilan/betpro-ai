const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick,pendingReviewFreshness}=require('../../src/orchestration/pick-review-handoff');

function livePick({odd=1.40,observedAt='2026-08-31T20:00:00.000Z'}={}){
  const thesis='La presión ofensiva y el precio exacto de Bet365 mantienen una ventaja cuantitativa defendible con riesgos live explícitos y revisión humana obligatoria.';
  const historical={sampleSize:80,homeMatches:80,awayMatches:80};
  const sporting={liveMomentum:{signalCount:5,momentumScore:0.8}};
  const market={market:'total_goals_live',selection:'over',bookmakers:1,bet365Reference:{decimalOdd:odd,quoteTimestamp:observedAt}};
  return{
    id:'LIVE-fixture-1-total-goals-over-1-5',
    eventId:'fixture-1',competition:'Liga test',
    fixture:{home:'Local',away:'Visitante',status:'LIVE',live:true,minute:61,scoreline:'1-0'},
    market:{name:'total_goals_live',selection:'over',line:1.5,period:'live'},
    odds:{price:odd,referenceBookmaker:'Bet365',referenceBookmakerOdd:odd,referenceBookmakerOddTimestamp:observedAt,referenceBookmakerVerified:true},
    intelligence:{modelProbability:0.80,probability:0.80,dataQualityPct:90,confidencePct:75},
    committee:{approved:true,vetoes:[],risks:['El ritmo puede cambiar inmediatamente.'],thesis},
    dossier:{eventId:'fixture-1',evidence:{historical,sporting,market},committee:{approved:true,vetoes:[],risks:['El ritmo puede cambiar inmediatamente.'],thesis}},
    source:{opportunity:{eventId:'fixture-1',market:'total_goals_live',selection:'over',line:1.5,quoteTimestamp:observedAt,historicalContext:historical,sportingAnalysis:sporting,marketAnalysis:market,sportingThesis:thesis,risks:['El ritmo puede cambiar inmediatamente.']}},
    explanation:{grounded:{summary:thesis,risks:['El ritmo puede cambiar inmediatamente.']}}
  };
}

test('PENDING_HUMAN_REVIEW handoff rejects a fresh LIVE Bet365 quote below 1.40',()=>{
  const result=proposalFromCanonicalPick(livePick({odd:1.39}),{now:'2026-08-31T20:00:30.000Z'});
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('MINIMUM_ODDS_1_40_REQUIRED'));
});

test('PENDING_HUMAN_REVIEW handoff accepts exactly 1.40 only while quote age is <=60s',()=>{
  const fresh=proposalFromCanonicalPick(livePick({odd:1.40}),{now:'2026-08-31T20:01:00.000Z'});
  assert.equal(fresh.ok,true);
  assert.equal(fresh.proposal.status,'PENDING_HUMAN_REVIEW');
  const stale=proposalFromCanonicalPick(livePick({odd:1.40}),{now:'2026-08-31T20:01:01.000Z'});
  assert.equal(stale.ok,false);
  assert.ok(stale.blockers.includes('LIVE_PENDING_REVIEW_EXPIRED'));
});

test('pending review recovery can never widen LIVE freshness above 60 seconds',()=>{
  const record={state:'SHADOW_PENDING_HUMAN_REVIEW',observedAt:'2026-08-31T20:00:00.000Z',publication:{live:true,status:'LIVE'}};
  const result=pendingReviewFreshness(record,{BETPRO_LIVE_REVIEW_MAX_AGE_SECONDS:'900'},{now:'2026-08-31T20:01:01.000Z'});
  assert.equal(result.ok,false);
  assert.equal(result.maxAgeSeconds,60);
  assert.ok(result.blockers.includes('LIVE_PENDING_REVIEW_EXPIRED'));
});

test('Shadow Ledger rejects LIVE pending records below 1.40 and stale CEO overrides',async()=>{
  const ledger=await import('../../src/operations/shadow-pick-ledger.js');
  const proposal=proposalFromCanonicalPick(livePick({odd:1.40}),{now:'2026-08-31T20:00:30.000Z'}).proposal;
  const low=JSON.parse(JSON.stringify(proposal));low.candidate.odds=1.39;
  const lowBuilt=ledger.buildShadowPickRecord({proposal:low,now:'2026-08-31T20:00:30.000Z'});
  assert.equal(lowBuilt.ok,false);
  assert.ok(lowBuilt.blockers.includes('MINIMUM_ODDS_1_40_REQUIRED'));
  const override=ledger.buildCeoManualOverrideShadowRecord({fixtureId:'fixture-1',market:'total_goals_live',selection:'over',destinations:['premium'],bet365:{price:1.40,timestamp:'2026-08-31T20:00:00.000Z'},approvedAt:'2026-08-31T20:01:01.000Z'});
  assert.equal(override.ok,false);
  assert.ok(override.blockers.includes('LIVE_PENDING_REVIEW_EXPIRED'));
});
