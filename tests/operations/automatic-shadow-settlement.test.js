import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOfficialScoreOutcome, runAutomaticShadowSettlement, fixtureResult, publishSettlementToTelegram } from '../../src/operations/automatic-shadow-settlement.js';
import { createApiFootballBackpressure } from '../../src/intelligence/api-football-backpressure.js';
import { readInternalMatchContext } from '../../src/intelligence/private-football-warehouse.js';

function record(overrides={}){
  return {market:'match winner',selection:'home',publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'match winner',selection:'home'},...overrides};
}

function fakeHeaders(values={}){const normalized=new Map(Object.entries(values).map(([key,value])=>[key.toLowerCase(),String(value)]));return{get(name){return normalized.get(String(name).toLowerCase())??null;}};}
function fakeResponse({remaining=9,limit=10,payload={errors:[],response:[]}}={}){return{ok:true,status:200,headers:fakeHeaders({'x-ratelimit-limit':limit,'x-ratelimit-remaining':remaining}),async json(){return payload;}};}
function fakeClock(){let current=1000;const waits=[];return{now:()=>current,waits,async sleep(ms){waits.push(ms);current+=ms;}};}
function finishedFixturePayload(home,away){return{errors:[],response:[{fixture:{status:{short:'FT'}},goals:{home,away}}]};}

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
  async list({prefix,limit}={}){
    const keys=[...this.map.keys()].filter(key=>key.startsWith(prefix)).slice(0,limit).map(name=>({name}));
    return {keys};
  }
}

// Diagnosis: automatic settlement's official-score lookup fired a direct, unqueued fetch to
// API-Football on every cron tick, running in parallel (Promise.allSettled) with the main LIVE
// scan's own fixtures/statistics calls -- both real API-Football consumers, invisible to each
// other, competing for the same per-minute budget. Flagged (not fixed) in PR #758 to keep that
// PR minimal; fixed here the same way as current-team-news: route through the shared queue.

test('fixtureResult routes the official-score lookup through the shared API-Football backpressure queue instead of an untracked direct fetch',async()=>{
  const clock=fakeClock();
  const limiter=createApiFootballBackpressure({now:clock.now,sleepImpl:clock.sleep});
  await limiter.requestRows({url:'https://api.test/live-lane-consumer',fetchImpl:async()=>fakeResponse({remaining:1})});
  const waitsBefore=clock.waits.length;
  const fetchImpl=async()=>fakeResponse({remaining:5,payload:finishedFixturePayload(2,1)});
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test-key'},12345,{requestRows:limiter.requestRows,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.home,2);
  assert.equal(result.away,1);
  assert.ok(clock.waits.length>waitsBefore,'the official-score lookup must wait on the same shared queue state a real LIVE-lane consumer already established, instead of firing as an untracked direct fetch invisible to it');
});

// 2026-09-13 (explicit CEO report: "todos los picks sin resultados ni nada"): a record with no
// fixtureId used to fail closed permanently as FIXTURE_ID_REQUIRED and never retry, even though
// the date+team-name recovery lookup a few lines below never needed fixtureId at all.
test('fixtureResult recovers by kickoff date and exact team names when fixtureId is missing',async()=>{
  const calls=[];
  const requestRows=async({url})=>{calls.push(url);return [{fixture:{id:777,status:{short:'FT'}},teams:{home:{name:'Sevilla'},away:{name:'Betis'}},goals:{home:2,away:1}}];};
  const record={publication:{homeTeam:'Sevilla',awayTeam:'Betis',kickoff:'2026-09-02T18:00:00Z'}};
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test-key'},null,{requestRows,record});
  assert.equal(result.ok,true);
  assert.equal(result.home,2);
  assert.equal(result.away,1);
  assert.equal(result.source,'api-football-exact-team-date-recovery');
  assert.equal(calls.length,1);
  assert.ok(calls[0].includes('/fixtures?date='));
});

