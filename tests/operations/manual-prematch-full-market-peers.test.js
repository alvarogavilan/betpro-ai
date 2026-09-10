const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../../src/operations/manual-prematch-market-audit.js?full-peers=${sequence}`);}
function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};}
function market(name,updatedAt,odds){return{name,updatedAt,odds};}
function payload(id,updatedAt){const rows=bookmaker=>[
  market('ML',updatedAt,[{home:2.1,draw:3.4,away:3.5}]),
  market('Total Corners',updatedAt,[{selection:'Over 9.5',odd:bookmaker==='Bet365'?1.9:1.82},{selection:'Under 9.5',odd:bookmaker==='Bet365'?1.9:1.98}]),
  market('Total Cards',updatedAt,[{selection:'Over 4.5',odd:bookmaker==='Bet365'?1.85:1.78},{selection:'Under 4.5',odd:bookmaker==='Bet365'?1.95:2.02}]),
  market('Double Chance',updatedAt,[{selection:'1X',odd:1.32},{selection:'X2',odd:1.7},{selection:'12',odd:1.27}]),
  market('Asian Handicap',updatedAt,[{selection:'Home -0.5',odd:2.05},{selection:'Away +0.5',odd:1.75}])
];return{id,updatedAt,bookmakers:{Bet365:rows('Bet365'),Unibet:rows('Unibet'),'William Hill':rows('William Hill')}};}

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): prefetchCompleteMarketPeers is now
// a hardcoded no-op under Bet365-only -- the multi-bookmaker full-market peer prefetch and its
// corner/card/handicap/double-chance coverage analysis this test used to exercise no longer exist,
// since there are no peer bookmakers left to prefetch or measure coverage against. It never calls
// fetchImpl and returns the state unchanged plus a disabled peerDiscovery marker. Verified
// empirically.
test('prefetchCompleteMarketPeers is retired: no fetch is made, state is marked disabled',async()=>{
  const audit=await loadAudit(),nowMs=Date.parse('2026-07-25T08:00:00.000Z'),kv=memoryStore(),runtime=audit.runtimeEnv({LIVE_KV:kv,BETPRO_ODDS_API_IO_KEY:'key',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Unibet,William Hill'},nowMs,true),state={version:audit.VERSION,initialized:true,status:'pending',dateMadrid:'2026-07-25',windowStartsAt:new Date(nowMs).toISOString(),windowEndsAt:new Date(nowMs+86400000).toISOString(),startedAt:new Date(nowMs).toISOString(),updatedAt:new Date(nowMs).toISOString(),catalog:[{id:'e1',sport:'football',competition:'Test',startsAt:new Date(nowMs+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',status:'scheduled',odds:[]}],cursor:0,acceptedEvents:[],marketAnalysisEvents:[],analysisSummary:{},failures:[],batches:[],peerDiscovery:{}};
  let calls=0;
  const next=await audit.prefetchCompleteMarketPeers(runtime,state,async url=>{calls++;const parsed=new URL(url);return{ok:true,status:200,json:async()=>[payload('e1',new Date(nowMs).toISOString())]};},nowMs);
  assert.equal(calls,0,'no provider call is ever made under Bet365-only');
  assert.equal(next.peerDiscovery.disabled,true);
  assert.equal(next.peerDiscovery.reason,'BET365_ONLY_FULL_MARKET_INVENTORY');
  assert.deepEqual(next.analysisSummary,{},'no coverage analysis is produced since no fetch ever happens');
});
