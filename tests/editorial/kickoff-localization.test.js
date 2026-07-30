const test=require('node:test');
const assert=require('node:assert/strict');
const {localizeKickoff}=require('../../src/editorial/kickoff-localization');

test('never exposes the raw ISO/UTC value in the rendered strings',()=>{
  const result=localizeKickoff('2026-07-31T00:30:00.000Z','America/Santiago');
  assert.equal(result.ok,true);
  assert.doesNotMatch(result.madrid,/2026-07-31T00:30/);
  assert.doesNotMatch(result.venue,/2026-07-31T00:30/);
});

test('converts a winter UTC kickoff to both Chile and Spain local time correctly (CEST, no DST in Chile in July)',()=>{
  // 2026-07-31T00:30:00Z: Spain is on CEST (UTC+2) in July -> 02:30 local, Friday.
  // Chile (America/Santiago) is on standard time (UTC-4) in July (southern winter) -> 20:30 local, Thursday.
  const result=localizeKickoff('2026-07-31T00:30:00.000Z','America/Santiago');
  assert.equal(result.ok,true);
  assert.match(result.madrid,/Viernes 31 de julio · 02:30/);
  assert.match(result.venue,/Jueves 30 de julio · 20:30/);
  assert.equal(result.venueTimeZone,'America/Santiago');
});

test('handles the Spain DST boundary deterministically without a manual offset (winter CET vs summer CEST)',()=>{
  const winter=localizeKickoff('2026-01-15T20:00:00.000Z');
  const summer=localizeKickoff('2026-07-15T20:00:00.000Z');
  assert.match(winter.madrid,/21:00/); // CET = UTC+1
  assert.match(summer.madrid,/22:00/); // CEST = UTC+2
});

test('rejects an invalid kickoff timestamp instead of rendering garbage',()=>{
  const result=localizeKickoff('not-a-real-timestamp');
  assert.equal(result.ok,false);
  assert.equal(result.error,'INVALID_KICKOFF');
});

test('rejects an invalid/unverified venue IANA timezone rather than fabricating a local time',()=>{
  const result=localizeKickoff('2026-07-31T00:30:00.000Z','Not/ARealZone');
  assert.equal(result.ok,false);
  assert.equal(result.error,'INVALID_VENUE_TIMEZONE');
});

test('never fabricates a venue local time when no verified timezone is supplied',()=>{
  const result=localizeKickoff('2026-07-31T00:30:00.000Z');
  assert.equal(result.ok,true);
  assert.equal(result.venue,null);
  assert.equal(result.venueTimeZone,null);
});
