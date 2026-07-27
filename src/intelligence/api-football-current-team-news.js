import { requestApiFootballRows } from './api-football-backpressure.js';

const API_FOOTBALL_BASE_URL='https://v3.football.api-sports.io';
const DEFAULT_TIMEOUT_MS=5000;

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
  const base=text(env.BETPRO_API_FOOTBALL_BASE_URL)||API_FOOTBALL_BASE_URL;
  const fetchImpl=options.fetchImpl||fetch;
  const requestRows=options.requestRows||requestApiFootballRows;
  const timeout=timeoutMs(env);
  const verifiedAt=iso(options.now)||new Date().toISOString();
  try{
    const lineupRows=await fetchJson(`${base}/fixtures/lineups?fixture=${encodeURIComponent(fixtureId)}`,{apiKey,fetchImpl,timeout,requestRows});
    const lineups=lineupRows.map(lineupSummary);
    const completeLineups=lineups.filter(row=>row.team.name&&row.starters.length===11&&row.coach.name);
    if(completeLineups.length<2)return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE']};
    const injuryRows=await fetchJson(`${base}/injuries?fixture=${encodeURIComponent(fixtureId)}`,{apiKey,fetchImpl,timeout,requestRows});
    const injuries=injuryRows.map(injurySummary);
    const suspensions=injuryRows.filter(suspensionLike).map(injurySummary);
    const evidence={
      verified:true,
      verifiedAt,
      sources:[
        {provider:'API-Football',endpoint:'/fixtures/lineups',fixtureId,checkedAt:verifiedAt},
        {provider:'API-Football',endpoint:'/injuries',fixtureId,checkedAt:verifiedAt}
      ],
      lineups:{status:'VERIFIED',teams:completeLineups},
      absences:{status:'VERIFIED',checked:true,count:injuries.length,players:injuries},
      suspensions:{status:'VERIFIED',checked:true,count:suspensions.length,players:suspensions},
      rotations:{status:'VERIFIED',checkedFrom:'official_current_starting_xi_and_bench',teams:completeLineups.map(row=>({team:row.team,formation:row.formation,starters:row.starters,substitutes:row.substitutes}))},
      coachContext:{status:'VERIFIED',checkedFrom:'official_fixture_lineup',teams:completeLineups.map(row=>({team:row.team,coach:row.coach,formation:row.formation}))},
      unresolvedCriticalRisks:[]
    };
    return{ok:true,pick:attachEvidence(pick,evidence),evidence,reused:false,blockers:[]};
  }catch(error){
    return{ok:false,pick,evidence:null,reused:false,blockers:['CURRENT_TEAM_NEWS_SOURCE_FAILED'],error:text(error?.message||error)};
  }
}

export{validExistingEvidence,apiErrors,fixtureIdFromPick,existingEvidence,attachEvidence,lineupSummary,injurySummary,suspensionLike};
export default{enrichPickWithApiFootballCurrentTeamNews};
