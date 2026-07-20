import { FOOTBALL_COVERAGE_DOMAINS, buildThreeSeasonCoveragePlan, selectSeasonWindow } from './three-season-football-coverage.js';

export const SOURCE_INTEGRATION_STATES=Object.freeze(['DISCOVERED','CONFIGURED','ACTIVE','INGESTING','DEGRADED','DISABLED']);
export const SOURCE_RIGHTS_STATES=Object.freeze(['UNREVIEWED','REVIEW_REQUIRED','RIGHTS_VERIFIED','RESTRICTED']);
export const COVERAGE_COMPLETION_THRESHOLD=0.9;
export const COVERAGE_FRESHNESS_DAYS=45;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function unique(values){return [...new Set(values)];}
function timestamp(value){const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:0;}
function nonNegative(value){const parsed=Number(value);return Number.isFinite(parsed)&&parsed>=0?parsed:0;}
function enumValue(value,allowed,fallback){const normalized=text(value).toUpperCase();return allowed.includes(normalized)?normalized:fallback;}
function coverageKey(entry={}){return [text(entry.competitionId),text(entry.entityType).toUpperCase(),text(entry.domain).toLowerCase(),text(entry.season)].join(':');}
function sourceKey(source={}){return text(source.id).toLowerCase();}
function domainSupported(entityType,domain){return FOOTBALL_COVERAGE_DOMAINS[text(entityType).toUpperCase()]?.includes(text(domain).toLowerCase())===true;}

export function createFootballDataSource(input={}){
  const source={
    schemaVersion:'betpro-football-data-source-v1',
    id:text(input.id),
    name:text(input.name||input.id),
    provider:text(input.provider||input.id),
    lane:'FOOTBALL_DATA',
    integrationState:enumValue(input.integrationState,SOURCE_INTEGRATION_STATES,'DISCOVERED'),
    rightsState:enumValue(input.rightsState,SOURCE_RIGHTS_STATES,'UNREVIEWED'),
    subjects:unique(list(input.subjects).map(value=>text(value).toLowerCase()).filter(Boolean)),
    competitionIds:unique(list(input.competitionIds).map(text).filter(Boolean)),
    seasons:selectSeasonWindow(input.seasons||[],5),
    sourceUrl:text(input.sourceUrl)||null,
    licence:text(input.licence)||null,
    contractReference:text(input.contractReference)||null,
    rightsVerifiedAt:text(input.rightsVerifiedAt)||null,
    lastHealthyAt:text(input.lastHealthyAt)||null
  };
  const blockers=[];
  if(!source.id)blockers.push('SOURCE_ID_REQUIRED');
  if(!source.name)blockers.push('SOURCE_NAME_REQUIRED');
  if(source.subjects.length===0)blockers.push('SOURCE_SUBJECTS_REQUIRED');
  if(!source.sourceUrl)blockers.push('SOURCE_URL_REQUIRED');
  if(source.rightsState==='RIGHTS_VERIFIED'){
    if(!source.licence)blockers.push('LICENCE_REQUIRED');
    if(!source.contractReference)blockers.push('CONTRACT_REFERENCE_REQUIRED');
    if(!timestamp(source.rightsVerifiedAt))blockers.push('RIGHTS_VERIFIED_AT_REQUIRED');
  }
  const integrationReady=['ACTIVE','INGESTING'].includes(source.integrationState);
  const rightsReady=source.rightsState==='RIGHTS_VERIFIED'&&Boolean(source.licence&&source.contractReference&&timestamp(source.rightsVerifiedAt));
  return {ok:blockers.length===0,blockers,source:Object.freeze({...source,integrationReady,rightsReady,pickEvidenceEligible:integrationReady&&rightsReady})};
}

