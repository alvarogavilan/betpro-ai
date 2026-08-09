const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_MULTI_EVENT_IDS,
  fetchBet365PrematchEvents,
  fetchOddsApiIoConsensusFeed,
  fetchOddsApiIoConsensusBatch,
  fetchBet365Reference,
  fetchMultiBookmakerConsensus,
  fetchMultiEventConsensus,
  mergeConsensusOdds,
  peerBookmakerCount,
  consensusRequestMode,
  consensusBookmakers,
  consensusLimits,
  eventLimit
} = require('../src/ingestion/odds-api-io-bet365-adapter');

const nowMs = Date.parse('2026-07-14T18:00:00.000Z');
const fresh = '2026-07-14T17:59:00.000Z';

function payload(bookmakers, id='1') { return { id, bookmakers, updatedAt:fresh }; }
function ml(home, draw, away) { return [{ name:'ML', updatedAt:fresh, odds:[{ home, draw, away }] }]; }
function quote(bookmaker, selection, decimalOdd) { return { bookmaker, market:'match_winner', selection, decimalOdd, timestamp:fresh }; }
function hasCompleteMatchWinner(odds,bookmaker){
  const selections=new Set(odds.filter(row=>row.bookmaker===bookmaker&&row.market==='match_winner').map(row=>row.selection));
  return ['home','draw','away'].every(selection=>selections.has(selection));
}
const peerOdds = [
  quote('Peer One','home',2.1), quote('Peer One','draw',3.1), quote('Peer One','away',4.1),
  quote('Peer Two','home',2.2), quote('Peer Two','draw',3.2), quote('Peer Two','away',4.2)
];

function bet365ProtectedMarkets(){
  return [
    ...ml(2,3,4),
    { name:'Double Chance', updatedAt:fresh, odds:[
      { selection:'1X', decimalOdd:1.35 },
      { selection:'X2', decimalOdd:1.55 },
      { selection:'12', decimalOdd:1.3 }
    ] },
    { name:'DNB', updatedAt:fresh, odds:[
      { selection:'home', decimalOdd:1.6 },
      { selection:'away', decimalOdd:2.2 }
    ] }
  ];
}

function consensusPayload(id){
  return payload({
    Bet365:ml(2,3,4),
    'Winamax FR':ml(2.05,3.05,4.05),
    Unibet:ml(2.1,3.1,4.1)
  },id);
}

test('uses a deep but bounded Bet365 catalog by default', () => {
  assert.equal(eventLimit({}), 200);
  assert.equal(eventLimit({ BETPRO_ODDS_API_IO_EVENT_LIMIT:'500' }), 250);
  assert.equal(eventLimit({ BETPRO_ODDS_API_IO_EVENT_LIMIT:'75' }), 75);
  assert.equal(MAX_MULTI_EVENT_IDS,10);
});

