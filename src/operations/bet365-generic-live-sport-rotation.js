import {
  persistBet365MultisportRawPayload,
  readBet365MultisportMirrorIndex,
  writeBet365MultisportMirrorStatus
} from '../ingestion/bet365-multisport-raw-mirror.js';

const BASE_URL='https://api.odds-api.io/v3';
const MAX_MULTI_EVENT_IDS=10;
const DEFAULT_LIMIT=10;
const MAX_LIMIT=20;
const EXCLUDED=new Set(['football','esports','table-tennis','table_tennis']);
const PRIORITY=[
  'basketball','tennis','baseball','cricket','ice-hockey','hockey','volleyball','handball',
  'darts','mma','boxing','american-football','badminton','rugby','snooker','golf','motorsport'
];
const text=v=>String(v??'').trim();
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
function boundedLimit(value){const n=Math.floor(Number(value));return Number.isFinite(n)?Math.max(1,Math.min(MAX_LIMIT,n)):DEFAULT_LIMIT;}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')url.searchParams.set(k,v);return url.toString();}
function chunks(rows,size){const out=[];for(let i=0;i<rows.length;i+=size)out.push(rows.slice(i,i+size));return out;}
async function jsonRequest(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await response.json();}catch{}if(!response?.ok){const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`);error.status=Number(response?.status)||null;throw error;}return body;}
function normalizeSportRows(body){return(Array.isArray(body)?body:[]).map(row=>({name:text(row?.name),slug:text(row?.slug).toLowerCase()})).filter(row=>row.slug&&!EXCLUDED.has(row.slug));}
function rankSports(rows=[]){const weight=new Map(PRIORITY.map((slug,index)=>[slug,index]));return[...rows].sort((a,b)=>(weight.has(a.slug)?weight.get(a.slug):999)-(weight.has(b.slug)?weight.get(b.slug):999)||a.slug.localeCompare(b.slug));}
function chooseSport(rows=[],nowMs=Date.now()){const ranked=rankSports(rows);if(!ranked.length)return null;const bucket=Math.floor(Number(nowMs)/60000);return ranked[bucket%ranked.length];}
function identity(row={},sport=''){return{id:text(row.id||row.eventId),sport,competition:text(row?.league?.name||row?.league||row?.competition),homeTeam:text(row.home||row.homeTeam),awayTeam:text(row.away||row.awayTeam),startsAt:row.date||row.startsAt||null,status:text(row.status)||'live'};}

async function runBet365GenericLiveSportRotation(env={},options={}){
  const apiKey=keyFrom(env),fetchImpl=options.fetchImpl||fetch,nowMs=Number(options.nowMs??Date.now()),at=new Date(nowMs).toISOString(),limit=boundedLimit(options.limit);
  if(!apiKey)return{schemaVersion:1,mode:'LIVE_ROTATING_MULTISPORT',at,ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',sport:null,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0};
  let available=[];try{available=normalizeSportRows(await jsonRequest(apiUrl('/sports'),fetchImpl));}catch(error){return{schemaVersion:1,mode:'LIVE_ROTATING_MULTISPORT',at,ok:false,reason:text(error?.message||error),sport:null,eventsDiscovered:0,eventsPersisted:0,totalMarketsPersisted:0};}
  const selected=chooseSport(available,nowMs);if(!selected)return{schemaVersion:1,mode:'LIVE_ROTATING_MULTISPORT',at,ok:true,skipped:true,reason:'NO_ADDITIONAL_SPORT_AVAILABLE',sport:null,availableSports:[]};
  const sport=selected.slug,failures=[];let events=[],oddsBatchRequests=0,eventsPersisted=0,totalMarketsPersisted=0;const rawMarketNames=new Set(),eventSummaries=[];
  try{const body=await jsonRequest(apiUrl('/events',{apiKey,sport,status:'live',bookmaker:'Bet365',limit}),fetchImpl);events=(Array.isArray(body)?body:[]).map(row=>identity(row,sport)).filter(row=>row.id);}catch(error){failures.push({stage:'events',reason:text(error?.message||error)});}
  for(const batch of chunks(events,MAX_MULTI_EVENT_IDS)){
    try{
      oddsBatchRequests++;
      const body=await jsonRequest(apiUrl('/odds/multi',{apiKey,eventIds:batch.map(row=>row.id).join(','),bookmakers:'Bet365'}),fetchImpl);
      const identities=new Map(batch.map(row=>[row.id,row]));
      for(const payload of Array.isArray(body)?body:[]){
        const eventId=text(payload?.id||payload?.eventId);if(!eventId)continue;
        const persisted=await persistBet365MultisportRawPayload(env,{...payload,sport},identities.get(eventId)||{sport,status:'live'},nowMs);
        eventsPersisted++;totalMarketsPersisted+=Number(persisted?.marketCount)||0;
        for(const name of Array.isArray(persisted?.rawMarketNames)?persisted.rawMarketNames:[])if(text(name))rawMarketNames.add(text(name));
        eventSummaries.push({eventId,competition:identities.get(eventId)?.competition||null,homeTeam:identities.get(eventId)?.homeTeam||null,awayTeam:identities.get(eventId)?.awayTeam||null,marketCount:Number(persisted?.marketCount)||0});
      }
    }catch(error){failures.push({stage:'odds_multi',eventIds:batch.map(row=>row.id),reason:text(error?.message||error)});if(Number(error?.status)===429)break;}
  }
  const index=await readBet365MultisportMirrorIndex(env,sport).catch(()=>null);
  const status={schemaVersion:1,mode:'LIVE_ROTATING_MULTISPORT',at,ok:failures.length===0,sport,sportName:selected.name||sport,availableSports:available.map(row=>row.slug),priorityOrder:rankSports(available).map(row=>row.slug),eventsDiscovered:events.length,oddsBatchRequests,eventsPersisted,totalMarketsPersisted,mirrorEvents:Array.isArray(index?.events)?index.events.length:0,rawMarketNames:[...rawMarketNames].sort(),eventSummaries,failures,safety:{bet365Only:true,oneAdditionalSportPerMinute:true,noPublication:true,noAutoBetting:true}};
  await writeBet365MultisportMirrorStatus(env,sport,status).catch(()=>false);return status;
}

export{BASE_URL,PRIORITY,EXCLUDED,normalizeSportRows,rankSports,chooseSport,runBet365GenericLiveSportRotation};
export default{runBet365GenericLiveSportRotation};
