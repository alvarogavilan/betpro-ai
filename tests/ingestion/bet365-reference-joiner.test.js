import test from 'node:test';
import assert from 'node:assert/strict';
import joiner from '../../src/ingestion/bet365-reference-joiner.js';

const { canonicalTeam, sameFixture, joinBet365Feed } = joiner;
const NOW = Date.parse('2026-07-14T06:30:00.000Z');

function opportunity(overrides = {}) {
  return {
    eventId:'consensus-event-1',
    homeTeam:'FC Polissya Zhytomyr',
    awayTeam:'Shimizu S-Pulse',
    kickoff:'2026-07-14T09:00:00.000Z',
    market:'match_winner',
    selection:'home',
    availableOdds:[{ bookmaker:'Book A',decimalOdd:1.7,quoteTimestamp:'2026-07-14T06:25:00.000Z' }],
    ...overrides
  };
}
function consensusOpportunity(selection,modelProbabilityPct){
  return opportunity({
    selection,
    modelProbabilityPct,
    confidence:82,
    dataQuality:86,
    risk:40,
    consensusTrace:{model:'market-consensus-v1',dispersionPct:2.4},
    metricsSource:{mode:'market_consensus_v1'}
  });
}
function feed(overrides = {}) {
  return {
    source:'odds-api-io-bet365',
    events:[{
      id:'72450782',
      homeTeam:'Polissya Zhytomyr FC',
      awayTeam:'Shimizu S Pulse',
      startsAt:'2026-07-14T09:00:00.000Z',
      odds:[{ market:'match_winner',selection:'home',decimalOdd:1.666,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z' }]
    }],
    ...overrides
  };
}

function protectedFeed(){
  const source=feed();
  source.events[0].odds=[
    {market:'match_winner',selection:'home',decimalOdd:4.1,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'match_winner',selection:'draw',decimalOdd:3.3,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'match_winner',selection:'away',decimalOdd:2.0,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'double_chance',selection:'home_or_draw',decimalOdd:1.75,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'double_chance',selection:'away_or_draw',decimalOdd:1.45,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'double_chance',selection:'home_or_away',decimalOdd:1.35,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'draw_no_bet',selection:'home',decimalOdd:2.6,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'},
    {market:'draw_no_bet',selection:'away',decimalOdd:1.8,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z'}
  ];
  return source;
}

test('normalizes harmless club-name formatting differences', () => {
  assert.equal(canonicalTeam('FC Políssya-Zhytomyr'), 'polissya zhytomyr');
  assert.equal(canonicalTeam('Shimizu S-Pulse'), canonicalTeam('Shimizu S Pulse'));
});

test('matches only the same teams and kickoff within tolerance', () => {
  assert.equal(sameFixture(opportunity(), feed().events[0]), true);
  assert.equal(sameFixture(opportunity({ awayTeam:'Other Team' }), feed().events[0]), false);
  assert.equal(sameFixture(opportunity({ kickoff:'2026-07-14T09:30:00.000Z' }), feed().events[0]), false);
});

test('joins a fresh exact Bet365 market selection and remaps provider event id safely', () => {
  const result = joinBet365Feed([opportunity()], feed(), NOW);
  assert.equal(result.joined, 1);
  assert.equal(result.unmatched, 0);
  assert.equal(result.opportunities[0].bet365Reference.eventId, 'consensus-event-1');
  assert.equal(result.opportunities[0].bet365Reference.bookmaker, 'Bet365');
  assert.equal(result.opportunities[0].availableOdds.some(item => item.bookmaker === 'Bet365'), true);
  assert.deepEqual(result.diagnostics.unmatchedDetails, []);
});

test('derives double chance and draw no bet only from a complete 1X2 consensus plus exact Bet365 quotes', () => {
  const result=joinBet365Feed([
    consensusOpportunity('home',25),
    consensusOpportunity('draw',30),
    consensusOpportunity('away',45)
  ],protectedFeed(),NOW);
  assert.equal(result.joined,3);
  assert.equal(result.diagnostics.protectedResultMarketsDerived,5);
  assert.deepEqual(new Set(result.diagnostics.protectedResultFamilies),new Set(['double_chance','draw_no_bet']));
  const dnbAway=result.opportunities.find(item=>item.market==='draw_no_bet'&&item.selection==='away');
  assert.ok(dnbAway);
  assert.equal(dnbAway.bet365Reference.bookmaker,'Bet365');
  assert.equal(dnbAway.modelProbabilityPct,64.29);
  assert.equal(dnbAway.winProbabilityPct,45);
  assert.equal(dnbAway.pushProbabilityPct,30);
  assert.equal(dnbAway.lossProbabilityPct,25);
  assert.equal(dnbAway.expectedValue,11);
  assert.equal(dnbAway.expectedEdge,8.73);
  assert.equal(dnbAway.consensusTrace.settlement,'DRAW_RETURNS_STAKE');
  assert.equal(dnbAway.metricsSource.mode,'market_consensus_v1');
});

test('does not invent protected markets from an incomplete or untraceable 1X2 probability set', () => {
  const incomplete=[consensusOpportunity('home',25),consensusOpportunity('draw',30)];
  assert.equal(joinBet365Feed(incomplete,protectedFeed(),NOW).diagnostics.protectedResultMarketsDerived,0);
  const untraceable=[consensusOpportunity('home',25),consensusOpportunity('draw',30),consensusOpportunity('away',45)];
  delete untraceable[2].consensusTrace;
  assert.equal(joinBet365Feed(untraceable,protectedFeed(),NOW).diagnostics.protectedResultMarketsDerived,0);
});

test('reports safe nearest-candidate diagnostics for unmatched selections', () => {
  const result = joinBet365Feed([opportunity({ selection:'away' })], feed(), NOW);
  assert.equal(result.joined, 0);
  assert.equal(result.unmatched, 1);
  assert.equal(result.diagnostics.teamMatches, 1);
  assert.equal(result.diagnostics.fixtureMatches, 1);
  assert.equal(result.diagnostics.marketSelectionMatches, 0);
  assert.equal(result.diagnostics.unmatchedDetails.length, 1);
  assert.equal(result.diagnostics.unmatchedDetails[0].target.selection, 'away');
  assert.equal(result.diagnostics.unmatchedDetails[0].nearestCandidates[0].fixtureCompatible, true);
  assert.equal(result.diagnostics.unmatchedDetails[0].nearestCandidates[0].selectionCompatible, false);
  assert.equal('decimalOdd' in result.diagnostics.unmatchedDetails[0].nearestCandidates[0], false);
});

test('does not join a stale reference and records contract rejection safely', () => {
  const stale = feed();
  stale.events[0].odds[0].timestamp = '2026-07-14T06:00:00.000Z';
  const result = joinBet365Feed([opportunity()], stale, NOW);
  assert.equal(result.joined, 0);
  assert.equal(result.unmatched, 1);
  assert.equal(result.diagnostics.marketSelectionMatches, 1);
  assert.equal(result.diagnostics.unmatchedDetails.length, 1);
  assert.equal(typeof result.diagnostics.unmatchedDetails[0].contractReason, 'string');
});
