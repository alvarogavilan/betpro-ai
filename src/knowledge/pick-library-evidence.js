import { canUseForPickEvidence } from './football-entity-registry.js';

const SUPPORTED_TYPES = new Set(['COMPETITION','SEASON','CLUB','TEAM','PLAYER','COACH','REFEREE','STADIUM','MATCH','TACTICAL_CONCEPT']);

function text(value){ return String(value || '').trim(); }
function list(value){ return Array.isArray(value) ? value : []; }
function normalize(value){ return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' '); }
function unique(values){ return [...new Set(values.filter(Boolean))]; }
function names(entity = {}){ return unique([entity.name,...list(entity.aliases)].map(normalize)); }
function matchesName(entity,value){ const target=normalize(value); return !!target && names(entity).some(name => name === target || (name.length >= 5 && (name.includes(target) || target.includes(name)))); }
function sameId(left,right){ const a=text(left),b=text(right); return !!a && !!b && a === b; }

function relevant(entity = {}, candidate = {}){
  if(!SUPPORTED_TYPES.has(entity.type) || !canUseForPickEvidence(entity)) return false;
  const home=candidate.homeTeam || candidate.home || candidate.fixture?.home;
  const away=candidate.awayTeam || candidate.away || candidate.fixture?.away;
  const competition=candidate.competition || candidate.league;
  if(['CLUB','TEAM'].includes(entity.type)) return matchesName(entity,home) || matchesName(entity,away);
  if(entity.type === 'COMPETITION') return matchesName(entity,competition);
  if(entity.type === 'MATCH'){
    if(sameId(entity.attributes?.fixtureId,candidate.fixtureId) || sameId(entity.attributes?.fixtureId,candidate.eventId)) return true;
    const entityHome=entity.attributes?.homeTeam;
    const entityAway=entity.attributes?.awayTeam;
    if(matchesName({ name:entityHome },home) && matchesName({ name:entityAway },away)) return true;
  }
  const relationIds=list(entity.relations).flatMap(relation => [relation?.entityId,relation?.targetId,relation?.id]).filter(Boolean);
  const candidateIds=unique([candidate.competitionId,candidate.homeTeamId,candidate.awayTeamId,candidate.fixtureId,candidate.eventId].map(text));
  if(relationIds.some(id => candidateIds.includes(text(id)))) return true;
  return [entity.attributes?.teamName,entity.attributes?.clubName,entity.attributes?.competitionName].some(value => matchesName({ name:value },home) || matchesName({ name:value },away) || matchesName({ name:value },competition));
}

export function buildPickLibraryEvidence(candidate = {}, snapshot = {}){
  const entities=list(snapshot.entities);
  const matched=entities.filter(entity => relevant(entity,candidate));
  const byType={};
  for(const entity of matched){
    if(!byType[entity.type]) byType[entity.type]=[];
    byType[entity.type].push({ id:entity.id,name:entity.name,type:entity.type,attributes:entity.attributes || {},validity:entity.validity || null,provenance:entity.provenance,verification:entity.verification });
  }
  const citations=matched.map(entity => ({ entityId:entity.id,sourceUrl:entity.provenance.sourceUrl,retrievedAt:entity.provenance.retrievedAt,licence:entity.provenance.licence }));
  return { model:'pick-library-evidence-v1',joined:matched.length > 0,snapshotGeneratedAt:snapshot.generatedAt || null,snapshotEntityCount:Number(snapshot.entityCount ?? entities.length),matchedEntityCount:matched.length,matchedTypes:Object.keys(byType).sort(),entitiesByType:byType,citations,blockers:matched.length ? [] : ['VERIFIED_LIBRARY_EVIDENCE_NOT_FOUND'],failClosed:true };
}

export async function loadPickLibraryEvidence(candidate = {}, env = {}){
  if(!env?.LIVE_KV?.get) return { model:'pick-library-evidence-v1',joined:false,matchedEntityCount:0,matchedTypes:[],entitiesByType:{},citations:[],blockers:['KNOWLEDGE_REGISTRY_KV_UNAVAILABLE'],failClosed:true };
  let raw=null;
  try{ raw=await env.LIVE_KV.get('betpro:knowledge:football:registry'); }catch(_){ raw=null; }
  if(!raw) return { model:'pick-library-evidence-v1',joined:false,matchedEntityCount:0,matchedTypes:[],entitiesByType:{},citations:[],blockers:['KNOWLEDGE_REGISTRY_SNAPSHOT_MISSING'],failClosed:true };
  try{ return buildPickLibraryEvidence(candidate,JSON.parse(raw)); }
  catch(error){ return { model:'pick-library-evidence-v1',joined:false,matchedEntityCount:0,matchedTypes:[],entitiesByType:{},citations:[],blockers:['KNOWLEDGE_REGISTRY_INVALID'],error:text(error?.message || error),failClosed:true }; }
}

export default { buildPickLibraryEvidence, loadPickLibraryEvidence };