export function createCoverageObservation(input={}){
  const expectedCount=nonNegative(input.expectedCount),verifiedCount=Math.min(nonNegative(input.verifiedCount),expectedCount||nonNegative(input.verifiedCount));
  const observation={
    schemaVersion:'betpro-football-coverage-observation-v1',
    id:text(input.id),
    sourceId:text(input.sourceId),
    competitionId:text(input.competitionId),
    entityType:text(input.entityType).toUpperCase(),
    domain:text(input.domain).toLowerCase(),
    season:text(input.season),
    expectedCount,
    verifiedCount,
    newestObservedAt:text(input.newestObservedAt)||null,
    retrievedAt:text(input.retrievedAt)||null,
    provenanceComplete:input.provenanceComplete===true,
    conflicts:Math.floor(nonNegative(input.conflicts)),
    sourceUrl:text(input.sourceUrl)||null,
    licence:text(input.licence)||null
  };
  const blockers=[];
  if(!observation.id)blockers.push('OBSERVATION_ID_REQUIRED');
  if(!observation.sourceId)blockers.push('SOURCE_ID_REQUIRED');
  if(!observation.competitionId)blockers.push('COMPETITION_ID_REQUIRED');
  if(!domainSupported(observation.entityType,observation.domain))blockers.push('SUPPORTED_ENTITY_DOMAIN_REQUIRED');
  if(!observation.season)blockers.push('SEASON_REQUIRED');
  if(observation.expectedCount<=0)blockers.push('EXPECTED_COUNT_REQUIRED');
  if(observation.verifiedCount>observation.expectedCount)blockers.push('VERIFIED_COUNT_EXCEEDS_EXPECTED');
  if(!timestamp(observation.retrievedAt))blockers.push('VALID_RETRIEVED_AT_REQUIRED');
  if(!observation.sourceUrl)blockers.push('SOURCE_URL_REQUIRED');
  if(!observation.licence)blockers.push('LICENCE_REQUIRED');
  return {ok:blockers.length===0,blockers,observation:Object.freeze(observation)};
}

function aggregateObservations(observations=[]){
  const grouped=new Map();
  for(const raw of list(observations)){
    const normalized=createCoverageObservation(raw);
    if(!normalized.ok)continue;
    const entry=normalized.observation,key=coverageKey(entry),current=grouped.get(key)||{
      competitionId:entry.competitionId,entityType:entry.entityType,domain:entry.domain,season:entry.season,
      expectedCount:0,verifiedCount:0,newestObservedAt:null,provenanceComplete:true,conflicts:0,sourceIds:new Set()
    };
    current.expectedCount=Math.max(current.expectedCount,entry.expectedCount);
    current.verifiedCount=Math.max(current.verifiedCount,entry.verifiedCount);
    if(timestamp(entry.newestObservedAt)>timestamp(current.newestObservedAt))current.newestObservedAt=entry.newestObservedAt;
    current.provenanceComplete=current.provenanceComplete&&entry.provenanceComplete;
    current.conflicts+=entry.conflicts;
    current.sourceIds.add(entry.sourceId);
    grouped.set(key,current);
  }
  return [...grouped.values()].map(entry=>({...entry,sourceIds:[...entry.sourceIds]}));
}

function sourceSummary(result){
  const source=result.source;
  return {id:source.id,name:source.name,provider:source.provider,integrationState:source.integrationState,rightsState:source.rightsState,pickEvidenceEligible:source.pickEvidenceEligible,subjects:source.subjects,competitionIds:source.competitionIds,seasons:source.seasons,blockers:result.blockers};
}

function coverageSummary(entry,nowMs,maxAgeDays){
  const completion=entry.expectedCount>0?Number((entry.verifiedCount/entry.expectedCount).toFixed(4)):0;
  const newest=timestamp(entry.newestObservedAt),fresh=Boolean(newest&&nowMs-newest<=maxAgeDays*86400000&&nowMs>=newest);
  const ready=completion>=COVERAGE_COMPLETION_THRESHOLD&&entry.provenanceComplete&&entry.conflicts===0&&fresh;
  const blockers=[];
  if(completion<COVERAGE_COMPLETION_THRESHOLD)blockers.push('COVERAGE_BELOW_90_PERCENT');
  if(!entry.provenanceComplete)blockers.push('PROVENANCE_INCOMPLETE');
  if(entry.conflicts>0)blockers.push('UNRESOLVED_DATA_CONFLICTS');
  if(!fresh)blockers.push('COVERAGE_STALE_OR_UNDATED');
  return {...entry,completion,fresh,ready,blockers};
}