test('fixtureResult still fails closed as FIXTURE_ID_REQUIRED when there is truly nothing to recover from',async()=>{
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test-key'},null,{requestRows:async()=>[],record:{}});
  assert.equal(result.ok,false);
  assert.equal(result.error,'FIXTURE_ID_REQUIRED');
});

// 2026-09-15 (real CEO report: "asegúrate que todos los picks tienen su respuesta y explicación...
// nada más terminen los eventos"): a LIVE pick's record never carries `kickoff` (the match was
// already underway when picked), so a LIVE record missing fixtureId used to fail closed here
// permanently -- via runAutomaticShadowSettlement's `permanent:true` -- and never get a verdict,
// contradicting "para bien o para mal" once the match actually finished. observedAt/createdAt now
// stand in for the missing kickoff so the same exact team+date recovery can still find it.
test('fixtureResult recovers by observedAt date when a LIVE record has no kickoff at all',async()=>{
  const calls=[];
  const requestRows=async({url})=>{calls.push(url);return [{fixture:{id:888,status:{short:'FT'}},teams:{home:{name:'Sevilla'},away:{name:'Betis'}},goals:{home:3,away:0}}];};
  const record={publication:{homeTeam:'Sevilla',awayTeam:'Betis',live:true},observedAt:'2026-09-02T20:15:00Z'};
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test-key'},null,{requestRows,record});
  assert.equal(result.ok,true);
  assert.equal(result.home,3);
  assert.equal(result.away,0);
  assert.equal(result.source,'api-football-exact-team-date-recovery');
  assert.equal(calls.length,1);
  assert.ok(calls[0].includes('/fixtures?date=2026-09-02'));
});

test('fixtureResult still fails closed when even observedAt/createdAt are missing for a no-kickoff record',async()=>{
  const result=await fixtureResult({BETPRO_API_FOOTBALL_KEY:'test-key'},null,{requestRows:async()=>[],record:{publication:{homeTeam:'Sevilla',awayTeam:'Betis'}}});
  assert.equal(result.ok,false);
  assert.equal(result.error,'FIXTURE_ID_REQUIRED');
});

test('runAutomaticShadowSettlement threads the shared request queue into every fixture it settles',async()=>{
  const calls=[];
  const requestRows=async({url})=>{calls.push(url);return finishedFixturePayload(1,0).response;};
  const kv=new MemoryKV();
  const settleableRecord={
    recordId:'rec-1',
    fixtureId:555,
    state:'SHADOW_APPROVED',
    market:'match winner',
    selection:'home',
    publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'match winner',selection:'home',kickoff:new Date(Date.now()-3*60*60*1000).toISOString()}
  };
  await kv.put('betpro:shadow:picks:rec-1',JSON.stringify(settleableRecord));
  const result=await runAutomaticShadowSettlement(
    { BETPRO_AUTO_SETTLEMENT_ENABLED:'true',BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kv },
    { requestRows }
  );
  assert.equal(result.ok,true);
  assert.equal(result.settled,1);
  assert.equal(calls.length,1);
  assert.ok(calls[0].includes('/fixtures?id=555'));
});

