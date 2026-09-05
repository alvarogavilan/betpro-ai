const test=require('node:test');
const assert=require('node:assert/strict');
const {fetchActiveTheOddsApiFootball}=require('../../src/ingestion/the-odds-api-active-football');

function response(data,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data};}

function oddsEvent(key,id,kickoff){return[{id,sport_key:key,sport_title:key,commence_time:kickoff,home_team:`${key}-home`,away_team:`${key}-away`,bookmakers:[{key:'pinnacle',title:'Pinnacle',last_update:'2026-08-09T10:00:00.000Z',markets:[{key:'h2h',outcomes:[{name:`${key}-home`,price:2.1},{name:'Draw',price:3.2},{name:`${key}-away`,price:3.4}]}]},{key:'betfair',title:'Betfair',last_update:'2026-08-09T10:00:00.000Z',markets:[{key:'h2h',outcomes:[{name:`${key}-home`,price:2.2},{name:'Draw',price:3.1},{name:`${key}-away`,price:3.3}]}]}]}];}

test('refills an odds sport slot after runtime 401 instead of stopping at the first selected batch',async()=>{
  const now=Date.parse('2026-08-09T10:00:00.000Z');
  const kickoff='2026-08-09T12:00:00.000Z';
  const keys=['soccer_aa_runtime_401','soccer_ab_runtime_401','soccer_zz_healthy'];
  const sports=keys.map(key=>({key,title:key,group:'Soccer',active:true,has_outrights:false}));
  const oddsCalls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v4/sports/')return response(sports);
    for(const key of keys){
      if(parsed.pathname===`/v4/sports/${key}/events`)return response([{id:`${key}-event`,sport_key:key,commence_time:kickoff,home_team:`${key}-home`,away_team:`${key}-away`}]);
      if(parsed.pathname===`/v4/sports/${key}/odds/`){
        oddsCalls.push(key);
        if(key!=='soccer_zz_healthy')return response({error_code:'UNAUTHORIZED_SPORT',message:'not authorized'},401);
        return response(oddsEvent(key,`${key}-event`,kickoff));
      }
    }
    throw new Error(`unexpected_url:${url}`);
  };
  const out=await fetchActiveTheOddsApiFootball({BETPRO_THE_ODDS_API_KEY:'key',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'2',BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1'},fetchImpl,now,[]);
  assert.deepEqual(oddsCalls,keys);
  assert.deepEqual(out.discovery.selectedSportKeys,keys);
  assert.deepEqual(out.discovery.successfulSportKeys,['soccer_zz_healthy']);
  assert.equal(out.discovery.oddsRequestFailures.length,2);
  assert.equal(out.discovery.oddsRequestFailures[0].providerErrorCode,'UNAUTHORIZED_SPORT');
  assert.equal(out.discovery.oddsRequestFailures[0].providerMessage,'not authorized');
  assert.equal(out.events.length,1);
  assert.equal(new Set(out.events[0].odds.map(q=>q.bookmaker)).size,2);
  assert.equal(out.discovery.requestMode,'bounded_parallel_event_discovery_targeted_direct_odds_with_minor_league_priority');
  assert.equal(out.discovery.maxOddsAttempts,3);
});
