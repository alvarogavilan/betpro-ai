import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMatchDomain } from '../../src/domain/match/match-engine.js';
import { extractRealOddsDomain, oddsMovement, isMarketClosed } from '../../src/domain/odds/odds-engine.js';
import { valueAnalyzeDomain } from '../../src/domain/value/value-engine.js';
import { buildAlertDraft, selectAlertChannel } from '../../src/domain/alert/alert-engine.js';
import { buildFeedFromOpportunities, todayPicksFromFeed } from '../../src/domain/feed/feed-engine.js';

const fixedNow = () => new Date('2026-07-12T00:00:00.000Z');

function legacyAnalyzeMatch(input={}){ return analyzeMatchDomain(input, { now: fixedNow }); }
function legacyValueAnalyze(input={}){ return valueAnalyzeDomain(input, { now: fixedNow, version:'test' }); }

test('Match Domain: mantiene cálculo legacy para caso real demo', () => {
  const input = { match:'Betis vs Sevilla', openingOdd:2.4, currentOdd:2.1, liquidity:80, bookmakerCount:9, formHome:78, formAway:62, xgHome:1.9, xgAway:1.1, injuriesHome:0, injuriesAway:2 };
  assert.deepEqual(analyzeMatchDomain(input, { now: fixedNow }), legacyAnalyzeMatch(input));
});

test('Match Domain: datos incompletos usan defaults legacy y no Request/env', () => {
  const out = analyzeMatchDomain({}, { now: fixedNow });
  assert.equal(out.match, 'Real Madrid vs Barcelona');
  assert.equal(out.metrics.bookmakerCount, 8);
  assert.ok(out.generatedAt.endsWith('Z'));
});

test('Odds Domain: extrae cuotas reales y descarta suspendidas', () => {
  const raw = { response:[{ status:{ stopped:false, blocked:false }, odds:[{ name:'Match Goals', values:[{ value:'Over', odd:'1.72', handicap:'2.5', main:true }, { value:'Under', odd:'1.95', handicap:'2.5', suspended:true }] }] }] };
  assert.deepEqual(extractRealOddsDomain(raw, 'proveedor de cuotas en vivo'), { stopped:false, blocked:false, bookie:'proveedor de cuotas en vivo', bookieConfirmed:true, bets:[{ market:'Match Goals', values:[{ tag:'Over', odd:'1.72', line:'2.5', main:true }] }] });
});

test('Odds Domain: cuotas inválidas, mercado cerrado y proveedor sin datos', () => {
  assert.equal(extractRealOddsDomain({ response:[] }, null), null);
  const closed = extractRealOddsDomain({ response:[{ status:{ stopped:true, blocked:true }, odds:[{ name:'BTTS', values:[{ value:'Yes', odd:'1.8' }] }] }] }, null);
  assert.equal(isMarketClosed(closed), true);
  assert.deepEqual(oddsMovement(2.10, 1.92), { openingOdd:2.10, currentOdd:1.92, oddMovePct:-8.57, impliedOpenPct:47.62, impliedNowPct:52.08, marketPressure:'positive' });
});

test('Value Domain: caracterización legacy profunda', () => {
  const input = { match:'Arsenal vs Chelsea', currentOdd:1.79, openingOdd:1.86, dataQuality:83, liquidity:81, bookmakerCount:10, formHome:74, formAway:68, xgHome:1.67, xgAway:1.33, injuriesHome:1, injuriesAway:1 };
  assert.deepEqual(valueAnalyzeDomain(input, { now: fixedNow, version:'test' }), legacyValueAnalyze(input));
});

test('Value Domain: cuota inválida no activa apuestas reales', () => {
  const out = valueAnalyzeDomain({ currentOdd:null, liquidity:0, dataQuality:0 }, { now: fixedNow, version:'test' });
  assert.equal(out.safety.realBettingDisabled, true);
  assert.equal(out.safety.humanApprovalRequired, true);
});

test('Alert Domain: borrador seguro sin Telegram real y umbrales', () => {
  assert.deepEqual(buildAlertDraft({ title:'Pick', body:'Texto', now:fixedNow() }), { title:'Pick', body:'Texto', destination:'internal', enabled:false, autopublish:false, humanApprovalRequired:true, telegramRealSend:false, createdAt:'2026-07-12T00:00:00.000Z' });
  assert.deepEqual(selectAlertChannel({ status:'HIGH VALUE', quietHours:true }), { send:false, reason:'quiet_hours' });
  assert.deepEqual(selectAlertChannel({ confidence:82 }), { send:true, channel:'premium_review', priority:'high' });
});

test('Feed Domain: dedup/no dedup legacy conserva duplicados y orden por score', () => {
  const opportunities = [ { id:'a', status:'WATCH', betProScore:70, rawDecision:{ scores:{} } }, { id:'a', status:'HIGH VALUE', betProScore:94, rawDecision:{ scores:{} } } ];
  const feed = buildFeedFromOpportunities({ opportunities, version:'test', date:'2026-07-12' });
  assert.equal(feed.opportunities.length, 2);
  assert.equal(feed.topPick.status, 'HIGH VALUE');
  const picks = todayPicksFromFeed(feed, 'test');
  assert.equal(picks.count, 2);
  assert.equal(picks.candidates, 1);
});
