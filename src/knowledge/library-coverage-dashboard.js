const FOOTBALL_ENTITY_TYPES=Object.freeze(['COMPETITION','SEASON','CLUB','TEAM','PLAYER','COACH','REFEREE','STADIUM','MATCH','TACTICAL_CONCEPT']);
const TRAINING_STATES=Object.freeze(['DISCOVERED','RIGHTS_VERIFIED','VALIDATED','INGESTED','TRAINING_READY','AUDIO_READY','REJECTED']);
const list=v=>Array.isArray(v)?v:[];
const text=v=>String(v??'').trim();
const pct=(part,total)=>total>0?Number(((part/total)*100).toFixed(2)):0;
function countBy(items,keyFn,known=[]){const out=Object.fromEntries(known.map(k=>[k,0]));for(const item of items){const key=text(keyFn(item))||'UNKNOWN';out[key]=(out[key]||0)+1;}return out;}
function ts(v){const n=Date.parse(v||'');return Number.isFinite(n)?n:0;}
export function summarizeFootballRegistry(snapshot={},now=new Date().toISOString()){
 const entities=list(snapshot.entities);const verified=entities.filter(e=>e?.verification?.status==='VERIFIED'&&text(e?.provenance?.sourceUrl)&&text(e?.provenance?.retrievedAt)&&text(e?.provenance?.licence));
 const nowMs=ts(now)||Date.now();const stale=verified.filter(e=>nowMs-ts(e?.provenance?.retrievedAt)>30*24*60*60*1000);
 const byType=countBy(entities,e=>e?.type,FOOTBALL_ENTITY_TYPES);const verifiedByType=countBy(verified,e=>e?.type,FOOTBALL_ENTITY_TYPES);
 return {snapshotGeneratedAt:snapshot.generatedAt||null,totalEntities:entities.length,verifiedEntities:verified.length,unverifiedEntities:entities.length-verified.length,staleVerifiedEntities:stale.length,verificationCoveragePct:pct(verified.length,entities.length),byType,verifiedByType,missingVerifiedTypes:FOOTBALL_ENTITY_TYPES.filter(t=>verifiedByType[t]===0),failClosed:true};
}
export function summarizeTrainingCatalog(catalog={}){
 const items=list(catalog.items);const states=countBy(items,i=>i?.knowledge?.state,TRAINING_STATES);const state=i=>text(i?.knowledge?.state);
 const rights=items.filter(i=>['RIGHTS_VERIFIED','VALIDATED','INGESTED','TRAINING_READY','AUDIO_READY'].includes(state(i))).length;
 const validated=items.filter(i=>['VALIDATED','INGESTED','TRAINING_READY','AUDIO_READY'].includes(state(i))).length;
 const ingested=items.filter(i=>['INGESTED','TRAINING_READY','AUDIO_READY'].includes(state(i))).length;
 const ready=items.filter(i=>['TRAINING_READY','AUDIO_READY'].includes(state(i))).length;
 return {version:catalog.version||null,updatedAt:catalog.updatedAt||null,totalSources:items.length,states,rightsVerified:rights,validated,ingested,trainingReady:ready,rightsCoveragePct:pct(rights,items.length),validationCoveragePct:pct(validated,items.length),ingestionCoveragePct:pct(ingested,items.length),trainingCoveragePct:pct(ready,items.length),subjects:[...new Set(items.flatMap(i=>list(i?.subjects).map(text)).filter(Boolean))].sort(),languages:[...new Set(items.flatMap(i=>list(i?.languages).map(text)).filter(Boolean))].sort(),lawfulOnly:true};
}
export function buildLibraryPopulationBacklog({football={},training={}}={}){
 const tasks=[];for(const type of football.missingVerifiedTypes||[])tasks.push({lane:'FOOTBALL_DATA',priority:['TEAM','PLAYER','COMPETITION'].includes(type)?'P0':'P1',targetType:type,reason:'NO_VERIFIED_ENTITIES'});
 if((football.staleVerifiedEntities||0)>0)tasks.push({lane:'FOOTBALL_DATA',priority:'P0',targetType:'STALE_RECORDS',reason:'REVALIDATION_REQUIRED',count:football.staleVerifiedEntities});
 if((training.totalSources||0)===0)tasks.push({lane:'TRAINING_LIBRARY',priority:'P0',targetType:'SOURCE_DISCOVERY',reason:'CATALOG_EMPTY'});
 if((training.rightsCoveragePct||0)<100)tasks.push({lane:'TRAINING_LIBRARY',priority:'P0',targetType:'RIGHTS_REVIEW',reason:'UNVERIFIED_RIGHTS',count:(training.totalSources||0)-(training.rightsVerified||0)});
 if((training.validationCoveragePct||0)<100)tasks.push({lane:'TRAINING_LIBRARY',priority:'P1',targetType:'QUALITY_VALIDATION',reason:'UNVALIDATED_SOURCES',count:(training.totalSources||0)-(training.validated||0)});
 if((training.ingestionCoveragePct||0)<100)tasks.push({lane:'TRAINING_LIBRARY',priority:'P1',targetType:'KNOWLEDGE_INGESTION',reason:'NOT_INGESTED',count:(training.totalSources||0)-(training.ingested||0)});
 return tasks.sort((a,b)=>a.priority.localeCompare(b.priority)||a.lane.localeCompare(b.lane)||String(a.targetType).localeCompare(String(b.targetType)));
}
export function buildLibraryCoverageDashboard({registrySnapshot={},trainingCatalog={},now}={}){const football=summarizeFootballRegistry(registrySnapshot,now);const training=summarizeTrainingCatalog(trainingCatalog);const backlog=buildLibraryPopulationBacklog({football,training});return {model:'betpro-library-coverage-v1',generatedAt:now||new Date().toISOString(),football,training,backlog,ready:football.verifiedEntities>0&&training.ingested>0&&backlog.every(t=>t.priority!=='P0'),claims:{globalCoverageDemonstrated:false,massiveLibraryDemonstrated:false},externalEffectsExecuted:false};}
export {FOOTBALL_ENTITY_TYPES,TRAINING_STATES};
export default {summarizeFootballRegistry,summarizeTrainingCatalog,buildLibraryPopulationBacklog,buildLibraryCoverageDashboard};
