const test = require('node:test');
const assert = require('node:assert/strict');

let sequence = 0;
async function loadModule(){
  sequence += 1;
  return import(`../src/operations/live-radar-verified-scan.js?origin-blocker=${sequence}`);
}

test('scanner source reports LIVE_STATS_MISSING when Bet365 quotes exist but API-Football statistics are empty', async()=>{
  const { resolveCoverageBlocker, providerQuoteCount } = await loadModule();
  const automatic = { bet365QuoteCount:54, bookmakerQuoteCount:54 };
  const recovery = { failed:[{ fixtureId:777, stage:'statistics', attempt:1, error:'LIVE_STATS_EMPTY' }] };
  const coverage = { picksReady:0, signalsGenerated:0, quotedMarkets:0, bet365VerifiedMarkets:0 };

  assert.equal(providerQuoteCount(automatic),54);
  assert.equal(resolveCoverageBlocker(coverage,recovery,automatic),'LIVE_STATS_MISSING');
});

test('scanner source preserves quote and signal blockers when statistics are not the demonstrated failure', async()=>{
  const { resolveCoverageBlocker } = await loadModule();
  const blocked = { picksReady:0, signalsGenerated:0, quotedMarkets:0, bet365VerifiedMarkets:0 };

  assert.equal(resolveCoverageBlocker(blocked,{ failed:[] },{}),'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(resolveCoverageBlocker(blocked,{ failed:[] },{ bet365QuoteCount:54 }),'LIVE_MARKET_SIGNAL_REQUIRED');
  assert.equal(resolveCoverageBlocker({ ...blocked,picksReady:1 },{ failed:[{ error:'LIVE_STATS_EMPTY' }] },{ bet365QuoteCount:54 }),null);
});
