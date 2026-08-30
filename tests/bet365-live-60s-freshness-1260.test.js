const test=require('node:test');
const assert=require('node:assert/strict');
const normalizer=require('../src/intelligence/bet365-live-quote-normalizer.js');

const nowMs=Date.parse('2026-08-30T22:00:00.000Z');

function payloadAt(ageMs){
  return{
    bookmakers:{
      Bet365:[{
        name:'TOTAL GOALS',
        period:'LIVE',
        odds:[{
          selection:'OVER',
          line:3.5,
          decimalOdd:1.72,
          updatedAt:new Date(nowMs-ageMs).toISOString()
        }]
      }]
    }
  };
}

test('Bet365 LIVE quote at exactly 60 seconds remains eligible',()=>{
  assert.equal(normalizer.MAX_LIVE_QUOTE_AGE_MS,60_000);
  const quotes=normalizer.normalizeBet365LiveQuotes(payloadAt(60_000),nowMs);
  assert.equal(quotes.length,1);
  assert.equal(quotes[0].decimalOdd,1.72);
  const diagnostics=normalizer.bet365PayloadDiagnostics(payloadAt(60_000),nowMs);
  assert.equal(diagnostics.bet365RowsAgeWithin60s,1);
  assert.equal(diagnostics.bet365RowsAge60To900s,0);
  assert.equal(diagnostics.bet365RowsFresh,1);
});

test('Bet365 LIVE quote at 60.001 seconds is rejected and diagnostic-only',()=>{
  const quotes=normalizer.normalizeBet365LiveQuotes(payloadAt(60_001),nowMs);
  assert.equal(quotes.length,0);
  const diagnostics=normalizer.bet365PayloadDiagnostics(payloadAt(60_001),nowMs);
  assert.equal(diagnostics.bet365RowsAgeWithin60s,0);
  assert.equal(diagnostics.bet365RowsAge60To900s,1);
  assert.equal(diagnostics.bet365RowsFresh,0);
  assert.equal(diagnostics.bet365RowsStaleDropped,1);
});

test('Bet365 LIVE quote older than 15 minutes is rejected outside diagnostic stale window',()=>{
  const quotes=normalizer.normalizeBet365LiveQuotes(payloadAt(900_001),nowMs);
  assert.equal(quotes.length,0);
  const diagnostics=normalizer.bet365PayloadDiagnostics(payloadAt(900_001),nowMs);
  assert.equal(diagnostics.bet365RowsAge60To900s,0);
  assert.equal(diagnostics.bet365RowsAgeOver900s,1);
  assert.equal(diagnostics.bet365RowsFresh,0);
});
