const FOOTBALL_ENTITY_TYPES = Object.freeze(['COMPETITION','SEASON','CLUB','TEAM','PLAYER','COACH','REFEREE','STADIUM','MATCH','TACTICAL_CONCEPT']);
const TRAINING_STATES = Object.freeze(['DISCOVERED','RIGHTS_VERIFIED','VALIDATED','INGESTED','TRAINING_READY','AUDIO_READY','REJECTED']);

function list(value){ return Array.isArray(value) ? value : []; }
function text(value){ return String(value ?? '').trim(); }
function countBy(items,keyFn,known=[]){
  const counts=Object.fromEntries(known.map(key=>[key,0]));
  for(const item of items){ const key=text(keyFn(item)) || 'UNKNOWN'; counts[key]=(counts[key]||0)+1; }
  return counts;
}
function percent(part,total){ return total > 0 ? Number(((part/total)*100).toFixed(2)) : 0; }
function timestamp(value){ const parsed=Date.parse(value||''); return Number.isFinite(parsed)?parsed:0; }

export function summarizeFootballRegistry(snapshot={},now=new Date().toISOString()){
  const entities=list(snapshot.entities);
  const verified=entities.filter(entity=>entity?.verification?.status==='VERIFIED'&&text(entity?.provenance?.sourceUrl)&&text(entity?.provenance?.retrievedAt)&&text(entity?.provenance?.licence));
  const staleAfterMs=1000*60*60*24*30;
  const nowMs=timestamp(now)||Date.now();
  const stale=verified.filter(entity=>nowMs-timestamp(entity?.provenance?.retrievedAt)>staleAfterMs);
  const byType=countBy(entities,entity=>entity?.type,FOOTBALL_ENTITY_TYPES);
  const verifiedByType=countBy(verified,entity=>entity?.type,FOOTBALL_ENTITY_TYPES);
  const missingTypes=FOOTBALL_ENTITY_TYPES.filter(type=>verifiedByType[type]===0);
  return {
    snapshotGeneratedAt:snapshot.generatedAt||null,
    totalEntities:entities.length,
    verifiedEntities:verified.length,
    unverifiedEntities:entities.length-verified.length,
    staleVerifiedEntities:stale.length,
    verificationCoveragePct:percent(verified.length,entities.length),
    byType,
    verifiedByType,
    missingVerifiedTypes:missingTypes,
    provenanceComplete:verified.length===entities.filter(entity=>entity?.verification?.status==='VERIFIED').length,
    failClosed:true
  };
}

export function summarizeTrainingCatalog(catalog={}){
  const items=list(catalog.items);
  const states=countBy(items,item=>item?.knowledge?.state,TRAINING_STATES);
  const rightsVerified=items.filter(item=>['RIGHTS_VERIFIED','VALIDATED','INGESTED','TRAINING_READY','AUDIO_READY'].includes(text(item?.knowledge?.state))).length;
  const validated=items.filter(item=>['VALIDATED','INGESTED','TRAINING_READY','AUDIO_READY'].includes(text(item?.knowledge?.state))).length;
  const ingested=items.filter(item=>['INGESTED','TRAINING_READY','AUDIO_READY'].includes(text(item?.knowledge?.state))).length;
  const trainingReady=items.filter(item=>['TRAINING_READY','AUDIO_READY'].includes(text(item?.knowledge?.state))).length;
  const subjects=[...new Set(items.flatMap(item=>list(item?.subjects).map(text)).filter(Boolean))].sort();
  const languages=[...new Set(items.flatMap(item=>list(item?.languages).map(text)).filter(Boolean))].sort();
  return {
    version:catalog.version||null,
    updatedAt:catalog.updatedAt||null,
    totalSources:items.length,
    states,
    rightsVerified,
    validated,
    ingested,
    trainingReady,
    rightsCoveragePct:percent(rightsVerified,items.length),
    validationCoveragePct:percent(validated,items.length),
    ingestionCoveragePct:percent(ingested,items.length),
    trainingCoveragePct:percent(trainingReady,items.length),
    subjects,
    languages,
    lawfulOnly:true
  };
}

export function buildLibraryPopulationBacklog({football={},training={}}={}){
  const tasks=[];
  for(const type of football.missingVerifiedTypes||[]) tasks.push({lane:'FOOTBALL_DATA',priority:type==='TEAM'||type==='PLAYER'||type==='COMPETITION'?'P0':'P1',targetType:type,reason:'NO_VERIFIED_ENTITIES'});
  if((football.staleVerifiedEntities||0)>0) tasks.push({lane:'FOOTBALL_DATA',priority:'P0',targetType:'STALE_RECORDS',reason:'REVALIDATION_REQUIRED',count:football.staleVerifiedEntities});
  if((training.totalSources||0)===0) tasks.push({lane:'TRAINING_LIBRARY',priority:'P0',targetType:'SOURCE_DISCOVERY',reason:'CATALOG_EMPTY'});
  if((training.rightsCoveragePct||0)<100) tasks.push({lane:'TRAINING_LIBRARY',priority:'P0',targetType:'RIGHTS_REVIEW',reason:'UNVERIFIED_RIGHTS',count:(training.totalSources||0)-(training.rightsVerified||0)});
  if((training.validationCoveragePct||0)<100) tasks.push({lane:'TRAINING_LIBRARY',priority:'P1',targetType:'QUALITY_VALIDATION',reason:'UNVALIDATED_SOURCES',count:(training.totalSources||0)-(training.validated||0)});
  if((training.ingestionCoveragePct||0)<100) tasks.push({lane:'TRAINING_LIBRARY',priority:'P1',targetType:'KNOWLEDGE_INGESTION',reason:'NOT_INGESTED',count:(training.totalSources||0)-(training.ingested||0)});
  return tasks.sort((a,b)=>a.priority.localeCompare(b.priority)||a.lane.localeCompare(b.lane)||String(a.targetType).localeCompare(String(b.targetType)));
}

export function buildLibraryCoverageDashboard({registrySnapshot={},trainingCatalog={},now}={}){
  const football=summarizeFootballRegistry(registrySnapshot,now);
  const training=summarizeTrainingCatalog(trainingCatalog);
  const backlog=buildLibraryPopulationBacklog({football,training});
  return {
    model:'betpro-library-coverage-v1',
    generatedAt:now||new Date().toISOString(),
    football,
    training,
    backlog,
    ready:football.verifiedEntities>0&&training.ingested>0&&backlog.filter(task=>task.priority==='P0').length===0,
    claims:{globalCoverageDemonstrated:false,massiveLibraryDemonstrated:false},
    externalEffectsExecuted:false
  };
}

export { FOOTBALL_ENTITY_TYPES,TRAINING_STATES };
export default {summarizeFootballRegistry,summarizeTrainingCatalog,buildLibraryPopulationBacklog,buildLibraryCoverageDashboard};
