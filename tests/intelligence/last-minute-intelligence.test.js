const assert = require('node:assert/strict');
const test = require('node:test');
const { evaluateLastMinuteIntelligence } = require('../../src/intelligence/last-minute-intelligence');
const { buildCommitteeDecision } = require('../../src/intelligence/match-dossier');

function validEvent(overrides = {}) {
  const now = Date.now();
  return {
    eventId:'last-minute-event',
    competition:'Test League',
    homeTeam:'Home',
    awayTeam:'Away',
    kickoff:new Date(now + 2 * 60 * 60 * 1000).toISOString(),
    status:'PRE_MATCH',
    market:'match_winner',
    selection:'home',
    historicalContext:{sampleSize:20},
    sportingAnalysis:{homeForm:{matches:5},awayForm:{matches:5}},
    marketAnalysis:{market:'match_winner',selection:'home',bet365Reference:{decimalOdd:2.1}},
    sportingThesis:'La selección home se apoya en la forma reciente del equipo local y en una ventaja táctica verificable para este partido.',
    risks:['Una baja inesperada en la alineación podría reducir la ventaja prevista.'],
    ...overrides
  };
}

function officialSignal(overrides = {}) {
  const observedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  return {
    id:'signal-1',
    type:'INJURY',
    summary:'El delantero titular ha sido descartado oficialmente.',
    observedAt,
    material:true,
    requiresReevaluation:true,
    source:{name:'Official Club',official:true,verified:true},
    ...overrides
  };
}

test('quarantines an unverified rumour without vetoing an otherwise valid candidate', () => {
  const event = validEvent({
    newsIntelligence:{
      signals:[{
        id:'rumour-1',
        type:'INJURY',
        summary:'Rumor sin confirmar sobre una posible baja.',
        observedAt:new Date(Date.now() - 10 * 60 * 1000).toISOString(),
        confidence:0.4,
        source:{name:'Anonymous account',verified:false}
      }]
    }
  });
  const decision = buildCommitteeDecision(event);
  assert.equal(decision.approved,true);
  assert.equal(decision.vetoes.includes('news'),false);
  assert.equal(decision.lastMinuteIntelligence.verified.length,0);
  assert.equal(decision.lastMinuteIntelligence.quarantined.length,1);
  assert.ok(decision.lastMinuteIntelligence.quarantined[0].quarantineReasons.includes('SIGNAL_UNVERIFIED'));
});

test('requires candidate reassessment after a fresh verified material injury signal', () => {
  const event = validEvent({newsIntelligence:{signals:[officialSignal()]}});
  const decision = buildCommitteeDecision(event);
  assert.equal(decision.approved,false);
  assert.ok(decision.vetoes.includes('news'));
  assert.ok(decision.lastMinuteIntelligence.blockers.includes('LAST_MINUTE_REEVALUATION_REQUIRED'));
  assert.equal(decision.lastMinuteIntelligence.unresolvedMaterial.length,1);
});

test('clears the reevaluation blocker after the candidate was reassessed later', () => {
  const signal = officialSignal();
  const reassessedAt = new Date(Date.parse(signal.observedAt) + 60 * 1000).toISOString();
  const event = validEvent({newsIntelligence:{signals:[signal],reassessedAt}});
  const decision = buildCommitteeDecision(event);
  assert.equal(decision.approved,true);
  assert.equal(decision.vetoes.includes('news'),false);
  assert.equal(decision.lastMinuteIntelligence.unresolvedMaterial.length,0);
});

test('a fresh verified invalidation vetoes even after a prior reassessment', () => {
  const signal = officialSignal({invalidatesCandidate:true,requiresReevaluation:false});
  const event = validEvent({
    newsIntelligence:{
      signals:[signal],
      reassessedAt:new Date(Date.parse(signal.observedAt) + 60 * 1000).toISOString()
    }
  });
  const decision = buildCommitteeDecision(event);
  assert.equal(decision.approved,false);
  assert.ok(decision.vetoes.includes('news'));
  assert.ok(decision.lastMinuteIntelligence.blockers.includes('VERIFIED_LAST_MINUTE_INVALIDATION'));
});

test('a disputed official signal remains unresolved and vetoes the news department', () => {
  const intelligence = evaluateLastMinuteIntelligence({
    newsIntelligence:{signals:[officialSignal({verificationStatus:'DISPUTED'})]}
  });
  assert.equal(intelligence.ready,false);
  assert.ok(intelligence.blockers.includes('LAST_MINUTE_SIGNAL_DISPUTED'));
  assert.equal(intelligence.quarantined.length,1);
  assert.ok(intelligence.quarantined[0].quarantineReasons.includes('SIGNAL_DISPUTED'));
});

test('stale signals are quarantined and cannot masquerade as current intelligence', () => {
  const now = Date.parse('2026-07-20T19:00:00.000Z');
  const intelligence = evaluateLastMinuteIntelligence({
    newsIntelligence:{signals:[officialSignal({observedAt:'2026-07-10T19:00:00.000Z',type:'INJURY'})]}
  },now);
  assert.equal(intelligence.verified.length,0);
  assert.equal(intelligence.quarantined.length,1);
  assert.ok(intelligence.quarantined[0].quarantineReasons.includes('SIGNAL_STALE'));
});