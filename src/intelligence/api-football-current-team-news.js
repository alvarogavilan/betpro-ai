import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';

const API_FOOTBALL_BASE_URL='https://v3.football.api-sports.io';
const DEFAULT_TIMEOUT_MS=5000;
// Official starting lineups are only published by competitions ~60-75 minutes
// before kickoff -- their absence outside that window is normal, not a
// verification failure. Absences/suspensions reporting has no such gate and
// can be checked at any point in the prematch window.
const LINEUP_PUBLICATION_WINDOW_MS=90*60*1000;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function iso(value){const parsed=Date.parse(value||'');return Number.isFinite(parsed)?new Date(parsed).toISOString():null;}
function validExistingEvidence(value={}){
  return value?.verified===true&&iso(value.verifiedAt)&&list(value.sources).length>0&&
    ['lineups','absences','suspensions','rotations','coachContext'].every(field=>['VERIFIED','NOT_APPLICABLE'].includes(text(value?.[field]?.status).toUpperCase()))&&
    list(value.unresolvedCriticalRisks).length===0;
}
function apiErrors(payload={}){
  const errors=payload?.errors;
  if(!errors)return'';
  if(typeof errors==='string')return text(errors);
  if(Array.isArray(errors))return errors.map(text).filter(Boolean).join(' | ');
  if(typeof errors==='object')return Object.values(errors).flat().map(text).filter(Boolean).join(' | ');
  return'';
}
function timeoutMs(env={}){const value=Number(env.BETPRO_FEED_TIMEOUT_MS||DEFAULT_TIMEOUT_MS);return Number.isFinite(value)&&value>0?value:DEFAULT_TIMEOUT_MS;}
// Routes through the shared API-Football backpressure queue (api-football-backpressure.js) so
// these lineups/injuries requests are paced and rate-limit-aware alongside every other real
// API-Football consumer (LIVE fixtures/statistics), instead of firing as untracked direct fetches
// that the shared queue has no visibility into.
async function fetchJson(url,{apiKey,fetchImpl=fetch,timeout=DEFAULT_TIMEOUT_MS,requestRows=requestApiFootballRows}={}){
  const timedFetch=async(requestUrl,init={})=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeout);
    try{return await fetchImpl(requestUrl,{...init,signal:controller.signal});}
    finally{clearTimeout(timer);}
  };
  return requestRows({url,headers:{accept:'application/json','x-apisports-key':apiKey},fetchImpl:timedFetch});
}
function fixtureIdFromPick(pick={}){
  const opportunity=object(pick?.source?.opportunity);
  return text(
    pick?.dossier?.evidenceJoin?.fixtureId||
    pick?.dossier?.evidence?.historical?.fixtureId||
    pick?.dossier?.evidence?.sporting?.fixtureId||
    opportunity?.historicalContext?.fixtureId||
    opportunity?.sportingAnalysis?.fixtureId||
    opportunity?.intelligenceEvidence?.fixtureId||
    pick.eventId||pick?.dossier?.eventId||opportunity?.eventId||pick?.fixture?.id
  );
}
function existingEvidence(pick={}){
  return object(pick?.dossier?.evidence?.currentTeamNews||pick?.dossier?.currentTeamNewsEvidence||pick?.source?.opportunity?.currentTeamNewsEvidence);
}
function kickoffMs(pick={}){
  const parsed=Date.parse(pick?.fixture?.kickoff||pick?.dossier?.evidenceJoin?.kickoff||'');
  return Number.isFinite(parsed)?parsed:null;
}
function withinLineupPublicationWindow(pick={},nowMs=Date.now()){
  const kickoff=kickoffMs(pick);
  return kickoff!==null&&kickoff-nowMs<=LINEUP_PUBLICATION_WINDOW_MS;
}
function teamName(row={}){return text(row?.team?.name||row?.team?.team_name);}
function starters(row={}){return list(row?.startXI||row?.start_xi).map(item=>object(item?.player||item)).filter(player=>text(player.id||player.name));}
function substitutes(row={}){return list(row?.substitutes).map(item=>object(item?.player||item)).filter(player=>text(player.id||player.name));}
function coach(row={}){return object(row?.coach);}
function lineupSummary(row={}){
  return{
    team:{id:row?.team?.id??null,name:teamName(row)},
    formation:text(row?.formation)||null,
    coach:{id:coach(row).id??null,name:text(coach(row).name)||null},
    starters:starters(row).map(player=>({id:player.id??null,name:text(player.name),number:player.number??null,position:text(player.pos||player.position)||null})),
    substitutes:substitutes(row).map(player=>({id:player.id??null,name:text(player.name),number:player.number??null,position:text(player.pos||player.position)||null}))
  };
}
function injurySummary(row={}){
  const player=object(row.player),team=object(row.team),fixture=object(row.fixture);
  return{playerId:player.id??null,playerName:text(player.name)||null,teamId:team.id??null,teamName:text(team.name)||null,type:text(player.type||row.type)||null,reason:text(player.reason||row.reason)||null,fixtureId:fixture.id??null};
}
function suspensionLike(row={}){return /suspend|suspensi[oó]n|red card|yellow card/i.test(`${text(row?.player?.type||row?.type)} ${text(row?.player?.reason||row?.reason)}`);}
function attachEvidence(pick={},evidence){
  const dossier=object(pick.dossier),dossierEvidence=object(dossier.evidence),source=object(pick.source),opportunity=object(source.opportunity);
  return{
    ...pick,
    dossier:{...dossier,evidence:{...dossierEvidence,currentTeamNews:evidence},currentTeamNewsEvidence:evidence},
    source:{...source,opportunity:{...opportunity,currentTeamNewsEvidence:evidence}}
  };
}

