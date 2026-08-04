const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../../src/operations/manual-prematch-market-audit.js?daily-rollover=${sequence}`);}
function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};}

function auditState({dateMadrid,windowEndsAt,status='completed'}={}){
  return{version:'betpro-manual-prematch-market-audit-v43',initialized:true,status,dateMadrid,windowStartsAt:'2026-07-24T12:00:00.000Z',windowEndsAt,catalog:[],cursor:0,acceptedEvents:[],marketAnalysisEvents:[],analysisSummary:{eventsAnalyzed:0,quotesAnalyzed:0,families:{},positiveValueOpportunities:0},failures:[],batches:[],peerDiscovery:{},result:{ready:false,nearestBlocker:'CAPABILITY_BLOCKED'}};
}

test('a previous Madrid matchday cannot remain terminal in the current audit',async()=>{
  const {STATE_KEY,ROLLOVER_STATE_KEY,stateRequiresDailyRollover,readState,remappedStore}=await loadAudit();
  const nowMs=Date.parse('2026-07-25T01:30:00.000Z'),kv=memoryStore(),stale=auditState({dateMadrid:'2026-07-24',windowEndsAt:'2026-07-25T00:00:00.000Z'});
  assert.equal(stateRequiresDailyRollover(stale,nowMs),true);
  await kv.put(STATE_KEY,JSON.stringify(stale));

  const visible=await readState({LIVE_KV:kv},nowMs);
  assert.equal(visible.status,'pending');
  assert.equal(visible.initialized,false);
  assert.equal(visible.dailyRolloverRequired,true);
  assert.deepEqual(visible.result,{ready:false,nearestBlocker:'DAILY_ROLLOVER_REQUIRED',picksReadyForReview:0});

  const executionStore=remappedStore(kv,nowMs,{execution:true});
  assert.equal(await executionStore.get(STATE_KEY),null);

  const fresh=auditState({dateMadrid:'2026-07-25',windowEndsAt:'2026-07-26T01:30:00.000Z',status:'pending'});
  await executionStore.put(STATE_KEY,JSON.stringify(fresh));
  assert.equal(kv.values.has(ROLLOVER_STATE_KEY),true);
  assert.equal(stateRequiresDailyRollover(fresh,nowMs),false);
});

test('an expired rolling 24-hour window resets even before the date comparison can hide it',async()=>{
  const {stateRequiresDailyRollover}=await loadAudit();
  const nowMs=Date.parse('2026-07-25T18:00:00.000Z');
  assert.equal(stateRequiresDailyRollover(auditState({dateMadrid:'2026-07-25',windowEndsAt:'2026-07-25T17:59:59.999Z'}),nowMs),true);
});