// 2026-07-30 incident: a match_winner/draw candidate rendered as "Empate 0" in the
// private Telegram review because line=0 (meaningless for a lineless 1X2 market)
// was concatenated onto the selection label whenever it was merely non-null.
const test=require('node:test');
const assert=require('node:assert/strict');
const { buildPendingReviewMessage } = require('../../src/operations/private-telegram-pick-admin.js');

function pub(overrides={}){
  return {
    homeTeam:'Gremio',awayTeam:'Club Bolivar',competition:'Copa Libertadores',status:'PRE_MATCH',kickoff:'2026-07-31T00:00:00.000Z',
    market:'match_winner',selection:'draw',line:0,odds:5.26,bookmaker:'Bet365',bet365Verified:true,committeeApproved:true,
    modelProbability:0.32,impliedProbability:0.19,edge:0.06,expectedValue:0.11,fairOdds:3.1,confidence:66,dataQuality:78,
    sportsThesis:'El empate concentra probabilidad relevante en un cruce parejo entre ambos equipos con forma reciente equilibrada.',
    risks:['La variancia de un empate depende de factores de bajo control.'],
    evidence:{historical:{sampleSize:18},sporting:{recentForm:'equilibrada'},market:{bookmakers:3}},
    committee:{approved:true,vetoes:[]},
    ...overrides,
  };
}

// 2026-08-31 (commit 5fb4c834, "replace legacy empty review dossier with decision-first
// format"): the APUESTA section now reads "<Market> — <Selection>" instead of a standalone
// "Selección:" line, but the underlying no-meaningless-line behavior this test protects is
// unchanged -- confirmed current by the still-passing tests/operations/telegram-pick-review-webhook-buttons.test.js.
test('a match_winner (1X2) selection never renders its line, even when line is exactly 0',()=>{
  const message=buildPendingReviewMessage({recordId:'record-1x2'},pub());
  assert.match(message,/— Empate<\/b>/);
  assert.doesNotMatch(message,/Empate 0/);
});

test('a genuinely line-bearing market (totals) still renders its line',()=>{
  const message=buildPendingReviewMessage({recordId:'record-totals'},pub({market:'totals',family:'total_goals',selection:'over',line:2.5}));
  assert.match(message,/Más de 2\.5/);
});
