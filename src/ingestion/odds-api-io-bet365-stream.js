'use strict';

const WS_BASE_URL='wss://api.odds-api.io/v3/ws';
const MAX_MARKETS_PER_CONNECTION=20;
const DEFAULT_CHANNELS=Object.freeze(['odds','scores','status']);

function clean(value){return String(value??'').trim();}
function uniq(values=[]){return [...new Set(values.map(clean).filter(Boolean))];}
function csv(values=[]){return uniq(values).join(',');}
function finiteSeq(value){const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;}

function buildBet365StreamUrl(apiKey,options={}){
  const key=clean(apiKey);
  if(!key)throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const markets=uniq(options.markets||[]);
  const channels=uniq(options.channels||DEFAULT_CHANNELS);
  if(channels.includes('odds')&&!markets.length)throw new Error('odds_api_io_stream_markets_required');
  if(markets.length>MAX_MARKETS_PER_CONNECTION)throw new Error('odds_api_io_stream_market_limit_exceeded');
  const url=new URL(WS_BASE_URL);
  url.searchParams.set('apiKey',key);
  if(markets.length)url.searchParams.set('markets',csv(markets));
  if(channels.length)url.searchParams.set('channels',csv(channels));
  if(clean(options.sport))url.searchParams.set('sport',clean(options.sport));
  if(clean(options.status))url.searchParams.set('status',clean(options.status));
  const leagues=uniq(options.leagues||[]),eventIds=uniq(options.eventIds||[]);
  if(leagues.length&&eventIds.length)throw new Error('odds_api_io_stream_filter_conflict');
  if(leagues.length)url.searchParams.set('leagues',csv(leagues));
  if(eventIds.length)url.searchParams.set('eventIds',csv(eventIds));
  const lastSeq=finiteSeq(options.lastSeq);
  if(lastSeq!==null)url.searchParams.set('lastSeq',String(lastSeq));
  return url.toString();
}

function sequenceTransition(lastSeq,message={}){
  const previous=finiteSeq(lastSeq),next=finiteSeq(message.seq);
  if(next===null)return{status:'unsequenced',lastSeq:previous,nextSeq:null,gap:false,replay:false};
  if(previous===null)return{status:'accepted',lastSeq:next,nextSeq:next,gap:false,replay:false};
  if(next===previous+1)return{status:'accepted',lastSeq:next,nextSeq:next,gap:false,replay:false};
  if(next<=previous)return{status:'replay_or_duplicate',lastSeq:previous,nextSeq:next,gap:false,replay:true};
  return{status:'gap',lastSeq:previous,nextSeq:next,gap:true,replay:false,missingFrom:previous+1,missingTo:next-1};
}

function normalizeStreamMessage(message={}){
  const type=clean(message.type).toLowerCase();
  const eventId=clean(message.id)||null;
  const bookmaker=clean(message.bookie)||null;
  const markets=Array.isArray(message.markets)?message.markets:[];
  const timestamp=message.timestamp??null;
  const seq=finiteSeq(message.seq);
  return{type,eventId,bookmaker,markets,timestamp,seq,scores:message.scores??null,status:message.status??null,clock:message.clock??null,raw:message};
}

function streamState(initial={}){
  return{
    status:clean(initial.status)||'disconnected',
    connectedAt:initial.connectedAt||null,
    lastMessageAt:initial.lastMessageAt||null,
    lastSeq:finiteSeq(initial.lastSeq),
    sequenceGaps:Number(initial.sequenceGaps)||0,
    resyncCount:Number(initial.resyncCount)||0,
    updatesReceived:Number(initial.updatesReceived)||0,
    marketsSeen:Number(initial.marketsSeen)||0,
    teamScopedSeen:Number(initial.teamScopedSeen)||0,
    playerPropsSeen:Number(initial.playerPropsSeen)||0,
    events:{...(initial.events||{})}
  };
}

function marketFlags(markets=[]){
  let teamScoped=0,playerProps=0;
  for(const market of markets){
    const label=clean(market?.name??market?.market??market?.label).toLowerCase();
    if(/team|cards?|corners?|shots?|clean sheet|win to nil/.test(label))teamScoped++;
    if(/player|scorer|assist|shots?|cards?/.test(label)&&/player|scorer|assist/.test(label))playerProps++;
  }
  return{teamScoped,playerProps};
}

