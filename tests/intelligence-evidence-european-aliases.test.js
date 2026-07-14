const test = require('node:test');
const assert = require('node:assert/strict');
const {
  repairMojibake,
  canonicalTeam,
  compatibleTeam,
  teamSearchTerms,
  matchingFixture,
  recentRowsForTeam
} = require('../src/intelligence/intelligence-evidence-join');

test('repairs mojibake and canonicalizes Kauno Zalgiris', () => {
  assert.equal(repairMojibake('FK Kauno Å½algiris'), 'FK Kauno Žalgiris');
  assert.equal(canonicalTeam('FK Kauno Å½algiris'), 'kauno zalgiris');
  assert.equal(compatibleTeam('FK Kauno Å½algiris', 'Kauno Žalgiris'), true);
});

test('provides verified European club search terms', () => {
  assert.ok(teamSearchTerms('FC Ararat-Armenia').some(term => canonicalTeam(term) === 'ararat armenia'));
  assert.ok(teamSearchTerms('PFC Levski Sofia').includes('Levski'));
  assert.ok(teamSearchTerms('FC Drita').includes('Drita Gjilan'));
  assert.ok(teamSearchTerms('FK Kauno Å½algiris').some(term => canonicalTeam(term) === 'kauno zalgiris'));
});

test('keeps orientation and ten-minute kickoff boundary', () => {
  const rows = [{ fixture:{ id:123, date:'2026-07-14T18:00:00.000Z' }, teams:{ home:{ id:1, name:'Drita' }, away:{ id:2, name:'Kauno Zalgiris' } } }];
  assert.equal(matchingFixture(rows, { homeTeam:'FC Drita', awayTeam:'FK Kauno Å½algiris', kickoff:'2026-07-14T18:09:59.000Z' })?.fixture?.id, 123);
  assert.equal(matchingFixture(rows, { homeTeam:'FK Kauno Å½algiris', awayTeam:'FC Drita', kickoff:'2026-07-14T18:00:00.000Z' }), null);
  assert.equal(matchingFixture(rows, { homeTeam:'FC Drita', awayTeam:'FK Kauno Å½algiris', kickoff:'2026-07-14T18:10:01.000Z' }), null);
});

test('uses previous season only when current recent-form queries are empty', async () => {
  const requested = [];
  const completedFixture = {
    fixture: { id: 9001, date: '2025-05-10T18:00:00.000Z', status: { short: 'FT' } },
    teams: { home: { id: 77 }, away: { id: 88 } },
    goals: { home: 2, away: 1 }
  };
  const fetchImpl = async url => {
    const parsed = new URL(url);
    requested.push(Object.fromEntries(parsed.searchParams));
    const season = parsed.searchParams.get('season');
    return { ok: true, status: 200, json: async () => ({ response: season === '2025' ? [completedFixture] : [] }) };
  };
  const fixture = { fixture: { date: '2026-07-14T18:00:00.000Z' }, league: { season: 2026 } };
  const result = await recentRowsForTeam(77, fixture, { BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io', BETPRO_API_FOOTBALL_KEY: 'test' }, fetchImpl);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].fixture.id, 9001);
  assert.ok(requested.some(params => params.season === '2026'));
  assert.ok(requested.some(params => params.season === '2025'));
});
