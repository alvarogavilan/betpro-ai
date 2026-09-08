import backpressure from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';

const { requestApiFootballRows }=backpressure;
const LIVE_STATUSES=new Set(['1H','HT','2H','ET','BT','P','SUSP','INT','LIVE','IN_PROGRESS','IN-PLAY','IN_PLAY']);

function text(value){return String(value??'').trim();}
function finite(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function normalizeStatus(value){return text(value).toUpperCase().replace(/\s+/g,'_');}
function scorelineFromRow(row={}){const home=finite(row?.goals?.home),away=finite(row?.goals?.away);return home!==null&&away!==null?`${home}-${away}`:null;}
function fixtureDetailsFromRow(row={}){const venue=row?.fixture?.venue||{};return{country:text(row?.league?.country)||null,competition:text(row?.league?.name)||null,competitionId:finite(row?.league?.id),season:finite(row?.league?.season),round:text(row?.league?.round)||null,kickoffAt:text(row?.fixture?.date)||null,timezone:text(row?.fixture?.timezone)||null,venue:text(venue?.name)||null,city:text(venue?.city)||null,referee:text(row?.fixture?.referee)||null,liveStatus:text(row?.fixture?.status?.short)||null,statusLong:text(row?.fixture?.status?.long)||null};}

export async function revalidateLiveFixtureBeforeTelegram(env={},candidate={},options={}){
  const fixtureId=text(candidate?.fixtureId),key=apiKey(env),nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  if(!fixtureId)return{ok:false,aligned:false,reason:'LIVE_FIXTURE_ID_REQUIRED'};
  if(!key)return{ok:false,aligned:false,reason:'API_FOOTBALL_KEY_REQUIRED_FOR_PRE_SEND_REVALIDATION'};
  const requestRows=options.requestRows||requestApiFootballRows,fetchImpl=options.fetchImpl||fetch,base=resolveApiFootballBaseUrl(env),url=new URL('/fixtures',base);url.searchParams.set('id',fixtureId);
  try{
    const rows=await requestRows({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl,store:env.LIVE_KV,lane:'live'});
    const row=list(rows)[0];if(!row)return{ok:false,aligned:false,reason:'LIVE_FIXTURE_NOT_FOUND_ON_REVALIDATION'};
    const scoreline=scorelineFromRow(row),minute=finite(row?.fixture?.status?.elapsed),status=text(row?.fixture?.status?.short)||null,previousScoreline=text(candidate?.scoreline)||null;
    const scoreChanged=Boolean(previousScoreline&&scoreline&&previousScoreline!==scoreline);
    const stillLive=LIVE_STATUSES.has(normalizeStatus(status));
    return{ok:true,aligned:stillLive&&!scoreChanged,reason:!stillLive?'LIVE_FIXTURE_NO_LONGER_LIVE':scoreChanged?'LIVE_SCORE_CHANGED_RECOMPUTE_REQUIRED':null,fixtureId,checkedAt:new Date(nowMs).toISOString(),scoreline,previousScoreline,scoreChanged,minute,status,homeGoals:finite(row?.goals?.home),awayGoals:finite(row?.goals?.away),fixtureDetails:{...fixtureDetailsFromRow(row),source:'api-football-pre-send-revalidation',checkedAt:new Date(nowMs).toISOString()}};
  }catch(error){const message=text(error?.message||error);return{ok:false,aligned:false,reason:/429|rate.?limit|too many requests/i.test(message)?'LIVE_PRE_SEND_REVALIDATION_RATE_LIMITED':'LIVE_PRE_SEND_REVALIDATION_FAILED',error:message.slice(0,240)};}
}

export{LIVE_STATUSES,scorelineFromRow,fixtureDetailsFromRow};
export default{revalidateLiveFixtureBeforeTelegram};
