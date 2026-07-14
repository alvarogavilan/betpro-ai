const test = require('node:test');
const assert = require('node:assert/strict');
const discovery = require('../../src/ingestion/the-odds-api-active-football');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');

const kickoff = '2026-07-14T09:00:00.000Z';

test('canonical fixture matching accepts harmless formatting only', () => {
  const event = { home_team:'Polissya Zhytomyr FC', away_team:'Shimizu S Pulse', commence_time:kickoff };
  const target = { homeTeam:'FC Políssya-Zhytomyr', awayTeam:'Shimizu S-Pulse', startsAt:kickoff };
  assert.equal(discovery.sameFixture(event, target), true);
  assert.equal(discovery.sameFixture({ ...event, away_team:'Other Team' }, target), false);
  assert.equal(discovery.sameFixture({ ...event, commence_time:'2026-07-14T09:30:00.000Z' }, target), false);
});

test('overlapCount counts only exact guided fixtures', () => {
  const targets = [{ homeTeam:'A FC', awayTeam:'B', startsAt:kickoff }];
  const events = [
    { home_team:'A', away_team:'B', commence_time:kickoff },
    { home_team:'A', away_team:'C', commence_time:kickoff }
  ];
  assert.equal(discovery.overlapCount(events, targets), 1);
});

test('Bet365 event catalog keeps only fixtures inside 24 hours', async () => {
  const now = Date.parse('2026-07-14T06:00:00.000Z');
  const response = { ok:true, json:async()=>[
    { id:'1', date:'2026-07-14T09:00:00.000Z', home:'A', away:'B', league:{name:'L'} },
    { id:'2', date:'2026-07-15T08:00:01.000Z', home:'C', away:'D', league:{name:'L'} }
  ] };
  const rows = await adapter.fetchBet365PrematchEvents({ BETPRO_ODDS_API_IO_KEY:'secret' }, async()=>response, now);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { id:'1', sport:'football', competition:'L', startsAt:'2026-07-14T09:00:00.000Z', homeTeam:'A', awayTeam:'B', status:'scheduled' });
});
