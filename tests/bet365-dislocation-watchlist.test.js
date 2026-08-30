const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadWatchlist(){sequence+=1;return import(`../src/intelligence/bet365-dislocation-watchlist.js?watch=${sequence}`);}
async function loadScan(){sequence+=1;return import(`../src/operations/live-radar-verified-scan.js?watch=${sequence}`);}
function memoryStore(){const state=new Map();return{state,async get(key){return state.get(key)||null;},async put(key,value){state.set(key,value);}};}
function event(fixtureId=1){return{fixtureId,competition:'Test League',homeTeam:`Home ${fixtureId}`,awayTeam:`Away ${fixtureId}`,minute:60,radar:{recommendedMarkets:[{market:'next_goal'}],signalCount:4,momentumScore:80}};}
function detection(level='EARLY_VALUE_WATCH',score=55){return{signals:level==='NONE'?[]:[{level,dislocationScore:score,market:'next_goal',selection:'home',line:null,period:'live',modelGap:0.04,peerGap:0.03}]};}

test('persists an active watch and reads it back without provider calls',async()=>{
  const {updateBet365DislocationWatchlist,readBet365DislocationWatchlist}=await loadWatchlist();
  const store=memoryStore(),now=Date.UTC(2026,7,30,13,0,0);
  const written=await updateBet365DislocationWatchlist(event(10),detection(),{}, {store,nowMs:now});
  const read=await readBet365DislocationWatchlist({}, {store,nowMs:now+1_000});
  assert.equal(written.persisted,true);
  assert.equal(written.watched,true);
  assert.equal(read.activeCount,1);
  assert.deepEqual(read.fixtureIds,['10']);
  assert.equal(read.providerCallsExecuted,0);
});

test('removes the fixture when the dislocation signal disappears',async()=>{
  const {updateBet365DislocationWatchlist,readBet365DislocationWatchlist}=await loadWatchlist();
  const store=memoryStore(),now=Date.UTC(2026,7,30,13,0,0);
  await updateBet365DislocationWatchlist(event(11),detection('CONFIRMED_DISLOCATION',70),{}, {store,nowMs:now});
  const removed=await updateBet365DislocationWatchlist(event(11),detection('NONE'),{}, {store,nowMs:now+30_000});
  const read=await readBet365DislocationWatchlist({}, {store,nowMs:now+31_000});
  assert.equal(removed.watched,false);
  assert.equal(read.activeCount,0);
});

test('expires a stale watch after fifteen minutes',async()=>{
  const {updateBet365DislocationWatchlist,readBet365DislocationWatchlist,ENTRY_TTL_SECONDS}=await loadWatchlist();
  const store=memoryStore(),now=Date.UTC(2026,7,30,13,0,0);
  await updateBet365DislocationWatchlist(event(12),detection(),{}, {store,nowMs:now});
  const expired=await readBet365DislocationWatchlist({}, {store,nowMs:now+(ENTRY_TTL_SECONDS*1000)+1});
  assert.equal(expired.activeCount,0);
});

test('watch priority outranks a normal high-momentum live fixture without changing the query cap',async()=>{
  const {fixtureQueryPriority,prioritizedBet365Targets}=await loadScan();
  const normal={...event(20),minute:44,status:'1H',radar:{recommendedMarkets:[{},{},{},{}],signalCount:8,momentumScore:100}};
  const watched={...event(21),minute:10,status:'1H',radar:{recommendedMarkets:[{}],signalCount:1,momentumScore:5},bet365DislocationWatchPriority:1055};
  assert.ok(fixtureQueryPriority(watched)>fixtureQueryPriority(normal));
  const targets=prioritizedBet365Targets([normal,watched],1);
  assert.equal(targets.length,1);
  assert.equal(targets[0].fixtureId,21);
});