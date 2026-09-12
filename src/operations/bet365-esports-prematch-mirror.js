import {
  persistBet365MultisportRawPayload,
  readBet365MultisportMirrorIndex,
  readBet365MultisportMirrorStatus,
  writeBet365MultisportMirrorStatus
} from '../ingestion/bet365-multisport-raw-mirror.js';

const BASE_URL='https://api.odds-api.io/v3';
const SPORT='esports';
const MODE='PREMATCH';
const MAX_MULTI_EVENT_IDS=10;
const DEFAULT_LIMIT=30;
const MAX_LIMIT=50;
const DEFAULT_HORIZON_HOURS=24;
const MAX_HORIZON_HOURS=48;
const text=value=>String(value??'').trim();
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function boundedLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_LIMIT,n)):DEFAULT_LIMIT;}
function boundedHorizonHours(value){const n=Number(value);return Number.isFinite(n)?Math.max(1,Math.min(MAX_HORIZON_HOURS,n)):DEFAULT_HORIZON_HOURS;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
function participantId(row={},side='home'){const raw=side==='home'?(row.homeId??row.home_id??row?.home?.id??row?.participants?.find?.(p=>['home','1','player1','team1'].includes(text(p?.side??p?.position??p?.type).toLowerCase()))?.id):(row.awayId??row.away_id??row?.away?.id??row?.participants?.find?.(p=>['away','2','player2','team2'].includes(text(p?.side??p?.position??p?.type).toLowerCase()))?.id);return text(raw)||null;}
function identity(row={}){return{id:text(row.id||row.eventId),sport:SPORT,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam),awayTeam:text(row.away||row.awayTeam),homeId:participantId(row,'home'),awayId:participantId(row,'away'),startsAt:row.date||row.startsAt||null,status:text(row.status)||'prematch'};}
function isPrematch(row={},nowMs=Date.now(),horizonMs=DEFAULT_HORIZON_HOURS*3600_000){const status=text(row.status).toLowerCase();if(status==='live')return false;const startsMs=Date.parse(row.date||row.startsAt||'');return Number.isFinite(startsMs)&&startsMs>=nowMs&&startsMs<=nowMs+horizonMs;}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}

async function runBet365EsportsPrematchMirror(env={},options={}){
  const apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString(),limit=boundedLimit(options.limit),horizonHours=boundedHorizonHours(options.horizonHours),horizonMs=horizonHours*3600_000;
  if(!apiKey){const status={schemaVersion:2,sport:SPORT,mode:MODE,at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',horizonHours,eventsDiscovered:0,eventsEligible:0,eventsPersisted:0,totalMarketsPersisted:0,rawMarketNames:[]};await writeBet365MultisportMirrorStatus(env,`${SPORT}:prematch`,status).catch(()=>false);return status;}
  let discovered=[];const failures=[];let oddsBatchRequests=0,eventsPersisted=0,totalMarketsPersisted=0;const rawMarketNames=new Set(),eventSummaries=[];
  try{const body=await jsonRequest(apiUrl('/events',{apiKey,sport:SPORT,bookmaker:'Bet365',limit}),fetchImpl);discovered=Array.isArray(body)?body:Array.isArray(body?.events)?body.events:[];}catch(error){failures.push({stage:'events',reason:text(error?.message||error)});}
  const events=discovered.filter(row=>isPrematch(row,nowMs,horizonMs)).map(identity).filter(row=>row.id).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    try{
      oddsBatchRequests++;
      const body=await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl);
      const identities=new Map(batch.map(row=>[row.id,row]));
      for(const payload of Array.isArray(body)?body:[]){
        const eventId=text(payload?.id||payload?.eventId);if(!eventId)continue;
        const info=identities.get(eventId)||{sport:SPORT,status:'prematch'};
        const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport:SPORT},info,nowMs);
        eventsPersisted++;totalMarketsPersisted+=Number(persisted?.marketCount)||0;
        for(const name of Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[])if(text(name))rawMarketNames.add(text(name));
        eventSummaries.push({eventId,competition:info.competition||null,homeTeam:info.homeTeam||null,awayTeam:info.awayTeam||null,homeId:info.homeId||persisted?.homeId||null,awayId:info.awayId||persisted?.awayId||null,startsAt:info.startsAt||null,marketCount:Number(persisted?.marketCount)||0,rawMarketNames:Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[]});
      }
    }catch(error){failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:text(error?.message||error)});if(Number(error?.status)===429)break;}
  }
  const index=await readBet365MultisportMirrorIndex(env,SPORT);
  const status={schemaVersion:2,sport:SPORT,mode:MODE,at,ok:failures.length===0,horizonHours,eventsDiscovered:discovered.length,eventsEligible:events.length,eventsWithParticipantIds:events.filter(row=>row.homeId&&row.awayId).length,oddsBatchRequests,eventsPersisted,totalMarketsPersisted,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,rawMarketNames:[...rawMarketNames].sort(),eventSummaries,failures,pickGenerationEnabled:false,reasonIfNoPicks:'DISCOVERY_ONLY_UNTIL_GAME_SPECIFIC_HISTORY_CALIBRATION_SETTLEMENT_AND_HOLDOUT'};
  await writeBet365MultisportMirrorStatus(env,`${SPORT}:prematch`,status).catch(()=>false);return status;
}
async function readBet365EsportsPrematchMirrorStatus(env={}){return readBet365MultisportMirrorStatus(env,`${SPORT}:prematch`);}
export{BASE_URL,SPORT,MODE,DEFAULT_LIMIT,MAX_LIMIT,DEFAULT_HORIZON_HOURS,MAX_HORIZON_HOURS,boundedLimit,boundedHorizonHours,participantId,identity,isPrematch,runBet365EsportsPrematchMirror,readBet365EsportsPrematchMirrorStatus};
export default{runBet365EsportsPrematchMirror,readBet365EsportsPrematchMirrorStatus};
