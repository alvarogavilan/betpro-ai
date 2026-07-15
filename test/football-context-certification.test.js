const test=require('node:test');
const assert=require('node:assert/strict');
const { certifyHistoricalLibrary,certifyMatchEnvironment }=require('../src/intelligence/football-context-certification.js');

test('historical library is not certified while backfill or coverage remains incomplete',()=>{
  const result=certifyHistoricalLibrary({ competitionsTotal:100,competitionsComplete:80,competitionsWithRequiredSeasons:75,matchesExpected:10000,matchesStored:9000,verifiedBet365Matches:8000,completedBackfills:20,pendingBackfills:5 });
  assert.equal(result.certified,false);
  assert.ok(result.blockers.includes('HISTORICAL_COMPETITION_COVERAGE_INCOMPLETE'));
  assert.ok(result.blockers.includes('HISTORICAL_BACKFILLS_PENDING'));
});

test('historical library requires complete competition and season coverage plus strong match evidence',()=>{
  const result=certifyHistoricalLibrary({ competitionsTotal:50,competitionsComplete:50,competitionsWithRequiredSeasons:50,matchesExpected:5000,matchesStored:4950,verifiedBet365Matches:4800,completedBackfills:50,pendingBackfills:0 });
  assert.equal(result.certified,true);
  assert.deepEqual(result.blockers,[]);
});

test('environment certification captures humidity and other match stressors',()=>{
  const now=new Date().toISOString();
  const result=certifyMatchEnvironment({ temperatureC:31,humidityPct:84,windKph:12,precipitationMm:0,altitudeM:20,surface:'natural_grass',observedAt:now,kickoffAt:now });
  assert.equal(result.certified,true);
  assert.ok(result.stressFlags.includes('HIGH_HUMIDITY'));
  assert.ok(result.stressFlags.includes('HIGH_HEAT'));
  assert.equal(result.humanReviewRequired,true);
});

test('environment certification fails closed when key evidence is missing',()=>{
  const result=certifyMatchEnvironment({ humidityPct:80,surface:'natural_grass' });
  assert.equal(result.certified,false);
  assert.ok(result.blockers.includes('ENVIRONMENT_EVIDENCE_INCOMPLETE'));
  assert.ok(result.missing.includes('temperatureC'));
});
