const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../src/operations/manual-prematch-market-audit.js?apiFootballPeers=${sequence}`);}

function memoryStore(){
  const values=new Map();
  return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};
}
function response(status,payload){return{ok:status>=200&&status<300,status,headers:{get(){return null;}},async json(){return payload;}};}
function canonicalQuote(bookmaker,selection,decimalOdd,updatedAt){return{bookmaker,market:'match_winner',family:'match_winner',period:'full_match',selection,decimalOdd,timestamp:updatedAt};}
function peerOdds(updatedAt){return[
  canonicalQuote('Peer A','home',2.1,updatedAt),canonicalQuote('Peer A','draw',3.2,updatedAt),canonicalQuote('Peer A','away',3.4,updatedAt),
  canonicalQuote('Peer B','home',2.12,updatedAt),canonicalQuote('Peer B','draw',3.18,updatedAt),canonicalQuote('Peer B','away',3.38,updatedAt)
];}
function apiFootballBookmaker(name,home,draw,away){return{name,bets:[{name:'Match Winner',values:[{value:'Home',odd:String(home)},{value:'Draw',odd:String(draw)},{value:'Away',odd:String(away)}]}]};}
function bet365Payload(id,updatedAt){return{id,updatedAt,bookmakers:{Bet365:[{name:'ML',updatedAt,odds:[{home:2.2,draw:3.2,away:3.4}]}]}};}

const nowMs=Date.parse('2026-07-24T00:10:00.000Z');
const startsAt='2026-07-24T18:00:00.000Z';

test('API-Football supplies two real peer bookmakers when The Odds API is plan-blocked',async()=>{
  const {VERSION,STATE_KEY,initializeState,completePeerBookmakerCount}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v43');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v43');
  const calls=[];
  const fetchImpl=async input=>{
    const url=new URL(input);calls.push(url);
    if(url.hostname==='api.odds-api.io'&&url.pathname==='/v3/events')return response(200,[{id:'fixture-1',date:startsAt,league:{name:'Fallback League'},home:'Fallback Home',away:'Fallback Away'}]);
    if(url.hostname==='api.the-odds-api.com'&&url.pathname==='/v4/sports/')return response(403,{});
    if(url.hostname==='v3.football.api-sports.io'&&url.pathname==='/odds')return response(200,{errors:[],response:[{
      fixture:{id:44,date:startsAt},league:{name:'Fallback League'},teams:{home:{name:'Fallback Home'},away:{name:'Fallback Away'}},update:new Date(nowMs).toISOString(),
      bookmakers:[apiFootballBookmaker('API Peer A',2.1,3.2,3.4),apiFootballBookmaker('API Peer B',2.12,3.18,3.38)]
    }]});
    throw new Error(`unexpected_${url.hostname}${url.pathname}`);
  };
  const state=await initializeState({LIVE_KV:memoryStore(),BETPRO_ODDS_API_IO_KEY:'io-key',BETPRO_THE_ODDS_API_KEY:'blocked-key',BETPRO_API_FOOTBALL_KEY:'football-key'},fetchImpl,nowMs);
  assert.equal(state.status,'pending');
  assert.equal(state.catalog.length,1);
  assert.equal(state.peerDiscovery.theOddsApiEvents,0);
  assert.equal(state.peerDiscovery.apiFootballEvents,1);
  assert.equal(state.peerDiscovery.eventsWithTwoPeers,1);
  assert.equal(completePeerBookmakerCount(state.catalog[0]),2);
  assert.equal(state.preflightBlocker,null);
  assert.equal(state.peerDiscovery.upstreamBlocker,'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED');
  assert.ok(calls.some(url=>url.hostname==='v3.football.api-sports.io'&&url.pathname==='/odds'));
});

test('mixed batch preserves peer-ready events when optional full-bookmaker fallback is forbidden',async()=>{
  const {processBatch}=await loadAudit();
  const updatedAt=new Date(nowMs).toISOString();
  const store=memoryStore();
  const state={
    version:'betpro-manual-prematch-market-audit-v43',initialized:true,status:'pending',dateMadrid:'2026-07-24',windowStartsAt:updatedAt,windowEndsAt:'2026-07-25T00:10:00.000Z',startedAt:updatedAt,updatedAt,completedAt:null,
    catalog:[
      {id:'ready-1',sport:'football',competition:'Ready League',startsAt,homeTeam:'Ready Home',awayTeam:'Ready Away',status:'scheduled',odds:peerOdds(updatedAt)},
      {id:'fallback-1',sport:'football',competition:'Fallback League',startsAt,homeTeam:'Fallback Home',awayTeam:'Fallback Away',status:'scheduled',odds:[]}
    ],total:2,cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,
    peerDiscovery:{catalogEvents:2,matchedEvents:1,eventsWithTwoPeers:1,fallbackMode:'odds-api-io-multi-bookmaker'},result:null
  };
  const requests=[];
  const fetchImpl=async input=>{
    const url=new URL(input);requests.push(url);
    if(url.searchParams.get('bookmakers')==='Bet365')return response(200,[bet365Payload('ready-1',updatedAt)]);
    return response(403,{});
  };
  const next=await processBatch({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'io-key',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,Unibet'},state,fetchImpl,nowMs);
  assert.equal(requests.length,3);
  assert.equal(requests[1].searchParams.get('eventIds'),'fallback-1');
  assert.equal(requests[1].searchParams.get('bookmakers'),'Bet365,Winamax FR,Unibet');
  assert.equal(requests[2].searchParams.get('eventIds'),'fallback-1');
  assert.equal(requests[2].searchParams.get('bookmakers'),'Bet365');
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.capabilityBlocked,false);
  assert.equal(next.acceptedEvents.length,1);
  assert.equal(next.acceptedEvents[0].id,'ready-1');
  assert.equal(next.batches.at(-1).referenceReady,1);
  assert.equal(next.batches.at(-1).fallbackNeeded,1);
  assert.equal(next.batches.at(-1).fallbackCapabilityBlocked,true);
  assert.equal(next.batches.at(-1).analysisRecoveryCapabilityBlocked,false);
  assert.equal(next.batches.at(-1).providerRequests,3);
});