test('a settled pick archives its official fixture into both team histories for future picks',async()=>{
  const kv=new MemoryKV(),env={BETPRO_AUTO_SETTLEMENT_ENABLED:'true',BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kv};
  const settleableRecord={
    recordId:'rec-learning-1',fixtureId:901,state:'SHADOW_APPROVED',market:'match winner',selection:'home',
    publication:{homeTeam:'Alpha',awayTeam:'Beta',market:'match winner',selection:'home',kickoff:new Date(Date.now()-3*60*60*1000).toISOString()}
  };
  await kv.put('betpro:shadow:picks:rec-learning-1',JSON.stringify(settleableRecord));
  const row={fixture:{id:901,date:'2026-09-02T01:00:00Z',status:{short:'FT'}},league:{id:140,name:'League',country:'Spain',season:2026},teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},goals:{home:2,away:0},score:{fulltime:{home:2,away:0}}};
  const result=await runAutomaticShadowSettlement(env,{requestRows:async()=>[row]});
  assert.equal(result.settled,1);
  const stored=JSON.parse(await kv.get('betpro:shadow:picks:rec-learning-1'));
  assert.equal(stored.settlement.historicalLearning.archived,true);
  const context=await readInternalMatchContext(env,{fixtureId:901,homeTeamId:1,awayTeamId:2,season:2026});
  assert.equal(context.home.history.count,1);
  assert.equal(context.away.history.count,1);
  assert.equal(context.home.history.items[0].canonicalId,'api-football:fixture:901');
});

