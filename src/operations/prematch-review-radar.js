import {readBet365FootballMirrorIndex} from '../ingestion/bet365-football-raw-mirror.js';
import {readBet365MultisportMirrorIndex} from '../ingestion/bet365-multisport-raw-mirror.js';

const STATUS_KEY='operations:prematch-review-radar:status:v1';
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const iso=ms=>Number.isFinite(ms)?new Date(ms).toISOString():null;
async function putJson(env,key,value,ttl=2*24*60*60){try{await store(env)?.put?.(key,JSON.stringify(value),{expirationTtl:ttl});return true;}catch{return false;}}
async function readJson(env,key){try{const raw=await store(env)?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function normalizeRow(row={},sport='football',nowMs=Date.now()){
  const startMs=Date.parse(row.startsAt||''),captureMs=Date.parse(row.capturedAt||''),minutesToStart=Number.isFinite(startMs)?(startMs-nowMs)/60000:null,quoteAgeSeconds=Number.isFinite(captureMs)?Math.max(0,(nowMs-captureMs)/1000):Infinity;
  if(minutesToStart===null||minutesToStart<=0)return null;
  const marketCount=Math.max(0,Number(row.marketCount)||0),changed=Boolean(row.changed),newMarkets=Math.max(0,Number(row.newMarkets)||0),changedMarkets=Math.max(0,Number(row.changedMarkets)||0),fresh=quoteAgeSeconds<=900;
  const reviewDeadlineMs=startMs-60*60000,reviewOverdue=nowMs>=reviewDeadlineMs;
  const reasons=[];
  if(minutesToStart<=240)reasons.push('KICKOFF_WITHIN_4H');else if(minutesToStart<=720)reasons.push('KICKOFF_WITHIN_12H');
  if(reviewOverdue)reasons.push('PREMATCH_REVIEW_DEADLINE_REACHED');
  if(fresh)reasons.push('BET365_QUOTE_FRESH');else reasons.push('BET365_QUOTE_STALE');
  if(changed||changedMarkets>0)reasons.push('MARKET_MOVED');
  if(newMarkets>0)reasons.push('NEW_MARKETS');
  if(marketCount>=20)reasons.push('RICH_MARKET_DEPTH');
  let score=0;
  score+=minutesToStart<=60?70:minutesToStart<=240?55:minutesToStart<=720?35:15;
  score+=fresh?15:-20;
  score+=Math.min(15,Math.floor(marketCount/4));
  score+=changed?8:0;
  score+=Math.min(8,changedMarkets*2)+Math.min(5,newMarkets);
  score+=reviewOverdue?20:0;
  const reviewState=(reviewOverdue||minutesToStart<=240)?'REVIEW_NOW':minutesToStart<=720?'REVIEW_SOON':'MONITOR';
  return{sport,eventId:text(row.eventId),competition:text(row.competition),homeTeam:text(row.homeTeam),awayTeam:text(row.awayTeam),startsAt:row.startsAt||null,capturedAt:row.capturedAt||null,minutesToStart,quoteAgeSeconds,marketCount,changed,newMarkets,changedMarkets,reviewDeadlineAt:iso(reviewDeadlineMs),reviewOverdue,reviewState,priorityScore:score,reasonCodes:reasons,requiredAction:reviewState==='REVIEW_NOW'?'DEEP_PREMATCH_ANALYSIS_REQUIRED_BEFORE_KICKOFF':'KEEP_UNDER_PREMATCH_REVIEW',pickStatus:'NOT_A_PICK_REVIEW_QUEUE_ONLY'};
}
async function buildPrematchReviewRadar(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now()),maxRows=Math.max(10,Math.min(100,Math.floor(Number(options.maxRows)||50)));
  const [football,esports,tableTennis]=await Promise.all([readBet365FootballMirrorIndex(env),readBet365MultisportMirrorIndex(env,'esports'),readBet365MultisportMirrorIndex(env,'table-tennis')]);
  const groups=[['football',football],['esports',esports],['table_tennis',tableTennis]],rows=[];
  for(const[sport,index]of groups)for(const row of Array.isArray(index?.events)?index.events:[]){const normalized=normalizeRow(row,sport,nowMs);if(normalized)rows.push(normalized);}
  rows.sort((a,b)=>(b.reviewOverdue-a.reviewOverdue)||b.priorityScore-a.priorityScore||a.minutesToStart-b.minutesToStart);
  const queue=rows.slice(0,maxRows),reviewNow=queue.filter(r=>r.reviewState==='REVIEW_NOW'),reviewSoon=queue.filter(r=>r.reviewState==='REVIEW_SOON');
  const status={schemaVersion:1,generatedAt:new Date(nowMs).toISOString(),mode:'MANDATORY_PREMATCH_REVIEW_RADAR',counts:{futureEvents:rows.length,reviewNow:reviewNow.length,reviewSoon:reviewSoon.length,monitor:queue.filter(r=>r.reviewState==='MONITOR').length,staleQuotes:queue.filter(r=>r.quoteAgeSeconds>900).length},reviewNow,queue,pickGenerationEnabled:false,rule:'NO_FUTURE_PREMATCH_EVENT_REACHING_REVIEW_DEADLINE_MAY_BE_SILENTLY_SKIPPED'};
  await putJson(env,STATUS_KEY,status);
  return status;
}
async function readPrematchReviewRadarStatus(env={}){return readJson(env,STATUS_KEY);}
export{STATUS_KEY,normalizeRow,buildPrematchReviewRadar,readPrematchReviewRadarStatus};
export default{buildPrematchReviewRadar,readPrematchReviewRadarStatus};