test('requests the expanded pending-football catalog filtered to Bet365 events', async () => {
  let requestedLimit = null;
  let requestedBookmaker = null;
  const fetchImpl = async url => {
    const parsed=new URL(url);
    requestedLimit = parsed.searchParams.get('limit');
    requestedBookmaker = parsed.searchParams.get('bookmaker');
    return { ok:true, status:200, json:async () => [] };
  };
  await fetchBet365PrematchEvents({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs);
  assert.equal(requestedLimit, '200');
  assert.equal(requestedBookmaker,'Bet365');
});

test('consensusLimits separates accepted target from bounded catalog scan', () => {
  assert.deepEqual(consensusLimits({}, 20), { acceptedLimit:5, scanLimit:20 });
  assert.deepEqual(consensusLimits({ BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'2', BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:'9' }, 20), { acceptedLimit:2, scanLimit:9 });
});

// 2026-08-09 (issue #837, CEO architectural directive): a live account diagnostic confirmed this
// odds-api.io plan only has Bet365 and Winamax FR selected -- the default basket must request
// only what the account actually has, not names that make the whole request capability-blocked.
test('preserves documented consensus bookmaker contract', () => {
  assert.deepEqual(consensusBookmakers({}), ['Bet365','Winamax FR']);
});

test('preserves multi-bookmaker helper and Bet365-only helper', async () => {
  const event = { id:'event-1' };
  const requested = [];
  const fetchImpl = async url => {
    const bookmakers = new URL(url).searchParams.get('bookmakers');
    requested.push(bookmakers);
    return { ok:true, status:200, json:async () => payload(bookmakers === 'Bet365' ? { Bet365:ml(2,3,4) } : { Bet365:ml(2,3,4), Unibet:ml(2.1,3.1,4.1) }) };
  };
  const direct = await fetchBet365Reference('test', event, fetchImpl);
  const multi = await fetchMultiBookmakerConsensus('test', event, ['Bet365','Unibet'], fetchImpl);
  assert.deepEqual(requested, ['Bet365','Bet365,Unibet']);
  assert.equal(Object.keys(direct.payload.bookmakers).length, 1);
  assert.equal(Object.keys(multi.payload.bookmakers).length, 2);
});

test('multi-event helper requests up to ten event ids as one provider request',async()=>{
  const events=Array.from({length:8},(_,index)=>({id:String(index+1)}));
  let requestedPath=null,requestedIds=null,requestedBooks=null,calls=0;
  const fetchImpl=async url=>{
    calls++;
    const parsed=new URL(url);
    requestedPath=parsed.pathname;
    requestedIds=parsed.searchParams.get('eventIds');
    requestedBooks=parsed.searchParams.get('bookmakers');
    return{ok:true,status:200,json:async()=>events.map(event=>consensusPayload(event.id))};
  };
  const result=await fetchMultiEventConsensus('test',events,['Bet365','Winamax FR','Unibet'],fetchImpl);
  assert.equal(calls,1);
  assert.equal(requestedPath,'/v3/odds/multi');
  assert.equal(requestedIds,'1,2,3,4,5,6,7,8');
  assert.equal(requestedBooks,'Bet365,Winamax FR,Unibet');
  assert.equal(result.payload.length,8);
  assert.equal(result.requests.length,1);
});

test('batched audit consensus examines eight events with one request',async()=>{
  const candidates=Array.from({length:8},(_,index)=>({id:String(index+1),odds:[]}));
  let calls=0;
  const fetchImpl=async()=>{calls++;return{ok:true,status:200,json:async()=>candidates.map(event=>consensusPayload(event.id))};};
  const result=await fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,Unibet'},fetchImpl,nowMs,candidates);
  assert.equal(calls,1);
  assert.equal(result.events.length,8);
  assert.equal(result.discovery.candidatesExamined,8);
  assert.equal(result.discovery.bookmakerRequests,1);
  assert.equal(result.discovery.mode,'batch_multi_bookmaker_consensus');
  assert.equal(result.discovery.rateLimited,false);
  assert.ok(result.events.every(event=>event.consensusMarket==='match_winner'));
});

// 2026-08-08 (issue #837, CEO directive): real evidence -- with the new BETPRO_THE_ODDS_API_KEY
// active, The Odds API's own per-event feed already carries real, fresh peer bookmakers (e.g.
// eventsAccepted:2, freshness 8-139s) before this batch call ever runs. odds-api.io's own account
// view is narrower (often just Bet365 alone for a given event) and used to NOT reach a real
// 3-bookmaker consensus on its own -- but the merge (event.odds, already containing the caller's
// real peers, unioned with whatever odds-api.io just returned) does. The candidate's real peers
// must never be discarded just because odds-api.io's own narrow view alone falls short.
test('a real Bet365 quote is preserved and merged with the candidate\'s own real peer bookmaker even when the combined total is still short of 3',async()=>{
  const onePeer=[quote('Peer One','home',2.1),quote('Peer One','draw',3.1),quote('Peer One','away',4.1)];
  const candidates=[{
    id:'1',
    homeTeam:'Dundee FC',
    awayTeam:'Aberdeen FC',
    startsAt:'2026-07-14T20:00:00.000Z',
    odds:onePeer
  }];
  let calls=0;
  const fetchImpl=async()=>{calls++;return{ok:true,status:200,json:async()=>[payload({Bet365:ml(2,3,4)},'1')]};};
  const result=await fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,candidates);
  assert.equal(calls,1);
  assert.equal(result.events.length,1,'the merged event must not be discarded even though this narrow view alone is short of 3');
  assert.equal(result.events[0].consensusMarket,null,'this narrow batch view alone never claims a selected consensus market');
  for(const bookmaker of ['Peer One','Bet365']) assert.equal(hasCompleteMatchWinner(result.events[0].odds,bookmaker),true);
  // the real diagnostic failure is still recorded too, for visibility, alongside the preserved merge
  assert.equal(result.discovery.failures.length,1);
  assert.equal(result.discovery.failures[0].reason,'insufficient_bookmakers');
});
test('a real Bet365 quote merged with the candidate\'s own two real peers already reaches 3 and is accepted as a full consensus, unaffected by this fix',async()=>{
  const candidates=[{ id:'1', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z', odds:peerOdds }];
  const fetchImpl=async()=>({ok:true,status:200,json:async()=>[payload({Bet365:ml(2,3,4)},'1')]});
  const result=await fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,candidates);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].consensusMarket,'match_winner');
  for(const bookmaker of ['Peer One','Peer Two','Bet365']) assert.equal(hasCompleteMatchWinner(result.events[0].odds,bookmaker),true);
  assert.equal(result.discovery.failures.length,0);
});

