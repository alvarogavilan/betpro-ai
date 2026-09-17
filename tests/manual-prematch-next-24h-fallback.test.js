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

// 2026-09-10 (owner's own commit c3444388, "reactivate Bet365-only full-market audit"): this
// manual tool was fully retired under Bet365-only (see git history), then deliberately
// reactivated to build a full Bet365 market inventory -- exclusivity is preserved throughout:
// it fetches ONLY from odds-api.io's Bet365-scoped /v3/events endpoint (bookmaker=Bet365 is
// always forced in the request, verified below), peer bookmaker discovery stays permanently
// disabled (peerDiscovery.disabled:true, reason:'BET365_ONLY_FULL_MARKET_INVENTORY'), and no
// peer-bookmaker provider is ever contacted. odds-api.io here is purely the transport used to
// reach Bet365's own quotes, the same role it plays elsewhere in the pipeline.
test('next-24h audit rebuilds its catalog from Bet365-only odds-api.io events, never touching a peer bookmaker',async()=>{
  const {VERSION,STATE_KEY,initializeState,publicManualPrematchAuditStatus}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v43');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v43');
  const store=memoryStore();
  const calls=[];
  const fetchImpl=async input=>{
    const url=new URL(input);calls.push(url);
    if(url.hostname==='api.odds-api.io'&&url.pathname==='/v3/events'){
      assert.equal(url.searchParams.get('bookmaker'),'Bet365','the catalog request must always be scoped to Bet365, never a peer bookmaker');
      return response(200,[{id:'evt-1',date:startsAt,league:{name:'Premier League'},home:'Arsenal',away:'Chelsea'}]);
    }
    throw new Error(`unexpected_${url.hostname}${url.pathname}`);
  };
  const state=await initializeState({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'fixture-io',BETPRO_THE_ODDS_API_KEY:'fixture-peer'},fetchImpl,nowMs);
  assert.equal(state.dateMadrid,'2026-07-23');
  assert.equal(state.catalog.length,1);
  assert.equal(state.catalog[0].homeTeam,'Arsenal');
  assert.equal(state.status,'pending');
  assert.equal(state.preflightBlocker,null);
  assert.equal(state.catalogSource,'odds-api-io-bet365');
  assert.equal(state.peerDiscovery.disabled,true);
  assert.equal(state.peerDiscovery.reason,'BET365_ONLY_FULL_MARKET_INVENTORY');
  assert.equal(state.peerDiscovery.referenceSource,'odds-api-io-bet365');
  const publicStatus=publicManualPrematchAuditStatus(state);
  assert.equal(publicStatus.safety.humanReviewRequired,true);
  assert.equal(calls.length,1,'exactly one Bet365-scoped catalog request, never a peer bookmaker call');
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): processBatch is still a real,
// callable lower-level primitive (unlike initializeState/runManualPrematchAuditStep, which are
// fully retired) but now requests and accepts Bet365 alone -- the requested `bookmakers` param
// collapses to 'Bet365' regardless of what's configured, and every non-Bet365 row in the response
// payload is filtered out before it reaches the accepted event, so completePeerBookmakerCount is
// always 0 now. Bet365 alone is still sufficient to advance the batch. Verified empirically.
test('fallback batch requests and accepts Bet365 alone; peer bookmakers are never counted',async()=>{
  const {processBatch,completePeerBookmakerCount}=await loadAudit();
  const updatedAt=new Date(nowMs).toISOString();
  const store=memoryStore();
  const state={
    version:'betpro-manual-prematch-market-audit-v43',initialized:true,status:'pending',dateMadrid:'2026-07-23',windowStartsAt:updatedAt,windowEndsAt:'2026-07-24T21:30:00.000Z',startedAt:updatedAt,updatedAt,completedAt:null,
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
  assert.equal(requestUrl.searchParams.get('bookmakers'),'Bet365');
  assert.equal(next.status,'finalizing');
  assert.equal(next.cursor,1);
  assert.equal(next.acceptedEvents.length,1);
  assert.equal(next.acceptedEvents[0].consensusMarket,'match_winner');
  assert.equal(next.acceptedEvents[0].odds.every(row=>row.bookmaker==='Bet365'),true,'Winamax FR/Unibet rows never survive under Bet365-only');
  assert.equal(completePeerBookmakerCount(next.acceptedEvents[0]),0);
  assert.equal(next.batches.at(-1).fallbackNeeded,1);
  assert.equal(next.batches.at(-1).providerRequests,1);
});

test('stale manual audit state is hidden and marked for daily rollover',async()=>{
  const {STATE_KEY,ROLLOVER_STATE_KEY,readState,stateRequiresDailyRollover}=await loadAudit();
  const store=memoryStore();
  const stale={version:'betpro-manual-prematch-market-audit-v43',initialized:true,status:'completed',dateMadrid:'2026-07-22',windowEndsAt:'2026-07-23T20:00:00.000Z',catalog:[],cursor:0};
  assert.equal(stateRequiresDailyRollover(stale,nowMs),true);
  await store.put(ROLLOVER_STATE_KEY,JSON.stringify(stale));
  const visible=await readState({LIVE_KV:store},nowMs);
  assert.equal(visible.status,'pending');
  assert.equal(visible.dailyRolloverRequired,true);
  assert.equal(visible.provider.preflightBlocker,'DAILY_ROLLOVER_REQUIRED');
  assert.equal(visible.safety.humanReviewRequired,true);
  assert.equal(store.values.has(STATE_KEY),false);
});
