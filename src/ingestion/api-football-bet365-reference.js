const { fromApiFootball, enrichApiFootballRows, API_FOOTBALL_BASE_URL } = require('./provider-adapters');
const { requestApiFootballRows } = require('../intelligence/api-football-backpressure');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');

const BET365_BOOKMAKER_ID = 8;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_DATES = 2;

function clean(value){return String(value ?? '').trim();}
function utcDate(nowMs,offset=0){return new Date(nowMs + offset*24*60*60*1000).toISOString().slice(0,10);}
function quoteTime(row={}){const parsed=Date.parse(row.timestamp || row.quoteTimestamp || '');return Number.isFinite(parsed)?parsed:null;}
function isFreshBet365(row={},nowMs=Date.now()){
  if(canonicalBookmakerKey(row.bookmaker)!=='bet365')return false;
  const stamp=quoteTime(row),age=stamp===null?NaN:nowMs-stamp;
  return Number.isFinite(age)&&age>=0&&age<=MAX_QUOTE_AGE_MS&&Number(row.decimalOdd)>1;
}
function keepFreshBet365(events=[],nowMs=Date.now()){
  return (Array.isArray(events)?events:[]).flatMap(event=>{
    const odds=(Array.isArray(event.odds)?event.odds:[]).filter(row=>isFreshBet365(row,nowMs));
    return odds.length?[{...event,odds}]:[];
  });
}
async function requestPayload(fetchImpl,url,apiKey){
  return requestApiFootballRows({url,headers:{accept:'application/json','x-apisports-key':apiKey},fetchImpl,returnPayload:true});
}
async function fetchApiFootballBet365Reference(env={},fetchImpl=fetch,nowMs=Date.now()){
  const apiKey=clean(env.BETPRO_API_FOOTBALL_KEY);
  if(!apiKey)return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:[],discovery:{attempted:false,reason:'API_FOOTBALL_KEY_REQUIRED'}};
  const attempts=[],events=[];
  for(let offset=0;offset<MAX_DATES;offset+=1){
    const url=new URL('/odds',API_FOOTBALL_BASE_URL);
    url.searchParams.set('date',utcDate(nowMs,offset));
    url.searchParams.set('timezone','UTC');
    url.searchParams.set('bookmaker',String(BET365_BOOKMAKER_ID));
    url.searchParams.set('page','1');
    try{
      const payload=await requestPayload(fetchImpl,url.toString(),apiKey);
      const rows=Array.isArray(payload?.response)?payload.response:[];
      attempts.push({date:utcDate(nowMs,offset),ok:true,rows:rows.length});
      if(!rows.length)continue;
      const enriched=await enrichApiFootballRows(payload,{url:url.toString(),headers:{'x-apisports-key':apiKey},timeout:3000},fetchImpl,requestApiFootballRows);
      const normalized=fromApiFootball(enriched,{provider:'api-football-bet365'},nowMs);
      events.push(...keepFreshBet365(normalized.events,nowMs));
    }catch(error){
      attempts.push({date:utcDate(nowMs,offset),ok:false,error:String(error?.message||error),rateLimited:error?.rateLimited===true});
      if(error?.rateLimited===true)break;
    }
  }
  const byFixture=new Map();
  for(const event of events){const key=[event.homeTeam,event.awayTeam,event.startsAt].map(clean).join('|').toLowerCase();if(!byFixture.has(key))byFixture.set(key,event);}
  return{source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:[...byFixture.values()],discovery:{attempted:true,bookmakerId:BET365_BOOKMAKER_ID,maxQuoteAgeMs:MAX_QUOTE_AGE_MS,attempts,recoveredEvents:byFixture.size}};
}

module.exports={BET365_BOOKMAKER_ID,MAX_QUOTE_AGE_MS,isFreshBet365,keepFreshBet365,fetchApiFootballBet365Reference};