test('a real Bet365 quote is still preserved even when the candidate had no prior real peers at all',async()=>{
  const candidates=[{ id:'1', odds:[] }];
  const fetchImpl=async()=>({ok:true,status:200,json:async()=>[payload({Bet365:ml(2,3,4)},'1')]});
  const result=await fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,candidates);
  assert.equal(result.events.length,1);
  assert.equal(hasCompleteMatchWinner(result.events[0].odds,'Bet365'),true);
});

test('no Bet365 at all in the merge means nothing new to preserve -- the candidate stays unenriched',async()=>{
  const candidates=[{ id:'1', odds:peerOdds }];
  const fetchImpl=async()=>({ok:true,status:200,json:async()=>[payload({ 'Peer Three':ml(2,3,4) },'1')]});
  const result=await fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,candidates);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.failures[0].reason,'bet365_missing');
});

test('batched audit stops the untouched batch after one 429',async()=>{
  const candidates=Array.from({length:8},(_,index)=>({id:String(index+1),odds:[]}));
  let calls=0;
  const fetchImpl=async()=>{calls++;return{ok:false,status:429,json:async()=>({})};};
  const result=await fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,candidates);
  assert.equal(calls,1);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.candidatesExamined,0);
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(result.discovery.failures[0].eventId,'1');
  assert.equal(result.discovery.failures[0].reason,'odds_api_io_http_429');
});

test('merges active consensus peers with Bet365 without duplicate selections', () => {
  const merged = mergeConsensusOdds([...peerOdds, quote('Bet365','home',1.9)], [quote('Bet365','home',2), quote('Bet365','draw',3), quote('Bet365','away',4)]);
  assert.equal(merged.length, 9);
  assert.equal(merged.find(row => row.bookmaker === 'Bet365' && row.selection === 'home').decimalOdd, 2);
});

test('chooses Bet365-only mode only when two peer bookmakers already exist', () => {
  assert.equal(peerBookmakerCount(peerOdds),2);
  assert.equal(consensusRequestMode({ odds:peerOdds }),'bet365_reference_only');
  assert.equal(consensusRequestMode({ odds:peerOdds.slice(0,3) }),'multi_bookmaker_fallback');
  assert.equal(consensusRequestMode({ odds:[] }),'multi_bookmaker_fallback');
});

