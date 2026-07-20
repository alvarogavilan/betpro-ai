const DEFAULT_SEASON_DEPTH = 3;
const MAX_SEASON_DEPTH = 5;

export const FOOTBALL_COVERAGE_DOMAINS = Object.freeze({
  COMPETITION: Object.freeze(['standings','fixtures','results','scoring-rates','home-away-splits']),
  TEAM: Object.freeze(['form','goals','expected-goals','shots','possession','corners','cards','set-pieces','home-away-splits','rest-travel']),
  PLAYER: Object.freeze(['appearances','starts','minutes','goals','assists','shots','chances-created','cards','substitutions','position','availability']),
  COACH: Object.freeze(['tenure','formations','tactical-shape','rotation','results','home-away-splits']),
  REFEREE: Object.freeze(['appointments','cards','fouls','penalties','home-away-splits','competition-splits']),
  MATCH: Object.freeze(['score','events','statistics','lineups','formations','substitutions','officials','venue','weather']),
  LINEUP: Object.freeze(['starters','bench','formation','confirmed-at','changes-from-previous']),
  INJURY: Object.freeze(['status','body-area','reported-at','expected-return','source-confidence']),
  SUSPENSION: Object.freeze(['reason','competition','matches-remaining','reported-at']),
  STADIUM: Object.freeze(['surface','capacity','altitude','dimensions','weather-profile'])
});

const PICK_EVIDENCE_REQUIRED = Object.freeze({
  TEAM: Object.freeze(['form','goals','shots','home-away-splits']),
  PLAYER: Object.freeze(['appearances','minutes','availability']),
  REFEREE: Object.freeze(['appointments','cards','fouls']),
  MATCH: Object.freeze(['statistics','lineups','officials']),
  LINEUP: Object.freeze(['starters','formation','confirmed-at']),
  INJURY: Object.freeze(['status','reported-at','source-confidence'])
});

function text(value){ return String(value ?? '').trim(); }
function list(value){ return Array.isArray(value) ? value : []; }
function positiveInteger(value, fallback){ const parsed=Number(value); return Number.isInteger(parsed)&&parsed>0?parsed:fallback; }
function unique(values){ return [...new Set(values)]; }
function normalizedSubjects(source={}){ return new Set(list(source.subjects).map((item)=>text(item).toLowerCase())); }
function timestamp(value){ const parsed=Date.parse(value || ''); return Number.isFinite(parsed)?parsed:0; }

export function selectSeasonWindow(seasons=[], depth=DEFAULT_SEASON_DEPTH){
  const limit=Math.min(positiveInteger(depth,DEFAULT_SEASON_DEPTH),MAX_SEASON_DEPTH);
  return unique(list(seasons).map(text).filter(Boolean)).slice(0,limit);
}

function sourceSupports(source, entityType, domain){
  const subjects=normalizedSubjects(source),entity=entityType.toLowerCase(),plural=`${entity}s`;
  return subjects.has(domain)||subjects.has(entity)||subjects.has(plural)||
    (entityType==='MATCH'&&subjects.has('matches'))||
    (entityType==='LINEUP'&&subjects.has('lineups'))||
    (entityType==='INJURY'&&subjects.has('injuries'))||
    (entityType==='SUSPENSION'&&subjects.has('suspensions'));
}

function coverageKey(entityType,domain,season){ return `${entityType}:${domain}:${season}`; }

function normalizeCoverageEntry(entry={}){
  const expected=Math.max(0,Number(entry.expectedCount)||0),verified=Math.max(0,Number(entry.verifiedCount)||0);
  return {
    entityType:text(entry.entityType).toUpperCase(),
    domain:text(entry.domain).toLowerCase(),
    season:text(entry.season),
    expectedCount:expected,
    verifiedCount:Math.min(verified,expected||verified),
    newestObservedAt:text(entry.newestObservedAt)||null,
    provenanceComplete:entry.provenanceComplete===true,
    conflicts:Number(entry.conflicts)||0
  };
}

export function createSeasonalStatisticRecord(input={}){
  const blockers=[];
  const record={
    schemaVersion:'betpro-seasonal-statistic-v1',
    id:text(input.id),
    entityId:text(input.entityId),
    entityType:text(input.entityType).toUpperCase(),
    domain:text(input.domain).toLowerCase(),
    season:text(input.season),
    competitionId:text(input.competitionId)||null,
    observedAt:text(input.observedAt),
    metrics:input.metrics&&typeof input.metrics==='object'&&!Array.isArray(input.metrics)?{...input.metrics}:{},
    sampleSize:Math.max(0,Number(input.sampleSize)||0),
    provenance:{
      sourceId:text(input.provenance?.sourceId),
      sourceUrl:text(input.provenance?.sourceUrl),
      retrievedAt:text(input.provenance?.retrievedAt),
      licence:text(input.provenance?.licence)
    },
    verification:{
      status:text(input.verification?.status).toUpperCase()||'UNVERIFIED',
      checkedAt:text(input.verification?.checkedAt)||null,
      checkedBy:text(input.verification?.checkedBy)||null
    }
  };
  if(!record.id)blockers.push('STATISTIC_ID_REQUIRED');
  if(!record.entityId)blockers.push('ENTITY_ID_REQUIRED');
  if(!FOOTBALL_COVERAGE_DOMAINS[record.entityType])blockers.push('SUPPORTED_ENTITY_TYPE_REQUIRED');
  if(!FOOTBALL_COVERAGE_DOMAINS[record.entityType]?.includes(record.domain))blockers.push('SUPPORTED_DOMAIN_REQUIRED');
  if(!record.season)blockers.push('SEASON_REQUIRED');
  if(!timestamp(record.observedAt))blockers.push('VALID_OBSERVED_AT_REQUIRED');
  if(Object.keys(record.metrics).length===0)blockers.push('METRICS_REQUIRED');
  if(!record.provenance.sourceId)blockers.push('SOURCE_ID_REQUIRED');
  if(!record.provenance.sourceUrl)blockers.push('SOURCE_URL_REQUIRED');
  if(!timestamp(record.provenance.retrievedAt))blockers.push('VALID_RETRIEVED_AT_REQUIRED');
  if(!record.provenance.licence)blockers.push('LICENCE_REQUIRED');
  return {ok:blockers.length===0,blockers,record:Object.freeze(record)};
}

