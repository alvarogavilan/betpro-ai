const test=require('node:test');
const assert=require('node:assert/strict');
const { activeDiscoveryFeed }=require('../../src/ingestion/provider-orchestrator');
const bet365Adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');

function response(data,status=200){
  return { ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data };
}
function ml(updatedAt,home,draw,away){ return [{name:'ML',updatedAt,odds:[{home,draw,away}]}]; }

test('uses free event overlap for one multibookmaker request and reuses it for the Bet365 join',async()=>{
  const now=Date.now();
  const kickoff=new Date(now+60*60*1000).toISOString();
  const fresh=new Date(now-60*1000).toISOString();
  // 2026-08-09 (issue #837, CEO architectural directive): production no longer requests this
  // wide bundle by default (a live account diagnostic confirmed this odds-api.io plan only has
  // Bet365 and Winamax FR selected) -- this test still exercises the still-valid multi-bookmaker
  // consensus merge logic with a hypothetical wider bundle, configured explicitly here so it is
  // decoupled from the (now narrower) production default.
  const env={ BETPRO_THE_ODDS_API_KEY:'test',BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,SingBet,Unibet,William Hill,Betway' };
  let oddsApiIoOddsCalls=0;
  const requestedBookmakers=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname==='/v3/events'){
      return response([{id:'target-1',date:kickoff,home:'Alpha FC',away:'Beta FC',league:{name:'Fallback League'}}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname==='/v4/sports/'){
      return response([{key:'soccer_fallback',title:'Fallback League',group:'Soccer',active:true,has_outrights:false}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname==='/v4/sports/soccer_fallback/events'){
      return response([{id:'peer-1',sport_key:'soccer_fallback',commence_time:kickoff,home_team:'Alpha',away_team:'Beta'}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname==='/v4/sports/soccer_fallback/odds/'){
      return response({error_code:'OUT_OF_USAGE_CREDITS'},401);
    }
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname==='/v3/odds'){
      oddsApiIoOddsCalls+=1;
      requestedBookmakers.push(parsed.searchParams.get('bookmakers'));
      return response({
        updatedAt:fresh,
        bookmakers:{
          Bet365:[
            ...ml(fresh,2,3.2,3.8),
            {name:'Double Chance',updatedAt:fresh,odds:[{selection:'1X',decimalOdd:1.3},{selection:'X2',decimalOdd:1.65},{selection:'12',decimalOdd:1.28}]},
            {name:'DNB',updatedAt:fresh,odds:[{selection:'home',decimalOdd:1.55},{selection:'away',decimalOdd:2.35}]}
          ],
          SingBet:ml(fresh,2.05,3.1,3.75),
          Unibet:ml(fresh,2.1,3.15,3.7)
        }
      });
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const active=await activeDiscoveryFeed(env,fetchImpl);
  assert.equal(active.events.length,1);
  assert.equal(active.discovery.consensusCandidateSource,'event_only');
  assert.equal(active.discovery.mode,'event_only_multi_bookmaker_consensus');
  assert.equal(active.discovery.consensus.mode,'event_only_multi_bookmaker_consensus');
  assert.equal(active.discovery.consensus.multiBookmakerFallbackRequests,1);
  assert.equal(active.discovery.consensus.bet365ReferenceRequests,0);
  const moneyline=active.events[0].odds.filter(row=>row.market==='match_winner');
  assert.ok(moneyline.length>=9);
  const uniqueMoneyline=new Set(moneyline.map(row=>`${row.bookmaker}:${row.selection}`));
  assert.equal(uniqueMoneyline.size,9);
  for(const bookmaker of ['Bet365','SingBet','Unibet']){
    assert.deepEqual(new Set(moneyline.filter(row=>row.bookmaker===bookmaker).map(row=>row.selection)),new Set(['home','draw','away']));
  }
  assert.equal(active.events[0].odds.some(row=>row.market==='double_chance'&&row.selection==='away_or_draw'),true);
  assert.equal(active.events[0].odds.some(row=>row.market==='draw_no_bet'&&row.selection==='away'),true);
  assert.equal(oddsApiIoOddsCalls,1);
  assert.deepEqual(requestedBookmakers,['Bet365,SingBet,Unibet,William Hill,Betway']);

  const reference=await bet365Adapter.fetchBet365PrematchFeed(env,fetchImpl,Date.now());
  assert.equal(reference.events.length,1);
  assert.equal(reference.events[0].odds.some(row=>row.market==='draw_no_bet'),true);
  assert.equal(oddsApiIoOddsCalls,1,'downstream Bet365 join must reuse the accepted consensus payload');
});