test('accepts active consensus when Bet365 reference creates three-bookmaker coverage', async () => {
  const candidates = [{ id:'1', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z', odds:peerOdds }];
  const requested = [];
  const fetchImpl = async url => {
    requested.push(new URL(url).searchParams.get('bookmakers'));
    return { ok:true, status:200, json:async () => payload({ Bet365:bet365ProtectedMarkets() }) };
  };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.events.length, 1);
  for(const bookmaker of ['Peer One','Peer Two','Bet365']) assert.equal(hasCompleteMatchWinner(result.events[0].odds,bookmaker),true);
  assert.ok(result.events[0].odds.length >= 9);
  assert.equal(result.events[0].consensusMarket,'match_winner');
  assert.equal(result.discovery.mode, 'active_consensus_plus_bet365_reference');
  assert.equal(result.discovery.bet365RequestOnly, true);
  assert.equal(result.discovery.bet365ReferenceRequests,1);
  assert.equal(result.discovery.multiBookmakerFallbackRequests,0);
  assert.equal(result.discovery.bookmakerRequests, 1);
  assert.equal(result.discovery.capabilityBlocked, false);
  assert.deepEqual(requested, ['Bet365']);
});

test('uses one bounded multi-bookmaker request and preserves complete governed consensus', async () => {
  const candidates = [{ id:'1', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z', odds:[] }];
  const requested=[];
  const fetchImpl=async url=>{
    requested.push(new URL(url).searchParams.get('bookmakers'));
    return { ok:true,status:200,json:async()=>payload({
      Bet365:bet365ProtectedMarkets(),
      SingBet:ml(2.1,3.1,4.1),
      Unibet:ml(2.2,3.2,4.2)
    }) };
  };
  const result=await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,SingBet,Unibet,William Hill,Betway' },fetchImpl,nowMs,candidates);
  assert.equal(result.events.length,1);
  assert.deepEqual(requested,['Bet365,SingBet,Unibet,William Hill,Betway']);
  assert.equal(result.discovery.mode,'event_only_multi_bookmaker_consensus');
  assert.equal(result.discovery.bet365RequestOnly,false);
  assert.equal(result.discovery.bet365ReferenceRequests,0);
  assert.equal(result.discovery.multiBookmakerFallbackRequests,1);
  assert.equal(result.discovery.bookmakerRequests,1);
  for(const bookmaker of ['Bet365','SingBet','Unibet']) assert.equal(hasCompleteMatchWinner(result.events[0].odds,bookmaker),true);
  assert.ok(result.events[0].odds.length >= 9);
  assert.equal(result.events[0].odds.every(row=>row.market&&row.selection&&row.bookmaker&&row.decimalOdd>1),true);
});

test('rejects fewer than three bookmakers after the multi-bookmaker fallback', async () => {
  const candidates = [{ id:'1', odds:[quote('Peer One','home',2.1), quote('Peer One','draw',3.1), quote('Peer One','away',4.1)] }];
  const fetchImpl = async () => ({ ok:true, status:200, json:async () => payload({ Bet365:ml(2,3,4) }) });
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.events.length, 0);
  assert.equal(result.discovery.failures[0].reason, 'insufficient_bookmakers');
  assert.equal(result.discovery.failures[0].requestMode,'multi_bookmaker_fallback');
});

test('stops immediately after provider rate limiting', async () => {
  const candidates = [{ id:'1', odds:peerOdds }, { id:'2', odds:peerOdds }];
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok:false, status:429, json:async () => ({}) }; };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.discovery.rateLimited, true);
  assert.equal(result.events.length, 0);
  assert.equal(calls, 1);
});

test('stops after first Bet365 capability 403', async () => {
  const candidates = [{ id:'1', odds:peerOdds }, { id:'2', odds:peerOdds }];
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok:false, status:403, json:async () => ({}) }; };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.discovery.capabilityBlocked, true);
  assert.equal(result.events.length, 0);
  assert.equal(calls, 1);
});

