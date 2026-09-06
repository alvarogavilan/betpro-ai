import { buildBet365WebSocketUrl, selectedMarkets } from '../ingestion/odds-api-io-bet365-websocket-capability.js';
import { persistBet365FootballRawPayload, readBet365FootballMirrorEvent } from '../ingestion/bet365-football-raw-mirror.js';

const TICKET_PREFIX='operations:bet365-websocket-ticket:v1:';
const STREAM_STATUS_KEY='operations:bet365-websocket-stream:latest:v1';
const TICKET_TTL_SECONDS=90;
const STREAM_STATUS_TTL_SECONDS=24*60*60;
const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});

function adminToken(request){
  const direct=text(request?.headers?.get?.('x-admin-token'));if(direct)return direct;
  const auth=text(request?.headers?.get?.('authorization'));return auth.toLowerCase().startsWith('bearer ')?text(auth.slice(7)):'';
}
function adminAuthorized(request,env={}){const expected=text(env.BETPRO_ADMIN_TOKEN);return Boolean(expected)&&adminToken(request)===expected;}
function randomTicket(){return crypto.randomUUID().replace(/-/g,'');}
async function putJson(kv,key,value,ttl){await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}

async function createBet365StreamTicket(request,env={}){
  if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);
  if(String(request.method||'GET').toUpperCase()!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  const kv=store(env);if(!kv?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const ticket=randomTicket(),now=Date.now();
  await putJson(kv,`${TICKET_PREFIX}${ticket}`,{createdAt:new Date(now).toISOString(),expiresAt:new Date(now+TICKET_TTL_SECONDS*1000).toISOString(),used:false},TICKET_TTL_SECONDS);
  return json({ok:true,ticket,expiresInSeconds:TICKET_TTL_SECONDS,streamPath:'/api/bet365-websocket/stream'});
}

async function consumeTicket(env={},ticket=''){
  const kv=store(env),key=`${TICKET_PREFIX}${text(ticket)}`;
  if(!kv?.get||!kv?.put||!ticket)return false;
  const record=await readJson(kv,key);if(!record||record.used===true)return false;
  const expires=Date.parse(record.expiresAt||'');if(!Number.isFinite(expires)||expires<=Date.now())return false;
  await putJson(kv,key,{...record,used:true,usedAt:new Date().toISOString()},TICKET_TTL_SECONDS);
  return true;
}

async function writeStreamStatus(env,status){const kv=store(env);if(!kv?.put)return false;await putJson(kv,STREAM_STATUS_KEY,status,STREAM_STATUS_TTL_SECONDS);return true;}
async function readBet365StreamStatus(env={}){return readJson(store(env),STREAM_STATUS_KEY);}

function safeSend(socket,value){try{if(socket?.readyState===1||socket?.readyState===undefined)socket.send(typeof value==='string'?value:JSON.stringify(value));return true;}catch{return false;}}
function closeSocket(socket,code=1000,reason='done'){try{socket?.close?.(code,reason);}catch{}}

async function persistStreamMessage(env,msg,nowMs=Date.now()){
  if(!msg||!['updated','created'].includes(text(msg.type)))return {ok:false,ignored:true,reason:'NON_MARKET_MESSAGE'};
  if(text(msg.bookie).toLowerCase()!=='bet365')return {ok:false,ignored:true,reason:'NON_BET365_MESSAGE'};
  const eventId=text(msg.id);if(!eventId||!Array.isArray(msg.markets))return {ok:false,ignored:true,reason:'INVALID_MARKET_MESSAGE'};
  const existing=await readBet365FootballMirrorEvent(env,eventId);
  const payload={
    id:eventId,
    home:existing?.homeTeam||'',
    away:existing?.awayTeam||'',
    date:existing?.startsAt||null,
    status:existing?.status||null,
    updatedAt:msg.timestamp?new Date(Number(msg.timestamp)*1000).toISOString():new Date(nowMs).toISOString(),
    bookmakers:{Bet365:msg.markets}
  };
  const result=await persistBet365FootballRawPayload(env,payload,existing||{},nowMs);
  return {ok:true,eventId,seq:Number(msg.seq)||null,...result};
}

async function openBet365WebSocketProxy(request,env={},ctx={}){
  const upgrade=text(request.headers.get('Upgrade')).toLowerCase();
  if(upgrade!=='websocket')return json({ok:false,error:'websocket_upgrade_required'},426);
  const url=new URL(request.url),ticket=text(url.searchParams.get('ticket'));
  if(!(await consumeTicket(env,ticket)))return json({ok:false,error:'invalid_or_expired_ticket'},401);
  const requested=text(url.searchParams.get('markets'));
  const markets=selectedMarkets(env,requested?requested.split(','):undefined);
  if(!markets.length)return json({ok:false,error:'markets_required'},400);
  const status=text(url.searchParams.get('status'))||'live';
  if(!['live','prematch'].includes(status))return json({ok:false,error:'status_must_be_live_or_prematch'},400);
  const {url:upstreamUrl}=buildBet365WebSocketUrl(env,{markets,status,lastSeq:Number(url.searchParams.get('lastSeq'))||undefined});
  let upstream;
  try{upstream=new WebSocket(upstreamUrl);}catch(error){return json({ok:false,error:'upstream_websocket_constructor_failed',detail:text(error?.message||error)},502);}
  const pair=new WebSocketPair();
  const [client,server]=Object.values(pair);
  server.accept({allowHalfOpen:true});
  const openedAt=new Date().toISOString();
  let lastSeq=null,messages=0,bet365Messages=0;
  const statusBase={mode:'BET365_ON_DEMAND_WEBSOCKET_PROXY',sport:'football',bookmaker:'Bet365',markets,status,openedAt};
  await writeStreamStatus(env,{...statusBase,state:'CONNECTING',messages,bet365Messages,lastSeq}).catch(()=>false);

  upstream.addEventListener('open',()=>{
    safeSend(server,{type:'betpro_proxy_open',bookmaker:'Bet365',sport:'football',markets,status,openedAt});
    writeStreamStatus(env,{...statusBase,state:'OPEN',messages,bet365Messages,lastSeq,updatedAt:new Date().toISOString()}).catch(()=>false);
  });
  upstream.addEventListener('message',event=>{
    messages+=1;
    const raw=typeof event.data==='string'?event.data:String(event.data??'');
    let msg=null;try{msg=JSON.parse(raw);}catch{}
    if(msg&&Number.isFinite(Number(msg.seq)))lastSeq=Number(msg.seq);
    const isBet365=msg&&text(msg.bookie).toLowerCase()==='bet365';
    if(isBet365)bet365Messages+=1;
    if(!msg||msg.type==='welcome'||msg.type==='resync_required'||isBet365)safeSend(server,raw);
    if(isBet365&&['updated','created'].includes(text(msg.type))){
      const work=persistStreamMessage(env,msg,Date.now()).catch(()=>null);
      try{ctx?.waitUntil?.(work);}catch{}
    }
    writeStreamStatus(env,{...statusBase,state:'OPEN',messages,bet365Messages,lastSeq,updatedAt:new Date().toISOString()}).catch(()=>false);
  });
  upstream.addEventListener('error',()=>{
    safeSend(server,{type:'betpro_proxy_error',error:'UPSTREAM_WEBSOCKET_ERROR'});
    writeStreamStatus(env,{...statusBase,state:'ERROR',messages,bet365Messages,lastSeq,updatedAt:new Date().toISOString()}).catch(()=>false);
  });
  upstream.addEventListener('close',event=>{
    safeSend(server,{type:'betpro_proxy_close',code:Number(event?.code)||0,reason:text(event?.reason)});
    closeSocket(server,1000,'upstream_closed');
    writeStreamStatus(env,{...statusBase,state:'CLOSED',messages,bet365Messages,lastSeq,closedAt:new Date().toISOString(),upstreamCode:Number(event?.code)||0}).catch(()=>false);
  });
  server.addEventListener('close',()=>closeSocket(upstream,1000,'client_closed'));
  server.addEventListener('error',()=>closeSocket(upstream,1011,'client_error'));
  return new Response(null,{status:101,webSocket:client});
}

export {TICKET_PREFIX,STREAM_STATUS_KEY,TICKET_TTL_SECONDS,adminToken,adminAuthorized,randomTicket,consumeTicket,createBet365StreamTicket,persistStreamMessage,openBet365WebSocketProxy,readBet365StreamStatus};
export default {createBet365StreamTicket,openBet365WebSocketProxy,readBet365StreamStatus};