function applyStreamMessage(stateInput={},messageInput={},nowIso=new Date().toISOString()){
  const state=streamState(stateInput),message=normalizeStreamMessage(messageInput);
  if(message.type==='welcome')return{state:{...state,status:'healthy',connectedAt:state.connectedAt||nowIso,lastMessageAt:nowIso},action:'welcome'};
  if(message.type==='resync_required')return{state:{...state,status:'degraded',resyncCount:state.resyncCount+1,lastMessageAt:nowIso},action:'resync_required'};
  if(['score','status'].includes(message.type))return{state:{...state,lastMessageAt:nowIso,updatesReceived:state.updatesReceived+1},action:message.type,event:{eventId:message.eventId,scores:message.scores,status:message.status,clock:message.clock}};
  if(!['created','updated','deleted','no_markets'].includes(message.type))return{state:{...state,lastMessageAt:nowIso},action:'ignored'};

  const seq=sequenceTransition(state.lastSeq,message);
  if(seq.gap)return{state:{...state,status:'degraded',sequenceGaps:state.sequenceGaps+1,lastMessageAt:nowIso},action:'sequence_gap',sequence:seq};
  if(seq.replay)return{state:{...state,lastMessageAt:nowIso},action:'duplicate',sequence:seq};

  const eventId=message.eventId;
  if(!eventId)return{state:{...state,lastMessageAt:nowIso,lastSeq:seq.lastSeq},action:'ignored_missing_event_id'};
  const events={...state.events};
  if(message.type==='deleted')delete events[eventId];
  else{
    const flags=marketFlags(message.markets);
    // Provider contract: every odds update is a full replacement for that bookmaker/event.
    events[eventId]={eventId,bookmaker:message.bookmaker,markets:message.markets,updatedAt:nowIso,sourceSeq:seq.lastSeq};
    state.marketsSeen+=message.markets.length;
    state.teamScopedSeen+=flags.teamScoped;
    state.playerPropsSeen+=flags.playerProps;
  }
  return{state:{...state,status:'healthy',events,lastSeq:seq.lastSeq,lastMessageAt:nowIso,updatesReceived:state.updatesReceived+1},action:message.type,sequence:seq};
}

function coverageMetrics(stateInput={},nowMs=Date.now()){
  const state=streamState(stateInput),lastMs=Date.parse(state.lastMessageAt||'');
  const ages=Object.values(state.events).map(event=>Date.parse(event.updatedAt||'')).filter(Number.isFinite).map(ts=>Math.max(0,nowMs-ts));
  return{
    status:state.status,
    connectedAt:state.connectedAt,
    lastSeq:state.lastSeq,
    eventsTracked:Object.keys(state.events).length,
    marketsSeen:state.marketsSeen,
    teamScopedSeen:state.teamScopedSeen,
    playerPropsSeen:state.playerPropsSeen,
    updatesReceived:state.updatesReceived,
    sequenceGaps:state.sequenceGaps,
    resyncCount:state.resyncCount,
    lastUpdateAgeMs:Number.isFinite(lastMs)?Math.max(0,nowMs-lastMs):null,
    stalestEventAgeMs:ages.length?Math.max(...ages):null
  };
}

function degradedReason(stateInput={},maxAgeMs=60000,nowMs=Date.now()){
  const metrics=coverageMetrics(stateInput,nowMs);
  if(metrics.status==='degraded'||metrics.sequenceGaps>0)return'BET365_STREAM_DEGRADED';
  if(metrics.lastUpdateAgeMs!==null&&metrics.lastUpdateAgeMs>maxAgeMs)return'BET365_STREAM_STALE';
  return null;
}

module.exports={WS_BASE_URL,MAX_MARKETS_PER_CONNECTION,DEFAULT_CHANNELS,buildBet365StreamUrl,finiteSeq,sequenceTransition,normalizeStreamMessage,streamState,marketFlags,applyStreamMessage,coverageMetrics,degradedReason};
