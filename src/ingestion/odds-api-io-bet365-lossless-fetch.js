'use strict';

const { persistRawBet365Payload } = require('./bet365-raw-market-mirror.js');

function clean(value){return String(value??'').trim();}
function isOddsApiIoOddsUrl(value){
  try{
    const url=new URL(String(value));
    return url.hostname==='api.odds-api.io' && (url.pathname==='/v3/odds' || url.pathname==='/v3/odds/multi');
  }catch{return false;}
}
function attachEventIdentity(payload={},url){
  try{
    const parsed=new URL(String(url));
    const eventId=parsed.searchParams.get('eventId');
    if(eventId && !payload.id && !payload.eventId)return {...payload,eventId};
  }catch{}
  return payload;
}
function payloadRows(payload){return Array.isArray(payload)?payload:[payload];}
function hasBet365(payload={}){
  const books=payload?.bookmakers||{};
  return Object.keys(books).some(key=>clean(key).toLowerCase()==='bet365');
}
async function persistPayloadBestEffort(env,payload,url,nowMs){
  const results=[];
  for(const raw of payloadRows(payload)){
    const row=attachEventIdentity(raw||{},url);
    if(!row || !hasBet365(row))continue;
    try{
      results.push(await persistRawBet365Payload(env,row,{nowMs}));
    }catch(error){
      results.push({error:clean(error?.message||error),eventId:clean(row.id||row.eventId)||null});
    }
  }
  return results;
}
function createLosslessBet365Fetch(env={},fetchImpl=fetch,options={}){
  const now=typeof options.nowMs==='function'?options.nowMs:()=>Number(options.nowMs??Date.now());
  return async function losslessFetch(input,init){
    const response=await fetchImpl(input,init);
    if(!response?.ok || !isOddsApiIoOddsUrl(input))return response;
    try{
      const clone=typeof response.clone==='function'?response.clone():null;
      if(!clone?.json)return response;
      const payload=await clone.json();
      await persistPayloadBestEffort(env,payload,input,now());
    }catch{}
    return response;
  };
}

module.exports={isOddsApiIoOddsUrl,attachEventIdentity,payloadRows,hasBet365,persistPayloadBestEffort,createLosslessBet365Fetch};
