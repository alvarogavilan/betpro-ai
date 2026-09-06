const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../../src/ingestion/odds-api-io-bet365-live-adapter.js');

function response(body,status=200){
  return{ok:status>=200&&status<300,status,headers:{get(){return null;}},async json(){return body;}};
}

test('LIVE catalog uses one dedicated live fallback when Bet365-filtered primary is empty',async()=>{
  const nowMs=Date.parse('2026-09-06T17:20:00.000Z');
  const fixture={fixtureId:'fx-1',homeTeam:'Alpha United',awayTeam:'Beta City'};
  const urls=[];
  const fetchImpl=async url=>{
    urls.push(String(url));
    const parsed=new URL(url);
    if(parsed.pathname==='/v3/events'){
      assert.equal(parsed.searchParams.get('bookmaker'),'Bet365');
      assert.equal(parsed.searchParams.get('status'),'live');
      return response([]);
    }
    if(parsed.pathname==='/v3/events/live'){
      assert.equal(parsed.searchParams.get('sport'),'football');
      assert.equal(parsed.searchParams.get('bookmaker'),null);
      return response([{id:'evt-live-1',home:'Alpha United',away:'Beta City',status:'live',date:'2026-09-06T17:00:00.000Z'}]);
    }
    throw new Error(`unexpected_url_${parsed.pathname}`);
  };

  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test-key'},fetchImpl,nowMs,[fixture]);

  assert.equal(urls.length,2);
  assert.equal(new URL(urls[0]).pathname,'/v3/events');
  assert.equal(new URL(urls[1]).pathname,'/v3/events/live');
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'evt-live-1');
  assert.deepEqual(result.attempts.map(item=>item.mode),['status_live_bet365_primary','dedicated_live_events_fallback']);
  assert.equal(adapter.matchLiveEvent(fixture,result.events).matched,true);
});

test('dedicated fallback does not run when primary already matches',async()=>{
  const nowMs=Date.parse('2026-09-06T17:20:00.000Z');
  const fixture={fixtureId:'fx-2',homeTeam:'Alpha United',awayTeam:'Beta City'};
  const urls=[];
  const result=await adapter.fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test-key'},async url=>{
    urls.push(String(url));
    return response([{id:'evt-primary',home:'Alpha United',away:'Beta City',status:'live',date:'2026-09-06T17:00:00.000Z'}]);
  },nowMs,[fixture]);
  assert.equal(urls.length,1);
  assert.equal(new URL(urls[0]).pathname,'/v3/events');
  assert.equal(result.events[0].id,'evt-primary');
  assert.equal(result.attempts.some(item=>item.mode==='dedicated_live_events_fallback'),false);
});

test('active cooldown remains zero-provider-call and never invokes fallback',async()=>{
  const nowMs=Date.parse('2026-09-06T17:20:00.000Z');
  const values=new Map([[adapter.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({until:'2026-09-06T17:30:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED'})]]);
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:{get:async key=>values.get(key)||null,put:async(key,value)=>values.set(key,value)}};
  let calls=0;
  const result=await adapter.fetchLiveCatalog(env,async()=>{calls+=1;throw new Error('provider_must_not_be_called');},nowMs,[{fixtureId:'fx-3',homeTeam:'Alpha United',awayTeam:'Beta City'}]);
  assert.equal(calls,0);
  assert.equal(result.suppressed,true);
  assert.equal(result.attempts.length,0);
});
