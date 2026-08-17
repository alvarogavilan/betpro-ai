const test=require('node:test');
const assert=require('node:assert/strict');
const {elapsedAwareNowMs,withinWindow,fetchActiveTheOddsApiFootball}=require('../src/ingestion/the-odds-api-active-football');

const BASE_NOW=Date.parse('2026-08-17T20:00:00.000Z');
const SPORT={key:'soccer_test',group:'Soccer',title:'Test League',description:'Test League',active:true,has_outrights:false};

function response(body){return{ok:true,status:200,headers:{get(){return null;}},async json(){return body;}};}
function providerEvent(kickoffMs){
  return{
    id:'event-1',
    sport_key:SPORT.key,
    sport_title:SPORT.title,
    commence_time:new Date(kickoffMs).toISOString(),
    home_team:'Alpha FC',
    away_team:'Beta FC',
    bookmakers:[{
      key:'bet365',title:'Bet365',last_update:new Date(BASE_NOW).toISOString(),
      markets:[{key:'h2h',last_update:new Date(BASE_NOW).toISOString(),outcomes:[
        {name:'Alpha FC',price:2.1},{name:'Beta FC',price:3.2},{name:'Draw',price:3.3}
      ]}]
    }]
  };
}
function fakeFetchFor(event){
  return async url=>{
    const path=new URL(url).pathname;
    if(path==='/v4/sports/')return response([SPORT]);
    if(path.endsWith('/events'))return response([event]);
    if(path.endsWith('/odds/'))return response([event]);
    throw new Error(`unexpected_url:${url}`);
  };
}
async function withDateNow(values,fn){
  const original=Date.now;
  let index=0;
  Date.now=()=>values[Math.min(index++,values.length-1)];
  try{return await fn();}finally{Date.now=original;}
}

test('elapsed-aware PREMATCH clock advances the injected provider time only by real acquisition elapsed time',()=>{
  assert.equal(elapsedAwareNowMs(BASE_NOW,10_000,12_000),BASE_NOW+2_000);
  assert.equal(elapsedAwareNowMs(BASE_NOW,12_000,10_000),BASE_NOW);
  assert.equal(withinWindow({commence_time:new Date(BASE_NOW+1_000).toISOString()},BASE_NOW),true);
  assert.equal(withinWindow({commence_time:new Date(BASE_NOW+1_000).toISOString()},BASE_NOW+2_000),false);
});

test('event that starts while The Odds API acquisition is running is removed before PREMATCH enrichment',async()=>{
  const event=providerEvent(BASE_NOW+1_000);
  const result=await withDateNow([50_000,52_000],()=>fetchActiveTheOddsApiFootball(
    {BETPRO_THE_ODDS_API_KEY:'test-key',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'1'},
    fakeFetchFor(event),
    BASE_NOW,
    []
  ));
  assert.equal(result.events.length,0);
  assert.equal(result.eventCandidates.length,0);
  assert.equal(result.discovery.eventCandidatesDroppedAfterFetch,1);
  assert.equal(result.discovery.eligibilityElapsedMs,2_000);
});

test('future PREMATCH event remains eligible after the same acquisition delay',async()=>{
  const event=providerEvent(BASE_NOW+60_000);
  const result=await withDateNow([70_000,72_000],()=>fetchActiveTheOddsApiFootball(
    {BETPRO_THE_ODDS_API_KEY:'test-key',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'1'},
    fakeFetchFor(event),
    BASE_NOW,
    []
  ));
  assert.equal(result.events.length,1);
  assert.equal(result.eventCandidates.length,1);
  assert.equal(result.discovery.eventCandidatesDroppedAfterFetch,0);
  assert.equal(result.discovery.eligibilityElapsedMs,2_000);
});