export async function enrichPickWithApiFootballCurrentTeamNews(env={},pick={},options={}){
  const existing=existingEvidence(pick);
  if(validExistingEvidence(existing))return{ok:true,pick,evidence:existing,reused:true,blockers:[]};
  const fixtureId=fixtureIdFromPick(pick);
  const apiKey=text(env.BETPRO_API_FOOTBALL_KEY);
  if(!fixtureId)return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_FIXTURE_ID_REQUIRED']};
  if(!apiKey)return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_API_FOOTBALL_KEY_REQUIRED']};
  // 2026-08-09 (issue #837, CEO architectural directive): BETPRO_API_FOOTBALL_PROXY_BASE_URL is
  // the one, unified control the CEO configures to route every real API-Football consumer
  // through a dedicated fixed egress IP -- it always wins when set; this file's existing
  // BETPRO_API_FOOTBALL_BASE_URL override keeps working unchanged as a fallback.
  const base=resolveApiFootballBaseUrl(env,text(env.BETPRO_API_FOOTBALL_BASE_URL)||API_FOOTBALL_BASE_URL);
  const fetchImpl=options.fetchImpl||fetch;
  const requestRows=options.requestRows||requestApiFootballRows;
  const timeout=timeoutMs(env);
  const verifiedAt=iso(options.now)||new Date().toISOString();
  // Lineups and injuries/suspensions are queried and evaluated independently:
  // official lineups genuinely do not exist yet outside LINEUP_PUBLICATION_WINDOW_MS
  // of kickoff (a real-world publication timing constraint, not a technical
  // failure), while injuries/suspensions reporting has no such gate. Discarding
  // the injuries result whenever lineups are merely early would conflate "not
  // yet verifiable" with "verification failed" and waste a real, obtainable
  // check every single cycle.
  const sources=[];
  let lineupsResult;
  try{
    const lineupRows=await fetchJson(`${base}/fixtures/lineups?fixture=${encodeURIComponent(fixtureId)}`,{apiKey,fetchImpl,timeout,requestRows});
    sources.push({provider:'API-Football',endpoint:'/fixtures/lineups',fixtureId,checkedAt:verifiedAt});
    const lineups=lineupRows.map(lineupSummary);
    const completeLineups=lineups.filter(row=>row.team.name&&row.starters.length===11&&row.coach.name);
    lineupsResult={completeLineups,error:null};
  }catch(error){
    lineupsResult={completeLineups:[],error:text(error?.message||error)};
  }
  let injuriesResult;
  try{
    const injuryRows=await fetchJson(`${base}/injuries?fixture=${encodeURIComponent(fixtureId)}`,{apiKey,fetchImpl,timeout,requestRows});
    sources.push({provider:'API-Football',endpoint:'/injuries',fixtureId,checkedAt:verifiedAt});
    injuriesResult={injuries:injuryRows.map(injurySummary),suspensions:injuryRows.filter(suspensionLike).map(injurySummary),error:null};
  }catch(error){
    injuriesResult={injuries:[],suspensions:[],error:text(error?.message||error)};
  }
  if(lineupsResult.error&&injuriesResult.error){
    return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_SOURCE_FAILED'],error:`lineups: ${lineupsResult.error} | injuries: ${injuriesResult.error}`};
  }
  const {completeLineups}=lineupsResult,lineupsComplete=completeLineups.length>=2;
  const lineupsPending=!lineupsComplete&&!lineupsResult.error&&!withinLineupPublicationWindow(pick,Date.parse(verifiedAt));
  const lineupStatus=lineupsComplete?'VERIFIED':lineupsPending?'PENDING_OFFICIAL_LINEUPS':lineupsResult.error?'SOURCE_FAILED':'UNAVAILABLE';
  const absencesVerified=!injuriesResult.error;
  const verified=lineupsComplete&&absencesVerified;
  // A demonstrable, explicit conclusion so "no relevant news found" (sources
  // reached, nothing to report) is never confused with "could not verify"
  // (source unreachable) or "not yet verifiable" (lineups not published yet).
  const conclusion=verified?'NO_RELEVANT_VERIFIED_TEAM_NEWS':lineupsPending&&absencesVerified?'NOT_YET_VERIFIABLE_PENDING_KICKOFF_WINDOW':'CURRENT_TEAM_NEWS_NOT_VERIFIED';
  const evidence={
    verified,
    conclusion,
    verifiedAt,
    sources,
    lineups:lineupsComplete?{status:'VERIFIED',teams:completeLineups}:{status:lineupStatus,teams:[],reason:lineupsPending?'lineups_not_yet_published':lineupsResult.error||'incomplete_official_lineups',earliestExpectedAt:lineupsPending?new Date((kickoffMs(pick)||0)-LINEUP_PUBLICATION_WINDOW_MS).toISOString():null},
    absences:absencesVerified?{status:'VERIFIED',checked:true,count:injuriesResult.injuries.length,players:injuriesResult.injuries}:{status:'SOURCE_FAILED',checked:false,count:0,players:[]},
    suspensions:absencesVerified?{status:'VERIFIED',checked:true,count:injuriesResult.suspensions.length,players:injuriesResult.suspensions}:{status:'SOURCE_FAILED',checked:false,count:0,players:[]},
    rotations:lineupsComplete?{status:'VERIFIED',checkedFrom:'official_current_starting_xi_and_bench',teams:completeLineups.map(row=>({team:row.team,formation:row.formation,starters:row.starters,substitutes:row.substitutes}))}:{status:lineupStatus,teams:[]},
    coachContext:lineupsComplete?{status:'VERIFIED',checkedFrom:'official_fixture_lineup',teams:completeLineups.map(row=>({team:row.team,coach:row.coach,formation:row.formation}))}:{status:lineupStatus,teams:[]},
    unresolvedCriticalRisks:[]
  };
  if(evidence.verified)return{ok:true,pick:attachEvidence(pick,evidence),evidence,reused:false,blockers:[]};
  const blockers=[];
  if(!absencesVerified)blockers.push('CURRENT_TEAM_NEWS_ABSENCES_SOURCE_FAILED');
  if(!lineupsComplete){
    if(lineupStatus==='SOURCE_FAILED')blockers.push('CURRENT_TEAM_NEWS_LINEUPS_SOURCE_FAILED');
    else if(lineupStatus==='PENDING_OFFICIAL_LINEUPS')blockers.push('CURRENT_TEAM_NEWS_LINEUPS_PENDING_KICKOFF_WINDOW');
    else blockers.push('CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE');
  }
  return{ok:false,pick:attachEvidence(pick,evidence),evidence,reused:false,blockers};
}

export{validExistingEvidence,apiErrors,fixtureIdFromPick,existingEvidence,attachEvidence,lineupSummary,injurySummary,suspensionLike,kickoffMs,withinLineupPublicationWindow,LINEUP_PUBLICATION_WINDOW_MS};
export default{enrichPickWithApiFootballCurrentTeamNews};