export function buildFootballDataCoverageLedger({sources=[],observations=[],competitionIds=[],seasons=[],now=new Date().toISOString(),maxAgeDays=COVERAGE_FRESHNESS_DAYS}={}){
  const nowMs=timestamp(now)||Date.now(),selectedSeasons=selectSeasonWindow(seasons,3),sourceResults=list(sources).map(createFootballDataSource),sourceById=new Map(sourceResults.map(result=>[sourceKey(result.source),result]));
  const eligibleSources=sourceResults.filter(result=>result.source.pickEvidenceEligible).map(result=>({...result.source,state:'RIGHTS_VERIFIED'}));
  const validObservations=list(observations).filter(raw=>{
    const result=createCoverageObservation(raw),source=sourceById.get(text(raw?.sourceId).toLowerCase());
    return result.ok&&source?.source.pickEvidenceEligible===true;
  });
  const aggregated=aggregateObservations(validObservations).map(entry=>coverageSummary(entry,nowMs,Math.max(1,Number(maxAgeDays)||COVERAGE_FRESHNESS_DAYS));
  const competitions=unique([...list(competitionIds).map(text),...aggregated.map(entry=>entry.competitionId)].filter(Boolean));
  const competitionPlans=competitions.map(competitionId=>{
    const coverage=aggregated.filter(entry=>entry.competitionId===competitionId).map(entry=>({
      entityType:entry.entityType,domain:entry.domain,season:entry.season,expectedCount:entry.expectedCount,verifiedCount:entry.verifiedCount,newestObservedAt:entry.newestObservedAt,provenanceComplete:entry.provenanceComplete&&entry.fresh,conflicts:entry.conflicts
    }));
    const plan=buildThreeSeasonCoveragePlan({sources:eligibleSources,seasons:selectedSeasons,coverage,now});
    return {competitionId,...plan};
  });
  const nextJobs=competitionPlans.flatMap(plan=>plan.jobs.filter(job=>!job.ready).map(job=>({competitionId:plan.competitionId,id:job.id,priority:job.priority,entityType:job.entityType,domain:job.domain,seasons:job.seasons,providers:job.providers,requiredForPickEvidence:job.requiredForPickEvidence,blockers:job.blockers}))).sort((a,b)=>a.priority.localeCompare(b.priority)||Number(b.requiredForPickEvidence)-Number(a.requiredForPickEvidence)||a.competitionId.localeCompare(b.competitionId)||a.id.localeCompare(b.id));
  const requiredPlans=competitionPlans.flatMap(plan=>plan.jobs.filter(job=>job.requiredForPickEvidence));
  const totals=aggregated.reduce((acc,entry)=>{acc.expected+=entry.expectedCount;acc.verified+=entry.verifiedCount;if(entry.ready)acc.readySlices++;else acc.blockedSlices++;return acc;},{expected:0,verified:0,readySlices:0,blockedSlices:0});
  return {
    model:'betpro-football-data-coverage-ledger-v1',generatedAt:now,seasons:selectedSeasons,competitionIds:competitions,
    sources:sourceResults.map(sourceSummary),coverage:aggregated,competitionPlans,nextJobs,
    metrics:{sourceCount:sourceResults.length,eligibleSourceCount:eligibleSources.length,competitionCount:competitions.length,observationCount:validObservations.length,expectedRecords:totals.expected,verifiedRecords:totals.verified,verifiedCompletion:totals.expected?Number((totals.verified/totals.expected).toFixed(4)):0,readyCoverageSlices:totals.readySlices,blockedCoverageSlices:totals.blockedSlices,requiredEvidenceJobs:requiredPlans.length,readyEvidenceJobs:requiredPlans.filter(job=>job.ready).length,blockedEvidenceJobs:requiredPlans.filter(job=>!job.ready).length,nextJobs:nextJobs.length},
    truth:{fullyIngested:requiredPlans.length>0&&requiredPlans.every(job=>job.ready),claimsAllowedOnlyForReadySlices:true,unverifiedDataUsedForPicks:false},
    safety:{pickRulesChanged:false,bet365Mandatory:true,humanReviewMandatory:true,automaticBetting:false,externalEffectsExecuted:false}
  };
}

export default {SOURCE_INTEGRATION_STATES,SOURCE_RIGHTS_STATES,COVERAGE_COMPLETION_THRESHOLD,COVERAGE_FRESHNESS_DAYS,createFootballDataSource,createCoverageObservation,buildFootballDataCoverageLedger};