import {
  persistBet365MultisportRawPayload,
  readBet365MultisportMirrorIndex,
  readBet365MultisportMirrorStatus,
  writeBet365MultisportMirrorStatus
} from '../ingestion/bet365-multisport-raw-mirror.js';

const BASE_URL='https://api.odds-api.io/v3';
const SPORT='table-tennis';
const MAX_MULTI_EVENT_IDS=10;
const DEFAULT_LIMIT=10;
const MAX_LIMIT=20;
const text=value=>String(value??'').trim();
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function boundedLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_LIMIT,n)):DEFAULT_LIMIT;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
function identity(row={}){return{id:text(row.id||row.eventId),sport:SPORT,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam),awayTeam:text(row.away||row.awayTeam),startsAt:row.date||row.startsAt||null,status:text(row.status)||'live'};}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}

async function runBet365TableTennisLiveMirror(env={},options={}){
  const apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString(),limit=boundedLimit(options.limit);
  if(!apiKey){const status={schemaVersion:1,sport:SPORT,mode:'LIVE',at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0,rawMarketNames:[]};await writeBet365MultisportMirrorStatus(env,SPORT,status).catch(()=>false);return status;}
  let events=[];const failures=[];let oddsBatchRequests=0,eventsPersisted=0,totalMarketsPersisted=0;const rawMarketNames=new Set(),eventSummaries=[];
  try{const body=await jsonRequest(apiUrl('/events',{apiKey,sport:SPORT,status:'live',bookmaker:'Bet365',limit}),fetchImpl);events=(Array.isArray(body)?body:[]).map(identity).filter(row=>row.id);}catch(error){failures.push({stage:'events',reason:text(error?.message||error)});}
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    try{
      oddsBatchRequests++;
      const body=await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl);
      const identities=new Map(batch.map(row=>[row.id,row]));
      for(const payload of Array.isArray(body)?body:[]){
        const eventId=text(payload?.id||payload?.eventId);if(!eventId)continue;
        const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport:SPORT},identities.get(eventId)||{sport:SPORT,status:'live'},nowMs);
        eventsPersisted++;totalMarketsPersisted+=Number(persisted?.marketCount)||0;
        for(const name of Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[])if(text(name))rawMarketNames.add(text(name));
        eventSummaries.push({eventId,competition:identities.get(eventId)?.competition||null,homeTeam:identities.get(eventId)?.homeTeam||null,awayTeam:identities.get(eventId)?.awayTeam||null,marketCount:Number(persisted?.marketCount)||0,rawMarketNames:Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[]});
      }
    }catch(error){failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:text(error?.message||error)});if(Number(error?.status)===429)break;}
  }
  const index=await readBet365MultisportMirrorIndex(env,SPORT);
  const status={schemaVersion:1,sport:SPORT,mode:'LIVE',at,ok:failures.length===0,eventsDiscovered:events.length,oddsBatchRequests,eventsPersisted,totalMarketsPersisted,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,rawMarketNames:[...rawMarketNames].sort(),eventSummaries,failures};
  await writeBet365MultisportMirrorStatus(env,SPORT,status).catch(()=>false);return status;
}
async function readBet365TableTennisLiveMirrorStatus(env={}){return readBet365MultisportMirrorStatus(env,SPORT);}
export{BASE_URL,SPORT,DEFAULT_LIMIT,MAX_LIMIT,boundedLimit,runBet365TableTennisLiveMirror,readBet365TableTennisLiveMirrorStatus};
export default{runBet365TableTennisLiveMirror,readBet365TableTennisLiveMirrorStatus};
