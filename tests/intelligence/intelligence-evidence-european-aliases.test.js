const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_KICKOFF_SKEW_MS,
  repairMojibake,
  canonicalTeam,
  compatibleTeam,
  matchingFixture,
  teamSearchTerms,
  resolveFixture
} = require('../../src/intelligence/intelligence-evidence-join');

const kickoff = '2026-07-14T18:00:00.000Z';
const env = {
  BETPRO_API_FOOTBALL_KEY: 'secret',
  BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds'
};

function response(rows) {
  return { ok: true, status: 200, json: async () => ({ response: rows }) };
}

function fixture(id, homeId, home, awayId, away, date = kickoff) {
  return {
    fixture: { id, date, status: { short: 'NS' } },
    league: { id: 1, name: 'European Qualification', season: 2026 },
    teams: { home: { id: homeId, name: home }, away: { id: awayId, name: away } }
  };
}

test('repairs the observed Kauno Zalgiris mojibake before canonicalization', () => {
  assert.equal(repairMojibake('FK Kauno Å½algiris'), 'FK Kauno Žalgiris');
  assert.equal(canonicalTeam('FK Kauno Å½algiris'), 'kauno zalgiris');
  assert.equal(compatibleTeam('Kauno Žalgiris', 'FK Kauno Å½algiris'), true);
});

test('provides bounded verified search variants for the observed European clubs', () => {
  assert.ok(teamSearchTerms('FC Ararat-Armenia').includes('Ararat Armenia'));
  assert.ok(teamSearchTerms('PFC Levski Sofia').includes('Levski'));
  assert.ok(teamSearchTerms('FC Drita').includes('Drita Gjilan'));
  assert.ok(teamSearchTerms('FK Kauno Å½algiris').includes('Kauno Žalgiris'));
  assert.ok(teamSearchTerms('FK Kauno Å½algiris').length <= 6);
});

test('keeps exact orientation and ten-minute kickoff tolerance after alias expansion', () => {
  const rows = [fixture(700, 10, 'Drita Gjilan', 20, 'Kauno Žalgiris')];
  assert.equal(matchingFixture(rows, {
    homeTeam: 'FC Drita',
    awayTeam: 'FK Kauno Å½algiris',
    kickoff
  }).fixture.id, 700);
  assert.equal(matchingFixture(rows, {
    homeTeam: 'FK Kauno Å½algiris',
    awayTeam: 'FC Drita',
    kickoff
  }), null);
  assert.equal(matchingFixture(rows, {
    homeTeam: 'FC Drita',
    awayTeam: 'FK Kauno Å½algiris',
    kickoff: new Date(Date.parse(kickoff) + MAX_KICKOFF_SKEW_MS + 1).toISOString()
  }), null);
});

test('resolves Drita vs Kauno Zalgiris through verified team searches without fuzzy fixture acceptance', async () => {
  const exact = fixture(701, 10, 'Drita Gjilan', 20, 'Kauno Žalgiris');
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('date')) return response([]);
    if (parsed.pathname.endsWith('/teams')) {
      const search = canonicalTeam(parsed.searchParams.get('search'));
      if (search === 'drita') return response([{ team: { id: 10, name: 'Drita Gjilan' } }]);
      if (search === 'kauno zalgiris') return response([{ team: { id: 20, name: 'Kauno Žalgiris' } }]);
      return response([]);
    }
    if (parsed.pathname.endsWith('/fixtures') && parsed.searchParams.has('from')) return response([exact]);
    throw new Error(`unexpected_url:${parsed.pathname}${parsed.search}`);
  };

  const result = await resolveFixture({
    homeTeam: 'FC Drita',
    awayTeam: 'FK Kauno Å½algiris',
    kickoff
  }, env, fetchImpl);

  assert.equal(result.fixture.fixture.id, 701);
  assert.equal(result.resolution.method, 'team_window');
});