test('publishes the final result to every Telegram group that actually received the pick and never duplicates it',async()=>{
  const kv=new MemoryKV(),requests=[];
  const sourceRecord={
    recordId:'rec-result-1',odds:2.1,market:'match winner',selection:'home',
    publication:{homeTeam:'Betis',awayTeam:'Getafe',market:'match winner',selection:'home',odds:2.1},
    telegram:{publicFanout:[{channel:'free',ok:true},{channel:'premium',ok:true}]}
  };
  const resolved=resolveOfficialScoreOutcome(sourceRecord,2,0);
  const fetchImpl=async(url,init)=>{const body=JSON.parse(init.body);requests.push({url:String(url),body});return new Response(JSON.stringify({ok:true,result:{message_id:requests.length,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});};
  const env={LIVE_KV:kv,TELEGRAM_BOT_TOKEN:'test-token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free-chat',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium-chat'};
  const first=await publishSettlementToTelegram(env,sourceRecord,resolved,{fetchImpl});
  assert.equal(first.ok,true);
  assert.deepEqual(first.results.map(item=>item.channel),['free','premium']);
  assert.equal(requests.length,2);
  assert.match(requests[0].body.text,/BETPRO AI — GANADA/);
  assert.match(requests[0].body.text,/Betis 2 - 0 Getafe/);
  assert.match(requests[0].body.text,/Veredicto/);
  const second=await publishSettlementToTelegram(env,sourceRecord,resolved,{fetchImpl});
  assert.equal(second.ok,true);
  assert.equal(second.results.every(item=>item.duplicate===true),true);
  assert.equal(requests.length,2,'the same settled pick must never be announced twice');
});

// 2026-09-14 (real CEO report: "has mandado 5 veces ganador de un solo pico y el resto no") --
// pre-existing duplicate shadow records for the SAME real-world fixture+market+selection (minted
// before the recordId dedup fix landed) each carried their own distinct recordId and their own
// real Telegram delivery, so each one independently settled and independently announced its own
// "GANADA" message for what is really a single bet.
test('two duplicate shadow records for the same real-world pick only announce the result once, never once per duplicate',async()=>{
  const kv=new MemoryKV(),requests=[];
  const shared={fixtureId:'fx-777',market:'match winner',selection:'home',publication:{fixtureId:'fx-777',homeTeam:'Betis',awayTeam:'Getafe',market:'match winner',selection:'home',odds:2.1}};
  const recordA={...shared,recordId:'rec-dup-a',odds:2.1,telegram:{publicFanout:[{channel:'premium',ok:true,messageId:501}]}};
  const recordB={...shared,recordId:'rec-dup-b',odds:2.1,telegram:{publicFanout:[{channel:'premium',ok:true,messageId:602}]}};
  const resolvedA=resolveOfficialScoreOutcome(recordA,2,0),resolvedB=resolveOfficialScoreOutcome(recordB,2,0);
  const fetchImpl=async(url,init)=>{const body=JSON.parse(init.body);requests.push({url:String(url),body});return new Response(JSON.stringify({ok:true,result:{message_id:requests.length,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});};
  const env={LIVE_KV:kv,TELEGRAM_BOT_TOKEN:'test-token',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium-chat'};
  const first=await publishSettlementToTelegram(env,recordA,resolvedA,{fetchImpl});
  assert.equal(first.ok,true);
  assert.equal(first.skipped,false);
  assert.equal(requests.length,1);
  const second=await publishSettlementToTelegram(env,recordB,resolvedB,{fetchImpl});
  assert.equal(second.ok,true);
  assert.equal(second.skipped,true);
  assert.equal(second.reason,'DUPLICATE_LOGICAL_SETTLEMENT_ALREADY_DELIVERED');
  assert.equal(second.claimedBy,'rec-dup-a');
  assert.equal(requests.length,1,'the second duplicate record must never send its own separate "GANADA" message');
});

test('automatic settlement persists the official verdict before channel delivery and retries incomplete Telegram independently',async()=>{
  const kv=new MemoryKV();
  const settleableRecord={
    recordId:'rec-result-failure',fixtureId:777,state:'HUMAN_APPROVED_TELEGRAM_SENT',market:'match winner',selection:'home',odds:1.9,
    humanReviewDecision:{destinations:['free','premium']},
    telegram:{publicFanout:[{channel:'free',ok:true},{channel:'premium',ok:true}]},
    publication:{homeTeam:'Betis',awayTeam:'Getafe',market:'match winner',selection:'home',odds:1.9,kickoff:new Date(Date.now()-3*60*60*1000).toISOString()}
  };
  await kv.put('betpro:shadow:picks:rec-result-failure',JSON.stringify(settleableRecord));
  const requestRows=async()=>finishedFixturePayload(2,0).response;
  const fetchImpl=async(url,init)=>{const body=JSON.parse(init.body);if(body.chat_id==='premium-chat')return new Response(JSON.stringify({ok:false,description:'temporary failure'}),{status:503,headers:{'content-type':'application/json'}});return new Response(JSON.stringify({ok:true,result:{message_id:91,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});};
  const env={BETPRO_AUTO_SETTLEMENT_ENABLED:'true',BETPRO_API_FOOTBALL_KEY:'test-key',LIVE_KV:kv,TELEGRAM_BOT_TOKEN:'test-token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free-chat',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium-chat'};
  const result=await runAutomaticShadowSettlement(env,{requestRows,fetchImpl});
  assert.equal(result.settled,1);
  assert.equal(result.results[0].publication.telegram.completed,false);
  const stored=JSON.parse(await kv.get('betpro:shadow:picks:rec-result-failure'));
  assert.equal(stored.state,'SETTLED');
  assert.equal(stored.settlement?.settled,true);
  assert.equal(stored.settlement?.publication?.telegram?.completed,false);
});

test('settles a match winner from official score',()=>{
  const result=resolveOfficialScoreOutcome(record(),2,0);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'WON');
  assert.match(result.explanation,/2-0/);
});

test('settles BTTS without inventing context',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'BTTS',selection:'Yes',publication:{homeTeam:'A',awayTeam:'B',market:'BTTS',selection:'Yes'}}),1,1);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'WON');
});

test('returns VOID for DNB draw',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'Draw No Bet',selection:'Sevilla',publication:{homeTeam:'Sevilla',awayTeam:'Betis',market:'Draw No Bet',selection:'Sevilla'}}),1,1);
  assert.equal(result.ok,true);
  assert.equal(result.outcome,'VOID');
});

test('blocks unsupported markets instead of guessing',()=>{
  const result=resolveOfficialScoreOutcome(record({market:'player shots',selection:'Player over 2.5',publication:{homeTeam:'A',awayTeam:'B',market:'player shots',selection:'Player over 2.5'}}),2,1);
  assert.equal(result.ok,false);
  assert.equal(result.blocker,'UNSUPPORTED_AUTOMATIC_SETTLEMENT_MARKET');
});