export function canUseSeasonalStatisticForPickEvidence(record={}, options={}){
  const allowedSeasons=new Set(selectSeasonWindow(options.seasons||[record.season],options.depth));
  const maxAgeDays=Math.max(1,Number(options.maxAgeDays)||45);
  const now=timestamp(options.now||new Date().toISOString()),retrieved=timestamp(record?.provenance?.retrievedAt);
  return Boolean(
    record?.verification?.status==='VERIFIED'&&
    record?.entityId&&record?.domain&&record?.season&&
    allowedSeasons.has(text(record.season))&&
    record?.provenance?.sourceId&&record?.provenance?.sourceUrl&&record?.provenance?.licence&&retrieved&&
    now-retrieved<=maxAgeDays*86400000&&
    record?.metrics&&Object.keys(record.metrics).length>0
  );
}

export function buildThreeSeasonCoveragePlan({sources=[],seasons=[],coverage=[],depth=DEFAULT_SEASON_DEPTH,now=new Date().toISOString()}={}){
  const selectedSeasons=selectSeasonWindow(seasons,depth);
  const approved=list(sources).filter((source)=>source.lane==='FOOTBALL_DATA'&&source.state==='RIGHTS_VERIFIED');
  const coverageByKey=new Map(list(coverage).map(normalizeCoverageEntry).map((entry)=>[coverageKey(entry.entityType,entry.domain,entry.season),entry]));
  const jobs=[];
  for(const [entityType,domains] of Object.entries(FOOTBALL_COVERAGE_DOMAINS)){
    for(const domain of domains){
      const providers=approved.filter((source)=>sourceSupports(source,entityType,domain)).map((source)=>source.id);
      const seasonCoverage=selectedSeasons.map((season)=>{
        const entry=coverageByKey.get(coverageKey(entityType,domain,season));
        const ratio=entry?.expectedCount>0?Number((entry.verifiedCount/entry.expectedCount).toFixed(4)):0;
        return {season,verifiedCount:entry?.verifiedCount||0,expectedCount:entry?.expectedCount||0,completion:ratio,provenanceComplete:entry?.provenanceComplete===true,conflicts:entry?.conflicts||0,newestObservedAt:entry?.newestObservedAt||null};
      });
      const required=PICK_EVIDENCE_REQUIRED[entityType]?.includes(domain)===true;
      const completeSeasons=seasonCoverage.filter((entry)=>entry.completion>=0.9&&entry.provenanceComplete&&entry.conflicts===0).length;
      const blockers=[];
      if(selectedSeasons.length<2)blockers.push('MINIMUM_TWO_SEASONS_REQUIRED');
      if(providers.length===0)blockers.push('NO_RIGHTS_VERIFIED_PROVIDER');
      if(required&&completeSeasons<Math.min(2,selectedSeasons.length))blockers.push('INSUFFICIENT_VERIFIED_SEASON_COVERAGE');
      jobs.push({
        id:`cover-${entityType.toLowerCase()}-${domain.replace(/[^a-z0-9]+/g,'-')}`,
        priority:required?'P0':['TEAM','PLAYER','REFEREE','MATCH'].includes(entityType)?'P1':'P2',
        entityType,domain,seasons:selectedSeasons,providers,seasonCoverage,requiredForPickEvidence:required,
        completeSeasons,ready:blockers.length===0,blockers
      });
    }
  }
  const requiredJobs=jobs.filter((job)=>job.requiredForPickEvidence);
  return {
    model:'betpro-three-season-football-coverage-v1',
    generatedAt:now,
    targetSeasonDepth:selectedSeasons.length,
    seasons:selectedSeasons,
    rightsVerifiedProviderCount:approved.length,
    jobs,
    metrics:{
      totalJobs:jobs.length,
      requiredJobs:requiredJobs.length,
      runnableJobs:jobs.filter((job)=>job.providers.length>0).length,
      evidenceReadyJobs:requiredJobs.filter((job)=>job.ready).length,
      blockedEvidenceJobs:requiredJobs.filter((job)=>!job.ready).length
    },
    safety:{pickRulesChanged:false,bet365Mandatory:true,humanReviewMandatory:true,automaticBetting:false,externalEffectsExecuted:false}
  };
}

export default {FOOTBALL_COVERAGE_DOMAINS,selectSeasonWindow,createSeasonalStatisticRecord,canUseSeasonalStatisticForPickEvidence,buildThreeSeasonCoveragePlan};
