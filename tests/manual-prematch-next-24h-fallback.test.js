const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../src/operations/manual-prematch-market-audit.js?next24h=${sequence}`);}

function memoryStore(){
  const values=new Map();
  return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};
}
function response(status,payload){return{ok:status>=200&&status<300,status,headers:{get(){return null;}},async json(){return payload;}};}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}

const nowMs=Date.parse('2026-07-23T21:30:00.000Z');
const startsAt='2026-07-24T18:00:00.000Z';

test('next-24h audit keeps tomorrow fixtures and falls back when The Odds API is unavailable',async()=>{
  const {VERSION,STATE_KEY,initializeState,publicManualPrematchAuditStatus}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v42');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v42');
  const store=memoryStore();
  const calls=[];
  const fetchImpl=async input=>{
    const url=new URL(input);calls.push(url);
    if(url.hostname==='api.odds-api.io'&&url.pathname==='/v3/events')return response(200,[{id:'tomorrow-1',date:startsAt,league:{name:'UEFA Europa League'},home:'Tomorrow Home',away:'Tomorrow Away'}]);
    if(url.hostname==='api.the-odds-api.com'&&url.pathname==='/v4/sports/')return response(401,{});
    throw new Error(`unexpected_${url.hostname}${url.pathname}`);
  };
  const state=await initializeState({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'fixture-io',BETPRO_THE_ODDS_API_KEY:'fixture-peer'},fetchImpl,nowMs);
  assert.equal(state.dateMadrid,'2026-07-23');
  assert.equal(state.catalog.length,1);
  assert.equal(state.catalog[0].id,'tomorrow-1');
  assert.equal(state.status,'pending');
  assert.equal(state.preflightBlocker,null);
  assert.equal(state.peerDiscovery.upstreamBlocker,'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED');
  assert.equal(state.peerDiscovery.apiFootballError,'API_FOOTBALL_PREMATCH_KEY_MISSING');
  assert.equal(state.peerDiscovery.fallbackMode,'odds-api-io-multi-bookmaker');
  assert.equal(state.windowStartsAt,'2026-07-23T21:30:00.000Z');
  assert.equal(state.windowEndsAt,'2026-07-24T21:30:00.000Z');
  const publicStatus=publicManualPrematchAuditStatus(state);
  assert.equal(publicStatus.provider.preflightBlocker,null);
  assert.equal(publicStatus.provider.peerSource,'odds-api-io-multi-bookmaker');
  assert.equal(JSON.stringify(publicStatus).includes('Tomorrow Home'),false);
  assert.ok(calls.some(url=>url.pathname==='/v3/events'));
  assert.ok(calls.some(url=>url.pathname==='/v4/sports/'));
});

test('fallback batch requires Bet365 plus two complete fresh bookmakers in one governed request',async()=>{
  const {processBatch,completePeerBookmakerCount}=await loadAudit();
  const updatedAt=new Date(nowMs).toISOString();
  const store=memoryStore();
  const state={
    version:'betpro-manual-prematch-market-audit-v42',initialized:true,status:'pending',dateMadrid:'2026-07-23',windowStartsAt:updatedAt,windowEndsAt:'2026-07-24T21:30:00.000Z',startedAt:updatedAt,updatedAt,completedAt:null,
    catalog:[{id:'tomorrow-1',sport:'football',competition:'UEFA Europa League',startsAt,homeTeam:'Tomorrow Home',awayTeam:'Tomorrow Away',status:'scheduled',odds:[]}],total:1,cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,
    peerDiscovery:{catalogEvents:1,activeEvents:0,matchedEvents:0,eventsWithNoCompletePeer:1,eventsWithOnePeer:0,eventsWithTwoPeers:0,maxCompletePeers:0,blocker:null,upstreamBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED',fallbackMode:'odds-api-io-multi-bookmaker'},result:null
  };
  let requestUrl=null;
  const fetchImpl=async input=>{
    requestUrl=new URL(input);
    return response(200,[{id:'tomorrow-1',updatedAt,bookmakers:{
      Bet365:moneyline(updatedAt,2.2,3.2,3.4),
      'Winamax FR':moneyline(updatedAt,2.18,3.25,3.45),
      Unibet:moneyline(updatedAt,2.22,3.15,3.5)
    }}]);
  };
  const next=await processBatch({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'fixture-io',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,Unibet'},state,fetchImpl,nowMs);
  assert.equal(requestUrl.pathname,'/v3/odds/multi');
  assert.equal(requestUrl.searchParams.get('eventIds'),'tomorrow-1');
  assert.equal(requestUrl.searchParams.get('bookmakers'),'Bet365,Winamax FR,Unibet');
  assert.equal(next.status,'finalizing');
  assert.equal(next.cursor,1);
  assert.equal(next.acceptedEvents.length,1);
  assert.equal(next.acceptedEvents[0].consensusMarket,'match_winner');
  assert.equal(completePeerBookmakerCount(next.acceptedEvents[0]),2);
  assert.equal(next.batches.at(-1).requestMode,'mixed_peer_consensus');
  assert.equal(next.batches.at(-1).fallbackNeeded,1);
  assert.equal(next.batches.at(-1).providerRequests,1);
});

test('legacy terminal peer blocker is discarded once while current fallback failures stay terminal',async()=>{
  const {STATE_KEY,readState,recoverableLegacyPeerState}=await loadAudit();
  const store=memoryStore();
  const legacy={version:'betpro-manual-prematch-market-audit-v42',status:'blocked',peerDiscovery:{blocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'},result:{nearestBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'}};
  assert.equal(recoverableLegacyPeerState(legacy),true);
  await store.put(STATE_KEY,JSON.stringify(legacy));
  assert.equal(await readState({LIVE_KV:store}),null);
  const current={...legacy,peerDiscovery:{blocker:null,upstreamBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED',fallbackMode:'odds-api-io-multi-bookmaker'},result:{nearestBlocker:'odds_api_io_http_403'}};
  assert.equal(recoverableLegacyPeerState(current),false);
  await store.put(STATE_KEY,JSON.stringify(current));
  assert.deepEqual(await readState({LIVE_KV:store}),current);
});
