const assert=require('node:assert/strict');
const test=require('node:test');
const matcher=require('../src/ingestion/api-football-third-bookmaker.js');

const kickoff='2026-08-13T16:15:00.000Z';
const fixture={fixture:{id:1602972,date:'2026-08-13T16:15:00+00:00'},teams:{home:{name:'Abha'},away:{name:'Al-Hazm'}}};

test('matches real provider transliteration Abha Club vs Abha and Al-Hazem vs Al-Hazm',()=>{
  const event={homeTeam:'Abha Club',awayTeam:'Al-Hazem',startsAt:kickoff};
  assert.equal(matcher.exactFixtureMatch(event,[fixture])?.fixture?.id,1602972);
});

test('still fails closed when opponent is a different club',()=>{
  const event={homeTeam:'Abha Club',awayTeam:'Al-Ahli',startsAt:kickoff};
  assert.equal(matcher.exactFixtureMatch(event,[fixture]),null);
});

test('still fails closed outside kickoff tolerance',()=>{
  const event={homeTeam:'Abha Club',awayTeam:'Al-Hazem',startsAt:'2026-08-13T17:00:00.000Z'};
  assert.equal(matcher.exactFixtureMatch(event,[fixture]),null);
});
