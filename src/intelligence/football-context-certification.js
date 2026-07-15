const REQUIRED_ENVIRONMENT_FIELDS = Object.freeze([
  'temperatureC','humidityPct','windKph','precipitationMm','altitudeM','surface'
]);

function finite(value){ return Number.isFinite(Number(value)); }
function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function ratio(value){ const parsed=Number(value); return Number.isFinite(parsed) ? Math.max(0,Math.min(1,parsed)) : 0; }

function certifyHistoricalLibrary(coverage={}){
  const competitionsTotal=Math.max(0,Number(coverage.competitionsTotal)||0);
  const competitionsComplete=Math.max(0,Number(coverage.competitionsComplete)||0);
  const seasonsRequired=Math.max(2,Number(coverage.seasonsRequired)||2);
  const competitionsWithRequiredSeasons=Math.max(0,Number(coverage.competitionsWithRequiredSeasons)||0);
  const matchesExpected=Math.max(0,Number(coverage.matchesExpected)||0);
  const matchesStored=Math.max(0,Number(coverage.matchesStored)||0);
  const verifiedBet365Matches=Math.max(0,Number(coverage.verifiedBet365Matches)||0);
  const completedBackfills=Math.max(0,Number(coverage.completedBackfills)||0);
  const pendingBackfills=Math.max(0,Number(coverage.pendingBackfills)||0);
  const matchCoverage=matchesExpected>0 ? Math.min(1,matchesStored/matchesExpected) : 0;
  const bet365Coverage=matchesStored>0 ? Math.min(1,verifiedBet365Matches/matchesStored) : 0;
  const competitionCoverage=competitionsTotal>0 ? Math.min(1,competitionsComplete/competitionsTotal) : 0;
  const seasonCoverage=competitionsTotal>0 ? Math.min(1,competitionsWithRequiredSeasons/competitionsTotal) : 0;
  const blockers=[];
  if(competitionsTotal===0) blockers.push('HISTORICAL_CATALOG_EMPTY');
  if(competitionCoverage<1) blockers.push('HISTORICAL_COMPETITION_COVERAGE_INCOMPLETE');
  if(seasonCoverage<1) blockers.push('HISTORICAL_SEASON_DEPTH_INCOMPLETE');
  if(matchCoverage<0.98) blockers.push('HISTORICAL_MATCH_COVERAGE_BELOW_98_PERCENT');
  if(bet365Coverage<0.95) blockers.push('HISTORICAL_BET365_EVIDENCE_BELOW_95_PERCENT');
  if(pendingBackfills>0) blockers.push('HISTORICAL_BACKFILLS_PENDING');
  if(completedBackfills===0) blockers.push('HISTORICAL_BACKFILL_NOT_EXECUTED');
  return {
    certified: blockers.length===0,
    certification:'football-historical-library-v1',
    seasonsRequired,
    coverage:{ competitionCoverage,seasonCoverage,matchCoverage,bet365Coverage },
    counts:{ competitionsTotal,competitionsComplete,competitionsWithRequiredSeasons,matchesExpected,matchesStored,verifiedBet365Matches,completedBackfills,pendingBackfills },
    blockers
  };
}

function certifyMatchEnvironment(input={}){
  const observedAt=Date.parse(input.observedAt||'');
  const kickoffAt=Date.parse(input.kickoffAt||'');
  const ageMinutes=Number.isFinite(observedAt) ? Math.max(0,(Date.now()-observedAt)/60000) : null;
  const missing=REQUIRED_ENVIRONMENT_FIELDS.filter(field=>field==='surface' ? !text(input[field]) : !finite(input[field]));
  const blockers=[];
  if(missing.length) blockers.push('ENVIRONMENT_EVIDENCE_INCOMPLETE');
  if(!Number.isFinite(observedAt)) blockers.push('ENVIRONMENT_TIMESTAMP_MISSING');
  if(Number.isFinite(observedAt) && ageMinutes>180) blockers.push('ENVIRONMENT_EVIDENCE_STALE');
  if(!Number.isFinite(kickoffAt)) blockers.push('KICKOFF_TIMESTAMP_MISSING');
  const humidity=finite(input.humidityPct)?Number(input.humidityPct):null;
  const temperature=finite(input.temperatureC)?Number(input.temperatureC):null;
  const wind=finite(input.windKph)?Number(input.windKph):null;
  const precipitation=finite(input.precipitationMm)?Number(input.precipitationMm):null;
  const altitude=finite(input.altitudeM)?Number(input.altitudeM):null;
  const stressFlags=[];
  if(humidity!==null&&humidity>=80) stressFlags.push('HIGH_HUMIDITY');
  if(temperature!==null&&temperature>=30) stressFlags.push('HIGH_HEAT');
  if(temperature!==null&&temperature<=2) stressFlags.push('LOW_TEMPERATURE');
  if(wind!==null&&wind>=30) stressFlags.push('HIGH_WIND');
  if(precipitation!==null&&precipitation>=4) stressFlags.push('HEAVY_RAIN');
  if(altitude!==null&&altitude>=1500) stressFlags.push('HIGH_ALTITUDE');
  const quality=ratio(1-(missing.length/REQUIRED_ENVIRONMENT_FIELDS.length)-(blockers.includes('ENVIRONMENT_EVIDENCE_STALE')?0.25:0));
  return {
    certified:blockers.length===0,
    certification:'football-match-environment-v1',
    fields:{ temperatureC:temperature,humidityPct:humidity,windKph:wind,precipitationMm:precipitation,altitudeM:altitude,surface:text(input.surface)||null,observedAt:Number.isFinite(observedAt)?new Date(observedAt).toISOString():null,kickoffAt:Number.isFinite(kickoffAt)?new Date(kickoffAt).toISOString():null },
    stressFlags,
    quality,
    missing,
    blockers,
    humanReviewRequired:true
  };
}

module.exports={ REQUIRED_ENVIRONMENT_FIELDS,certifyHistoricalLibrary,certifyMatchEnvironment };
