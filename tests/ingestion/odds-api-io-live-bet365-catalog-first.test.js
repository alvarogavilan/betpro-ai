const test=require('node:test');
const assert=require('node:assert/strict');
const { fetchLiveCatalog }=require('../../src/ingestion/odds-api-io-bet365-live-adapter.js');

function response(body,status=200){
  return {
    ok:status>=200&&status<300,
    status,
    headers:{get(){return null;}},
    async json(){return body;}
  };
}

test('LIVE catalog queries the Bet365-filtered events endpoint first and avoids unfiltered /events/live',async()=>{
  const urls=[];
  const nowMs=Date.parse('2026-08-30T05:45:00Z');
  const fixture={fixtureId:'fx-1',homeTeam:'Real Betis',awayTeam:'Athletic Bilbao'};
  const fetchImpl=async(url)=>{
    urls.push(String(url));
    const parsed=new URL(url);
    assert.equal(parsed.pathname,'/v3/events');
    assert.equal(parsed.searchParams.get('sport'),'football');
    assert.equal(parsed.searchParams.get('status'),'live');
    assert.equal(parsed.searchParams.get('bookmaker'),'Bet365');
    return response([{id:777,home:'Real Betis',away:'Athletic Bilbao',status:'live',date:'2026-08-30T05:00:00Z'}]);
  };

  const result=await fetchLiveCatalog({BETPRO_ODDS_API_IO_KEY:'test-key'},fetchImpl,nowMs,[fixture]);

  assert.equal(urls.length,1);
  assert.equal(urls.some(url=>new URL(url).pathname==='/v3/events/live'),false);
  assert.equal(result.events.length,1);
  assert.equal(result.attempts[0].mode,'status_live_bet365_primary');
  assert.equal(result.cooldown,null);
});
