const test=require('node:test');
const assert=require('node:assert/strict');
const { activeDiscoveryFeed }=require('../../src/ingestion/provider-orchestrator');
const bet365Adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');

function response(data,status=200){
  return { ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data };
}
function ml(updatedAt,home,draw,away){ return [{name:'ML',updatedAt,odds:[{home,draw,away}]}]; }

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): odds-api-io-selected-consensus.js
// now collapses `usable` to ['Bet365'] regardless of what BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS
// configures, and every non-Bet365 row is discarded before consensus is built -- so this scenario
// now resolves as a Bet365-only consensus (reported as 'active_consensus_plus_bet365_reference'
// internally, distinct from the outer feed-level 'event_only_multi_bookmaker_consensus' mode,
// which is unchanged), with a single real bookmaker requested/priced. Verified empirically.
test('uses free event overlap for one Bet365-only request and reuses it for the Bet365 join',async()=>{
  const now=Date.now();
  const kickoff=new Date(now+60*60*1000).toISOString();
  const fresh=new Date(now-60*1000).toISOString();
  // Even though a wider basket is configured here, the real Bet365-only policy collapses the
  // actual requested bookmaker to just 'Bet365' -- this configured value only exercises that the
  // policy holds regardless of what a caller asks for.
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
  assert.equal(active.discovery.consensus.mode,'active_consensus_plus_bet365_reference');
  assert.equal(active.discovery.consensus.multiBookmakerFallbackRequests,0);
  assert.equal(active.discovery.consensus.bet365ReferenceRequests,1);
  assert.deepEqual(active.discovery.consensus.requestedBookmakers,['Bet365']);
  const moneyline=active.events[0].odds.filter(row=>row.market==='match_winner');
  assert.ok(moneyline.length>=3);
  const uniqueMoneyline=new Set(moneyline.map(row=>`${row.bookmaker}:${row.selection}`));
  assert.equal(uniqueMoneyline.size,3);
  assert.deepEqual(new Set(moneyline.map(row=>row.bookmaker)),new Set(['Bet365']));
  assert.deepEqual(new Set(moneyline.map(row=>row.selection)),new Set(['home','draw','away']));
  assert.equal(active.events[0].odds.some(row=>row.market==='double_chance'&&row.selection==='away_or_draw'),true);
  assert.equal(active.events[0].odds.some(row=>row.market==='draw_no_bet'&&row.selection==='away'),true);
  assert.equal(oddsApiIoOddsCalls,1);
  // The real Bet365-only policy collapses the actual requested bookmaker to 'Bet365' regardless
  // of the wider basket configured above.
  assert.deepEqual(requestedBookmakers,['Bet365']);

  const reference=await bet365Adapter.fetchBet365PrematchFeed(env,fetchImpl,Date.now());
  assert.equal(reference.events.length,1);
  assert.equal(reference.events[0].odds.some(row=>row.market==='draw_no_bet'),true);
  assert.equal(oddsApiIoOddsCalls,1,'downstream Bet365 join must reuse the accepted consensus payload');
});