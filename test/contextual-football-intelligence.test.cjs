const test=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../src/intelligence/contextual-football-intelligence.js');

const now=Date.parse('2026-07-15T20:00:00Z');
const source=(tier,publishedAt='2026-07-15T18:00:00Z',publisher=tier)=>({ tier,publishedAt,publisher,url:`https://example.test/${publisher}` });

test('confirmed injury from a reliable source becomes evidence but never approves a pick',()=>{
  const result=engine.evaluateContextualIntelligence({ signals:[{
    type:'confirmed_injury',team:'Alpha',player:'Striker',summary:'Officially ruled out',sources:[source('official')]
  }]},now);
  assert.equal(result.contextCertified,true);
  assert.equal(result.decisionEvidence.length,1);
  assert.equal(result.decisionEvidence[0].canApprovePick,false);
  assert.equal(result.guarantees.contextCanOverrideBet365,false);
});

test('player conflict requires two independent reliable sources and remains context only',()=>{
  const rejected=engine.evaluateContextualIntelligence({ signals:[{
    type:'player_conflict',team:'Alpha',player:'A',opponent:'B',summary:'Reported confrontation',sources:[source('local_beat_reporter')]
  }]},now);
  assert.equal(rejected.contextCertified,false);
  assert.ok(rejected.blockers.includes('UNVERIFIED_RUMOUR_PRESENT'));

  const accepted=engine.evaluateContextualIntelligence({ signals:[{
    type:'player_conflict',team:'Alpha',player:'A',opponent:'B',summary:'Reported confrontation',sources:[source('established_sports_media',undefined,'one'),source('local_beat_reporter',undefined,'two')]
  }]},now);
  assert.equal(accepted.contextOnly.length,1);
  assert.equal(accepted.contextOnly[0].decisionImpact,'context_only');
});

test('social-only transfer rumour is rejected fail closed',()=>{
  const result=engine.evaluateContextualIntelligence({ signals:[{
    type:'transfer_rumour',team:'Alpha',player:'A',summary:'Anonymous transfer claim',sources:[source('social_unverified')]
  }]},now);
  assert.equal(result.verifiedSignals.length,0);
  assert.ok(result.blockers.includes('NO_RELIABLE_CONTEXT_EVIDENCE'));
  assert.ok(result.blockers.includes('UNVERIFIED_RUMOUR_PRESENT'));
});

test('documented rivalry is scored but remains context only',()=>{
  const result=engine.evaluateContextualIntelligence({ signals:[{
    type:'rivalry',team:'Argentina',opponent:'England',summary:'Documented competitive history',meetings:14,decisiveMatches:4,historyYears:60,sources:[source('governing_body','2000-01-01T00:00:00Z')]
  }]},now);
  assert.equal(result.contextOnly.length,1);
  assert.ok(result.contextOnly[0].rivalryScore>50);
  assert.equal(result.guarantees.rivalryCanApprovePick,false);
});
