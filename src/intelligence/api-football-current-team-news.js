import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { ingestFixtureLineups, ingestFixtureInjuries, ingestTeamNews } from './private-football-warehouse.js';
import { getPlayerStreakContext } from './private-player-streak-context.js';
import { getPlayerCardAccumulationContext } from './private-player-card-accumulation-context.js';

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
function validExistingEvidence(value={},nowMs=Date.now()){
  const recheckAt=Date.parse(value?.lineupRecheckAt||'');
  const stillInsideConditionalValidity=!Number.isFinite(recheckAt)||nowMs<recheckAt;
  return value?.verified===true&&stillInsideConditionalValidity&&iso(value.verifiedAt)&&list(value.sources).length>0&&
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
// lane:'prematch' -- enrichPickWithApiFootballCurrentTeamNews (this module's only exported entry
// point) is called exclusively from cached-prematch-review-followup.js. LIVE fixtures use the
// separate live-fixture-team-context.js module (its own lane:'live'), never this one.
async function fetchJson(url,{apiKey,fetchImpl=fetch,timeout=DEFAULT_TIMEOUT_MS,requestRows=requestApiFootballRows,store=null,lane='prematch'}={}){
  const timedFetch=async(requestUrl,init={})=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeout);
    try{return await fetchImpl(requestUrl,{...init,signal:controller.signal});}
    finally{clearTimeout(timer);}
  };
  return requestRows({url,headers:{accept:'application/json','x-apisports-key':apiKey},fetchImpl:timedFetch,store,lane});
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
function existingEvidence(pick={}){return object(pick?.dossier?.evidence?.currentTeamNews||pick?.dossier?.currentTeamNewsEvidence||pick?.source?.opportunity?.currentTeamNewsEvidence);}
function kickoffMs(pick={}){const parsed=Date.parse(pick?.fixture?.kickoff||pick?.dossier?.evidenceJoin?.kickoff||'');return Number.isFinite(parsed)?parsed:null;}
function withinLineupPublicationWindow(pick={},nowMs=Date.now()){const kickoff=kickoffMs(pick);return kickoff!==null&&kickoff-nowMs<=LINEUP_PUBLICATION_WINDOW_MS;}
function teamName(row={}){return text(row?.team?.name||row?.team?.team_name);}
function starters(row={}){return list(row?.startXI||row?.start_xi).map(item=>object(item?.player||item)).filter(player=>text(player.id||player.name));}
function substitutes(row={}){return list(row?.substitutes).map(item=>object(item?.player||item)).filter(player=>text(player.id||player.name));}
function coach(row={}){return object(row?.coach);}
function lineupSummary(row={}){return{team:{id:row?.team?.id??null,name:teamName(row)},formation:text(row?.formation)||null,coach:{id:coach(row).id??null,name:text(coach(row).name)||null},starters:starters(row).map(player=>({id:player.id??null,name:text(player.name),number:player.number??null,position:text(player.pos||player.position)||null})),substitutes:substitutes(row).map(player=>({id:player.id??null,name:text(player.name),number:player.number??null,position:text(player.pos||player.position)||null}))};}
function injurySummary(row={}){const player=object(row.player),team=object(row.team),fixture=object(row.fixture);return{playerId:player.id??null,playerName:text(player.name)||null,teamId:team.id??null,teamName:text(team.name)||null,type:text(player.type||row.type)||null,reason:text(player.reason||row.reason)||null,fixtureId:fixture.id??null};}
function suspensionLike(row={}){return /suspend|suspensi[oó]n|red card|yellow card/i.test(`${text(row?.player?.type||row?.type)} ${text(row?.player?.reason||row?.reason)}`);}
// Real starting-XI player identity is only known once official lineups actually publish (the
// same ~60-75 minute pre-kickoff window this module already gates on) -- so this is the correct
// zero-extra-API-cost integration point for real player-streak evidence, NOT
// intelligence-evidence-join.js's own earlier fixture-resolution fan-out (which runs well before
// any lineup exists and has no real player IDs to look up yet). Every streak lookup here is a
// pure KV read (getPlayerStreakContext never calls a provider) over data the (fixed) detail lane
// already ingested for free.
//
// cardAccumulation is a separate, deliberately softer signal attached alongside streak: a real
// informational count of this starter's own real accumulated yellow/red cards (see
// private-player-card-accumulation-context.js), explicitly NEVER a suspension prediction -- this
// codebase has no verified source for any competition's real suspension threshold/carryover
// rules. A real, provider-confirmed suspension (from this same module's own suspensionLike()
// /injuries detection above) is a distinct, stronger signal this does not duplicate or override.
async function attachPlayerStreaks(env,completeLineups,{matches=5}={}){
  return Promise.all(list(completeLineups).map(async row=>({
    team:row.team,
    starters:await Promise.all(list(row.starters).map(async player=>({
      playerId:player.id??null,
      name:player.name||null,
      streak:player.id?await getPlayerStreakContext(env,player.id,{matches}):{model:'private-player-streak-context-v1',available:false,reason:'PLAYER_ID_MISSING'},
      cardAccumulation:player.id?await getPlayerCardAccumulationContext(env,player.id):{model:'private-player-card-accumulation-context-v1',available:false,reason:'PLAYER_ID_MISSING'}
    })))
  })));
}
function attachEvidence(pick={},evidence){const dossier=object(pick.dossier),dossierEvidence=object(dossier.evidence),source=object(pick.source),opportunity=object(source.opportunity);return{...pick,dossier:{...dossier,evidence:{...dossierEvidence,currentTeamNews:evidence},currentTeamNewsEvidence:evidence},source:{...source,opportunity:{...opportunity,currentTeamNewsEvidence:evidence}}};}
async function archiveVerifiedTeamContext(env,fixtureId,evidence={}){
  if(!fixtureId||!evidence?.verified)return;
  const lineups=list(evidence?.lineups?.teams),injuries=list(evidence?.absences?.players),meta={source:'api-football-current-team-news',fetchedAt:evidence.verifiedAt};
  const tasks=[ingestFixtureLineups(env,fixtureId,lineups,meta),ingestFixtureInjuries(env,fixtureId,injuries,meta)];
  const teamIds=[...new Set([...lineups.map(row=>row?.team?.id),...injuries.map(row=>row?.teamId)].filter(value=>value!==null&&value!==undefined).map(String))];
  for(const teamId of teamIds){
    const teamLineup=lineups.find(row=>String(row?.team?.id)===teamId)||null,teamInjuries=injuries.filter(row=>String(row?.teamId)===teamId);
    tasks.push(ingestTeamNews(env,teamId,[{id:`team-context:${fixtureId}:${evidence.verifiedAt}:${teamId}`,kind:'verified_team_context',fixtureId,verifiedAt:evidence.verifiedAt,verificationScope:evidence.verificationScope,formation:teamLineup?.formation||null,coach:teamLineup?.coach||null,starters:teamLineup?.starters||[],substitutes:teamLineup?.substitutes||[],absences:teamInjuries,suspensions:list(evidence?.suspensions?.players).filter(row=>String(row?.teamId)===teamId),sources:list(evidence.sources)}],meta));
  }
  await Promise.allSettled(tasks);
}