// 2026-08-06 (issue #837, CEO funnel-analysis directive): real production evidence -- two real
// scans 21 minutes apart both examined exactly 1 of 10 real candidates before a real 429, and
// BOTH times it was the exact same eventId, because the scan always restarted at index 0. A
// first 429 can reflect a real account-level per-minute limit already exhausted, so stopping the
// CYCLE immediately stays correct -- but the NEXT cycle must not retry the same doomed
// candidate. These tests prove the persisted rotation cursor fixes exactly that, without
// weakening the immediate-stop-on-429 behavior within a single cycle.
class MemoryKV { constructor(){ this.map=new Map(); } async get(key){ return this.map.has(key)?this.map.get(key):null; } async put(key,value){ this.map.set(key,value); } }

test('a 429 on the first candidate makes the next cycle start at the second candidate', async () => {
  const kv = new MemoryKV();
  const candidates = [{ id:'first', odds:peerOdds }, { id:'second', odds:peerOdds }];
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok:false, status:429, json:async () => ({}) }; };
  const first = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', LIVE_KV:kv }, fetchImpl, nowMs, candidates);
  assert.equal(first.discovery.candidateIdsExamined[0], 'first');
  assert.equal(first.discovery.candidateStartIndex, 0);
  assert.equal(first.discovery.candidateCursorAfter, 1);
  assert.equal(calls, 1);
  const second = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', LIVE_KV:kv }, fetchImpl, nowMs + 60_000, candidates);
  assert.equal(second.discovery.candidateStartIndex, 1);
  assert.equal(second.discovery.candidateIdsExamined[0], 'second');
  assert.equal(calls, 2);
});

test('rotates through every candidate across cycles instead of always repeating the first', async () => {
  const kv = new MemoryKV();
  const candidates = ['a','b','c'].map(id => ({ id, odds:peerOdds }));
  const fetchImpl = async () => ({ ok:false, status:429, json:async () => ({}) });
  const examinedFirstIds = [];
  for (let cycle = 0; cycle < 3; cycle++) {
    const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', LIVE_KV:kv }, fetchImpl, nowMs + cycle * 60_000, candidates);
    examinedFirstIds.push(result.discovery.candidateIdsExamined[0]);
  }
  assert.deepEqual(examinedFirstIds, ['a','b','c']);
  // wraps back to the start after a full rotation
  const fourth = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', LIVE_KV:kv }, fetchImpl, nowMs + 3 * 60_000, candidates);
  assert.equal(fourth.discovery.candidateIdsExamined[0], 'a');
});

test('a change in the candidate catalog resets the rotation cursor to the start', async () => {
  const kv = new MemoryKV();
  const candidates = [{ id:'first', odds:peerOdds }, { id:'second', odds:peerOdds }];
  const fetchImpl = async () => ({ ok:false, status:429, json:async () => ({}) });
  await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', LIVE_KV:kv }, fetchImpl, nowMs, candidates);
  const newCandidates = [{ id:'third', odds:peerOdds }, { id:'fourth', odds:peerOdds }];
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test', LIVE_KV:kv }, fetchImpl, nowMs + 60_000, newCandidates);
  assert.equal(result.discovery.candidateStartIndex, 0);
  assert.equal(result.discovery.candidateIdsExamined[0], 'third');
});

test('preserves a valid event examined before a later candidate hits a real 429', async () => {
  const candidates = [
    { id:'good', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z', odds:peerOdds },
    { id:'blocked', odds:peerOdds }
  ];
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return { ok:true, status:200, json:async () => payload({ Bet365:bet365ProtectedMarkets() }) };
    return { ok:false, status:429, json:async () => ({}) };
  };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.discovery.rateLimited, true);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].id, 'good');
  assert.equal(result.discovery.partialValidEventsPreserved, 1);
});
