const STATUS_KEY='operations:bet365-websocket-capability:latest:v1';
const WS_BASE_URL='wss://api.odds-api.io/v3/ws';
const DEFAULT_MARKETS=['ML','Spread','Totals'];
const MAX_MARKETS=20;

const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const csv=value=>text(value).split(',').map(text).filter(Boolean);

function selectedMarkets(env={},input){
  const rows=Array.isArray(input)?input:csv(input??env.BETPRO_BET365_WS_MARKETS);
  const unique=[...new Set((rows.length?rows:DEFAULT_MARKETS).map(text).filter(Boolean))];
  return unique.slice(0,MAX_MARKETS);
}

function buildBet365WebSocketUrl(env={},options={}){
  const key=text(env.BETPRO_ODDS_API_IO_KEY);
  if(!key)throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY');
  const markets=selectedMarkets(env,options.markets);
  const url=new URL(WS_BASE_URL);
  url.searchParams.set('apiKey',key);
  url.searchParams.set('markets',markets.join(','));
  url.searchParams.set('sport','football');
  if(options.status)url.searchParams.set('status',text(options.status));
  if(Number.isFinite(Number(options.lastSeq))&&Number(options.lastSeq)>0)url.searchParams.set('lastSeq',String(Math.floor(Number(options.lastSeq))));
  return {url:url.toString(),markets};
}

async function writeStatus(env,status){
  const kv=store(env);
  if(!kv?.put)return false;
  await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:7*24*60*60});
  return true;
}
async function readBet365WebSocketCapability(env={}){
  const kv=store(env);if(!kv?.get)return null;
  try{const raw=await kv.get(STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}
}

function safeWelcome(data={}){
  return {
    type:text(data.type)||null,
    bookmakers:Array.isArray(data.bookmakers)?data.bookmakers.map(text).filter(Boolean):[],
    sportFilter:Array.isArray(data.sport_filter)?data.sport_filter.map(text).filter(Boolean):[],
    statusFilter:data.status_filter??null,
    marketFilter:Array.isArray(data.market_filter)?data.market_filter.map(text).filter(Boolean):[],
    warning:text(data.warning)||null,
    connectedAt:data.connected_at||null
  };
}

async function probeBet365WebSocketAccess(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const timeoutMs=Math.max(1000,Math.min(10000,Number(options.timeoutMs??4500)));
  const {url,markets}=buildBet365WebSocketUrl(env,{markets:options.markets,status:options.status||'prematch'});
  const createSocket=options.createSocket||((target)=>new WebSocket(target));
  const startedAt=Date.now();
  let socket;
  const result=await new Promise(resolve=>{
    let settled=false;
    const finish=(partial={})=>{
      if(settled)return;settled=true;
      clearTimeout(timer);
      try{socket?.close?.(1000,'capability_probe_complete');}catch{}
      resolve(partial);
    };
    const timer=setTimeout(()=>finish({ok:false,enabled:false,reason:'BET365_WEBSOCKET_PROBE_TIMEOUT'}),timeoutMs);
    try{
      socket=createSocket(url);
      socket.addEventListener?.('message',event=>{
        let data=null;try{data=JSON.parse(String(event?.data??''));}catch{return;}
        if(data?.type==='welcome'){
          const welcome=safeWelcome(data);
          const bet365Selected=welcome.bookmakers.some(name=>name.toLowerCase()==='bet365');
          finish({ok:bet365Selected,enabled:bet365Selected,reason:bet365Selected?null:'BET365_NOT_SELECTED_IN_WEBSOCKET',welcome});
        }else if(data?.type==='error')finish({ok:false,enabled:false,reason:text(data.message||data.error)||'BET365_WEBSOCKET_PROVIDER_ERROR'});
      });
      socket.addEventListener?.('error',()=>finish({ok:false,enabled:false,reason:'BET365_WEBSOCKET_CONNECTION_ERROR'}));
      socket.addEventListener?.('close',event=>{
        if(!settled)finish({ok:false,enabled:false,reason:`BET365_WEBSOCKET_CLOSED_${Number(event?.code)||0}`});
      });
    }catch(error){finish({ok:false,enabled:false,reason:text(error?.message||error)||'BET365_WEBSOCKET_CONSTRUCTOR_ERROR'});}
  });
  const status={schemaVersion:1,checkedAt:new Date(nowMs).toISOString(),sport:'football',bookmaker:'Bet365',marketsRequested:markets,latencyMs:Math.max(0,Date.now()-startedAt),...result};
  await writeStatus(env,status).catch(()=>false);
  return status;
}

export {STATUS_KEY,WS_BASE_URL,DEFAULT_MARKETS,MAX_MARKETS,selectedMarkets,buildBet365WebSocketUrl,safeWelcome,probeBet365WebSocketAccess,readBet365WebSocketCapability};
export default {probeBet365WebSocketAccess,readBet365WebSocketCapability};