export async function enrichPickWithApiFootballCurrentTeamNews(env={},pick={},options={}){
  const parsedNow=Date.parse(options.now||'');const nowMs=Number.isFinite(parsedNow)?parsedNow:Date.now();const existing=existingEvidence(pick);
  if(validExistingEvidence(existing,nowMs))return{ok:true,pick,evidence:existing,reused:true,blockers:[]};
  const fixtureId=fixtureIdFromPick(pick),apiKey=text(env.BETPRO_API_FOOTBALL_KEY);
  if(!fixtureId)return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_FIXTURE_ID_REQUIRED']};
  if(!apiKey)return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_API_FOOTBALL_KEY_REQUIRED']};
  const base=resolveApiFootballBaseUrl(env,text(env.BETPRO_API_FOOTBALL_BASE_URL)||API_FOOTBALL_BASE_URL),fetchImpl=options.fetchImpl||fetch,requestRows=options.requestRows||requestApiFootballRows,timeout=timeoutMs(env),store=env?.LIVE_KV,verifiedAt=new Date(nowMs).toISOString(),sources=[];
  let lineupsResult;
  try{const lineupRows=await fetchJson(`${base}/fixtures/lineups?fixture=${encodeURIComponent(fixtureId)}`,{apiKey,fetchImpl,timeout,requestRows,store});sources.push({provider:'API-Football',endpoint:'/fixtures/lineups',fixtureId,checkedAt:verifiedAt});const lineups=lineupRows.map(lineupSummary),completeLineups=lineups.filter(row=>row.team.name&&row.starters.length===11&&row.coach.name);lineupsResult={completeLineups,error:null};}catch(error){lineupsResult={completeLineups:[],error:text(error?.message||error)};}
  let injuriesResult;
  try{const injuryRows=await fetchJson(`${base}/injuries?fixture=${encodeURIComponent(fixtureId)}`,{apiKey,fetchImpl,timeout,requestRows,store});sources.push({provider:'API-Football',endpoint:'/injuries',fixtureId,checkedAt:verifiedAt});injuriesResult={injuries:injuryRows.map(injurySummary),suspensions:injuryRows.filter(suspensionLike).map(injurySummary),error:null};}catch(error){injuriesResult={injuries:[],suspensions:[],error:text(error?.message||error)};}
  if(lineupsResult.error&&injuriesResult.error)return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_SOURCE_FAILED'],error:`lineups: ${lineupsResult.error} | injuries: ${injuriesResult.error}`};
  const {completeLineups}=lineupsResult,lineupsComplete=completeLineups.length>=2,playerStreaks=lineupsComplete?await attachPlayerStreaks(env,completeLineups):null,lineupsPending=!lineupsComplete&&!lineupsResult.error&&!withinLineupPublicationWindow(pick,nowMs),lineupStatus=lineupsComplete?'VERIFIED':lineupsPending?'NOT_APPLICABLE':lineupsResult.error?'SOURCE_FAILED':'UNAVAILABLE',absencesVerified=!injuriesResult.error,preLineupVerified=lineupsPending&&absencesVerified,verified=(lineupsComplete&&absencesVerified)||preLineupVerified,kickoff=kickoffMs(pick),lineupRecheckAt=lineupsPending&&kickoff!==null?new Date(kickoff-LINEUP_PUBLICATION_WINDOW_MS).toISOString():null,conclusion=lineupsComplete&&absencesVerified?'NO_RELEVANT_VERIFIED_TEAM_NEWS':preLineupVerified?'NOT_YET_VERIFIABLE_PENDING_KICKOFF_WINDOW':'CURRENT_TEAM_NEWS_NOT_VERIFIED',pendingReason=lineupsPending?'official_lineups_not_publishable_yet':lineupsResult.error||'incomplete_official_lineups';
  const evidence={verified,conclusion,verificationScope:preLineupVerified?'ABSENCES_AND_SUSPENSIONS_PRE_LINEUP_WINDOW':'FULL_TEAM_NEWS',verifiedAt,lineupRecheckAt,sources,lineups:lineupsComplete?{status:'VERIFIED',teams:completeLineups}:{status:lineupStatus,teams:[],reason:pendingReason,earliestExpectedAt:lineupRecheckAt},absences:absencesVerified?{status:'VERIFIED',checked:true,count:injuriesResult.injuries.length,players:injuriesResult.injuries}:{status:'SOURCE_FAILED',checked:false,count:0,players:[]},suspensions:absencesVerified?{status:'VERIFIED',checked:true,count:injuriesResult.suspensions.length,players:injuriesResult.suspensions}:{status:'SOURCE_FAILED',checked:false,count:0,players:[]},rotations:lineupsComplete?{status:'VERIFIED',checkedFrom:'official_current_starting_xi_and_bench',teams:completeLineups.map(row=>({team:row.team,formation:row.formation,starters:row.starters,substitutes:row.substitutes}))}:lineupsPending?{status:'NOT_APPLICABLE',reason:'official_lineups_not_publishable_yet',recheckAt:lineupRecheckAt,teams:[]}:{status:lineupStatus,teams:[]},coachContext:lineupsComplete?{status:'VERIFIED',checkedFrom:'official_fixture_lineup',teams:completeLineups.map(row=>({team:row.team,coach:row.coach,formation:row.formation}))}:lineupsPending?{status:'NOT_APPLICABLE',reason:'official_lineups_not_publishable_yet',recheckAt:lineupRecheckAt,teams:[]}:{status:lineupStatus,teams:[]},playerStreaks:lineupsComplete?{status:'VERIFIED',checkedFrom:'real_ingested_fixture_player_statistics',teams:playerStreaks}:{status:'NOT_APPLICABLE',reason:'no_official_starting_lineup_yet',teams:[]},unresolvedCriticalRisks:[]};
  if(evidence.verified){await archiveVerifiedTeamContext(env,fixtureId,evidence);return{ok:true,pick:attachEvidence(pick,evidence),evidence,reused:false,blockers:[]};}
  const blockers=[];if(!absencesVerified)blockers.push('CURRENT_TEAM_NEWS_ABSENCES_SOURCE_FAILED');if(!lineupsComplete){if(lineupStatus==='SOURCE_FAILED')blockers.push('CURRENT_TEAM_NEWS_LINEUPS_SOURCE_FAILED');else if(lineupStatus==='UNAVAILABLE')blockers.push('CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE');}
  return{ok:false,pick:attachEvidence(pick,evidence),evidence,reused:false,blockers};
}

export{validExistingEvidence,apiErrors,fixtureIdFromPick,existingEvidence,attachEvidence,lineupSummary,injurySummary,suspensionLike,kickoffMs,withinLineupPublicationWindow,archiveVerifiedTeamContext,attachPlayerStreaks,LINEUP_PUBLICATION_WINDOW_MS};
export default{enrichPickWithApiFootballCurrentTeamNews};
