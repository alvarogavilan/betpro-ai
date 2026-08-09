const test = require('node:test');
const assert = require('node:assert/strict');
const adapter = require('../src/ingestion/odds-api-io-bet365-resilient-adapter');

class MemoryKv {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

function bet365Event(nowMs){
  return {
    id:'event-1', sport:'football', competition:'Test League', startsAt:new Date(nowMs+3600000).toISOString(), homeTeam:'Home', awayTeam:'Away', status:'scheduled',
    odds:['home','draw','away'].map((selection,index)=>({bookmaker:'Bet365',market:'match_winner',period:'full_match',selection,decimalOdd:[2.1,3.2,3.5][index],timestamp:new Date(nowMs-1000).toISOString()}))
  };
}

test('known same-cycle odds-api.io 429 skips duplicate remote consensus request and reuses fresh Bet365 cache', async () => {
  const nowMs=Date.now(), kv=new MemoryKv();
  await kv.put(adapter.PROVIDER_AUDIT_LAST_KEY, JSON.stringify({
    type:'provider_attempt_completed', at:new Date(nowMs-5000).toISOString(), providerId:'the-odds-api', ok:true,
    runtimeDiagnostics:{discovery:{consensus:{rateLimited:true}}}
  }));
  await kv.put(adapter.BET365_REFERENCE_CACHE_KEY, JSON.stringify({savedAt:new Date(nowMs).toISOString(),events:[bet365Event(nowMs)]}));
  let fetchCalls=0;
  const fetchImpl=async()=>{fetchCalls++;throw new Error('remote request must be skipped');};
  const candidate={id:'event-1',sport:'football',competition:'Test League',startsAt:new Date(nowMs+3600000).toISOString(),homeTeam:'Home',awayTeam:'Away',status:'scheduled',odds:[]};
  const result=await adapter.fetchOddsApiIoConsensusBatch({LIVE_KV:kv,BETPRO_ODDS_API_IO_KEY:'configured'},fetchImpl,nowMs,[candidate]);
  assert.equal(fetchCalls,0);
  assert.equal(result.events.length,1);
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(result.discovery.upstreamRateLimitReused,true);
  assert.equal(result.discovery.oddsApiIoRequestSkipped,true);
  assert.equal(result.discovery.bet365ReferenceCache.recoveredEvents,1);
  assert.equal(result.events[0].odds.filter(row=>row.bookmaker==='Bet365').length,3);
});

test('stale upstream 429 audit is ignored', async () => {
  const nowMs=Date.now(),kv=new MemoryKv();
  await kv.put(adapter.PROVIDER_AUDIT_LAST_KEY,JSON.stringify({type:'provider_attempt_completed',at:new Date(nowMs-adapter.KNOWN_RATE_LIMIT_MAX_AGE_MS-1000).toISOString(),providerId:'the-odds-api',runtimeDiagnostics:{discovery:{consensus:{rateLimited:true}}}}));
  assert.equal(await adapter.knownUpstreamOddsApiIoRateLimit({LIVE_KV:kv},nowMs),null);
});
