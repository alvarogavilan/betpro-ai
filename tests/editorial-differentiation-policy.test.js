const test = require('node:test');
const assert = require('node:assert/strict');
const {
  differentiationScore,
  reorderReviewPicks,
  isSafeCandidate
} = require('../src/opportunities/editorial-differentiation-policy');

function pick(id, competition, market, score, ev, blocked = false) {
  return {
    id,
    competition,
    market: { name: market },
    intelligence: { betProScore: score, expectedValuePct: ev },
    blocked
  };
}

test('prefers a safe minor-league alternative market when quality is close', () => {
  const mainstream = pick('main', 'FIFA World Cup', 'match_winner', 90, 3.2);
  const differentiated = pick('diff', 'Romania Liga II', 'both_teams_to_score', 88, 2.4);
  const ordered = reorderReviewPicks([mainstream, differentiated]);
  assert.equal(ordered[0].id, 'diff');
  assert.equal(differentiationScore(differentiated), 7);
  assert.equal(differentiationScore(mainstream), -2);
});

test('never promotes a differentiated pick outside the safety quality window', () => {
  const strong = pick('strong', 'FIFA World Cup', 'match_winner', 92, 4.5);
  const weak = pick('weak', 'Romania Liga II', 'total_goals_over_2_5', 84, 2.1);
  const ordered = reorderReviewPicks([strong, weak]);
  assert.equal(ordered[0].id, 'strong');
});

test('never promotes a blocked differentiated opportunity', () => {
  const strong = pick('strong', 'Premier League', 'match_winner', 88, 2.5);
  const blocked = pick('blocked', 'Estonia Esiliiga', 'both_teams_to_score', 86, 2.3, true);
  const ordered = reorderReviewPicks([strong, blocked]);
  assert.equal(ordered[0].id, 'strong');
  assert.equal(isSafeCandidate(blocked), false);
});

test('keeps ranking unchanged when no differentiated candidate exists', () => {
  const first = pick('a', 'Premier League', 'match_winner', 90, 3);
  const second = pick('b', 'La Liga', 'match_winner', 89, 2.7);
  const ordered = reorderReviewPicks([first, second]);
  assert.equal(ordered[0].id, 'a');
});