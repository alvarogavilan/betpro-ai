const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { orchestrateProviderFetch } = require('../../src/ingestion/provider-orchestrator');
const {
  MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,
  extractSelectedBookmakers,
  selectedConsensusNames,
  marketNeedingThirdBookmaker,
  fetchSelectedBookmakerConsensus,
  installSelectedConsensusRecovery,
  exactMarketKey,
  bookmakersByProviderFromOdds,
  canonicalDistinctBookmakerCount,
  SELECTED_BOOKMAKERS_FRESH_TTL_MS
} = require('../../src/ingestion/odds-api-io-selected-consensus');

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}
function response(payload,status=200){
  return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};
}
function moneyline(updatedAt,home,draw,away){
  return [{name:'ML',updatedAt,odds:[{home,draw,away}]}];
}
function event(now,id='event-1',homeTeam='Home',awayTeam='Away',offsetMinutes=60){
  return {id,startsAt:new Date(now+offsetMinutes*60*1000).toISOString(),homeTeam,awayTeam};
}
function selectedPayload(){ return {selectedBookmakers:['Bet365','Unibet','Betway']}; }
function consensusPayload(fresh){
  return {updatedAt:fresh,bookmakers:{
    Bet365:moneyline(fresh,2.1,3.2,3.4),
    Unibet:moneyline(fresh,2.05,3.25,3.5),
    Betway:moneyline(fresh,2.15,3.1,3.35)
  }};
}
function twoBookPayload(fresh){
  return {updatedAt:fresh,bookmakers:{
    Bet365:moneyline(fresh,2.1,3.2,3.4),
    'Winamax FR':moneyline(fresh,2.08,3.22,3.45)
  }};
}
function apiFootballFixture(kickoff,id=777,homeTeam='Home',awayTeam='Away'){
  return {
    fixture:{id,date:kickoff,status:{short:'NS'},venue:{name:'Test Ground'},referee:'Test Referee'},
    league:{id:1,name:'Test League',season:2026},
    teams:{home:{id:id*10,name:homeTeam},away:{id:id*10+1,name:awayTeam}}
  };
}
function apiFootballOdds(fresh,fixtureId=777,bookmaker='Pinnacle'){
  return {league:{name:'Test League'},fixture:{id:fixtureId},update:fresh,bookmakers:[{
    id:42,name:bookmaker,bets:[{id:1,name:'Match Winner',values:[
      {value:'Home',odd:'2.12'},
      {value:'Draw',odd:'3.18'},
      {value:'Away',odd:'3.48'}
    ]}]
  }]};
}
function apiFootballOddsBtts(fresh,fixtureId=777,bookmaker='Pinnacle'){
  return {league:{name:'Test League'},fixture:{id:fixtureId},update:fresh,bookmakers:[{
    id:42,name:bookmaker,bets:[{id:8,name:'Both Teams To Score',values:[
      {value:'Yes',odd:'1.90'},
      {value:'No',odd:'1.90'}
    ]}]
  }]};
}
function bttsMarket(updatedAt,yes,no){
  return [{name:'Both Teams To Score',updatedAt,odds:[{yes,no}]}];
}
function bttsOnlyPayload(fresh){
  return {updatedAt:fresh,bookmakers:{
    Bet365:bttsMarket(fresh,1.85,1.95),
    'Winamax FR':bttsMarket(fresh,1.83,1.97)
  }};
}
function uniqueMoneyline(rows){
  const unique=new Map();
  for(const row of rows||[]){
    if(row?.market!=='match_winner')continue;
    unique.set(`${row.bookmaker}:${row.selection}`,row);
  }
  return [...unique.values()];
}

test('extracts selected bookmaker names from supported response shapes',()=>{
  assert.deepEqual(extractSelectedBookmakers({bookmakers:['Bet365','Unibet','Betway']}),['Bet365','Unibet','Betway']);
  assert.deepEqual(extractSelectedBookmakers({data:{selectedBookmakers:[{name:'Bet365'},{bookmaker:'Unibet'}]}}),['Bet365','Unibet']);
  assert.deepEqual(extractSelectedBookmakers({Bet365:true,Unibet:{selected:true},Other:false}),['Bet365','Unibet']);
  assert.deepEqual(selectedConsensusNames(['Bet365','SingBet','Unibet','Betway'],['bet365','Unibet','Betway','Other']),['bet365','Unibet','Betway']);
});

test('marketNeedingThirdBookmaker prefers a fixed governed market over a fragmented handicap one (issue #837 req 3)',()=>{
  const fresh='2026-07-20T18:59:00.000Z';
  const odds=[
    // match_winner: only Bet365 -- not a bet365+1-peer situation, so it must never be returned here
    // (the existing match_winner-specific gate in fetchSelectedBookmakerConsensus already owns it).
    {market:'match_winner',selection:'home',decimalOdd:2.1,bookmaker:'Bet365',timestamp:fresh},
    // double_chance: Bet365 + Winamax FR already agree -- exactly one peer, needs a third. This is a
    // fixed market (no line) and comes before asian_handicap in GOVERNED_PREMATCH_MARKETS, so it must
    // be the one returned even though asian_handicap below also has bet365+1 peer.
    {market:'double_chance',selection:'home_or_draw',decimalOdd:1.3,bookmaker:'Bet365',timestamp:fresh},
    {market:'double_chance',selection:'away_or_draw',decimalOdd:1.9,bookmaker:'Bet365',timestamp:fresh},
    {market:'double_chance',selection:'home_or_away',decimalOdd:1.1,bookmaker:'Bet365',timestamp:fresh},
    {market:'double_chance',selection:'home_or_draw',decimalOdd:1.32,bookmaker:'Winamax FR',timestamp:fresh},
    {market:'double_chance',selection:'away_or_draw',decimalOdd:1.92,bookmaker:'Winamax FR',timestamp:fresh},
    {market:'double_chance',selection:'home_or_away',decimalOdd:1.12,bookmaker:'Winamax FR',timestamp:fresh},
    // asian_handicap: also bet365+1 peer, but fragmented/line-grouped -- must be skipped in favour
    // of double_chance above.
    {market:'asian_handicap',selection:'home',line:-0.5,decimalOdd:1.9,bookmaker:'Bet365',timestamp:fresh},
    {market:'asian_handicap',selection:'away',line:-0.5,decimalOdd:1.95,bookmaker:'Bet365',timestamp:fresh},
    {market:'asian_handicap',selection:'home',line:-0.5,decimalOdd:1.88,bookmaker:'Winamax FR',timestamp:fresh},
    {market:'asian_handicap',selection:'away',line:-0.5,decimalOdd:1.97,bookmaker:'Winamax FR',timestamp:fresh}
  ];
  const need=marketNeedingThirdBookmaker(adapter,odds);
  assert.equal(need.market,'double_chance');
  assert.equal(need.line,null);
  assert.deepEqual(need.requiredSelections,['home_or_draw','away_or_draw','home_or_away']);
  assert.deepEqual([...need.existing].sort(),['bet365','winamax fr']);
});

test('marketNeedingThirdBookmaker returns null when no governed market has exactly bet365 plus one peer',()=>{
  assert.equal(marketNeedingThirdBookmaker(adapter,[]),null);
  const fresh='2026-07-20T18:59:00.000Z';
  assert.equal(marketNeedingThirdBookmaker(adapter,[{market:'double_chance',selection:'home_or_draw',decimalOdd:1.3,bookmaker:'Bet365',timestamp:fresh}]),null);
});

test('marketNeedingThirdBookmaker never targets a fragmented/line-grouped market even when it is the only bet365+1 candidate (CEO 2026-08-04 directive)',()=>{
  const fresh='2026-07-20T18:59:00.000Z';
  const odds=[
    {market:'asian_handicap',selection:'home',line:-0.5,decimalOdd:1.9,bookmaker:'Bet365',timestamp:fresh},
    {market:'asian_handicap',selection:'away',line:-0.5,decimalOdd:1.95,bookmaker:'Bet365',timestamp:fresh},
    {market:'asian_handicap',selection:'home',line:-0.5,decimalOdd:1.88,bookmaker:'Winamax FR',timestamp:fresh},
    {market:'asian_handicap',selection:'away',line:-0.5,decimalOdd:1.97,bookmaker:'Winamax FR',timestamp:fresh},
    {market:'total_corners',selection:'over',line:9.5,decimalOdd:1.9,bookmaker:'Bet365',timestamp:fresh},
    {market:'total_corners',selection:'under',line:9.5,decimalOdd:1.9,bookmaker:'Bet365',timestamp:fresh},
    {market:'total_corners',selection:'over',line:9.5,decimalOdd:1.85,bookmaker:'Winamax FR',timestamp:fresh},
    {market:'total_corners',selection:'under',line:9.5,decimalOdd:1.95,bookmaker:'Winamax FR',timestamp:fresh}
  ];
  assert.equal(marketNeedingThirdBookmaker(adapter,odds),null);
});

test('reads account-selected bookmakers and accepts only Bet365 plus two peers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);
    calls.push({path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers'),method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({bookmakers:['Bet365','Unibet','Betway','Other']});
    return response(consensusPayload(fresh));
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test'},
    fetchImpl,
    now,
    [event(now)],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.eventsAccepted,1);
  assert.deepEqual(result.discovery.usableBookmakers,['Bet365','Unibet','Betway']);
  const moneylineRows=uniqueMoneyline(result.events[0].odds);
  assert.equal(moneylineRows.length,9);
  assert.equal(new Set(moneylineRows.map(row=>row.bookmaker)).size,3);
  for(const bookmaker of ['Bet365','Unibet','Betway']){
    assert.deepEqual(new Set(moneylineRows.filter(row=>row.bookmaker===bookmaker).map(row=>row.selection)),new Set(['home','draw','away']));
  }
  assert.deepEqual(calls.map(call=>call.method),['GET','GET']);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
  assert.equal(calls[1].bookmakers,'Bet365,Unibet,Betway');
});

test('fails closed when the account has no Bet365 selected at all',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),calls=[];
  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{calls.push({url,method:options.method||'GET'});return response({bookmakers:['Unibet','Betway']});},
    now,
    [event(now)],
    ['Bet365','Unibet','Betway']
  );

  assert.equal(result.events.length,0);
  assert.equal(result.discovery.selectionInsufficient,true);
  assert.deepEqual(result.discovery.usableBookmakers,['Unibet','Betway']);
  assert.equal(calls.length,1);
  assert.equal(calls[0].method,'GET');
});

// Issue #837 CTO directive 2026-08-07: Bet365 alone (the account's real minimum) is now
// sufficient to proceed -- the remaining bookmaker(s) come from API-Football, never from a
// second odds-api.io call. requiredAdditionalBookmakers already asks for as many as are missing
// (2, when only Bet365 exists), not just one.
test('Bet365 alone is a usable selected bookmaker -- proceeds to request candidate odds instead of failing closed',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),calls=[];
  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{
      const parsed=new URL(url);
      calls.push({path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers'),method:options.method||'GET'});
      if(parsed.pathname.endsWith('/bookmakers/selected'))return response({bookmakers:['Bet365']});
      return response({message:'no odds available'},404);
    },
    now,
    [event(now)],
    ['Bet365','Unibet','Betway']
  );

  assert.deepEqual(result.discovery.usableBookmakers,['Bet365']);
  assert.equal(calls.length,2);
  assert.equal(calls[1].bookmakers,'Bet365');
});

// Issue #837 CTO directive 2026-08-07: the wrapper now tries the lean, account-real-roster path
// FIRST and never even attempts the wasteful bundle-of-6-bookmaker request when it succeeds --
// real evidence showed that bundle request 429ing the account's own tight quota was the actual
// remaining blocker after the LIVE-lane coordination fix (PR #862).
test('wrapper uses the lean selected-bookmaker path directly and never attempts the wasteful bundle request when it succeeds',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response(selectedPayload());
    if(bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')throw new Error('the wasteful bundle request must never be attempted when the lean path succeeds');
    if(bookmakers==='Bet365,Unibet,Betway')return response(consensusPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    // 2026-08-09 (issue #837, CEO architectural directive): production no longer requests the
    // wide bundle by default (a live account diagnostic confirmed this odds-api.io plan only has
    // Bet365 and Winamax FR selected) -- this test exercises the still-valid selected-bookmaker
    // recovery intersecting a hypothetical wider requested basket with the account's real
    // selection, configured explicitly here so it is decoupled from the narrower default.
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,SingBet,Unibet,William Hill,Betway'},
    fetchImpl,
    now,
    [event(now)]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.mode,'account_selected_multi_bookmaker_consensus');
  assert.equal(result.discovery.capabilityBlocked,false);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,1);
  assert.deepEqual(calls.map(call=>call.bookmakers),[
    null,
    'Bet365,Unibet,Betway'
  ]);
  assert.equal(calls.every(call=>call.method==='GET'),true);
});

test('completes Bet365 and Winamax with one fresh real API-Football bookmaker',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString(),calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh)]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
    },
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.mode,'cross_provider_three_bookmaker_consensus');
  assert.equal(result.discovery.capabilityBlocked,false);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,1);
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdSourceAttempts,1);
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdBookmaker.bookmaker,'Pinnacle');
  assert.equal(result.events[0].apiFootballFixture.fixture.id,777);
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['Bet365','Pinnacle','Winamax FR']);
  const moneylineRows=uniqueMoneyline(result.events[0].odds);
  assert.equal(moneylineRows.length,9);
  for(const bookmaker of ['Bet365','Pinnacle','Winamax FR']){
    assert.deepEqual(new Set(moneylineRows.filter(row=>row.bookmaker===bookmaker).map(row=>row.selection)),new Set(['home','draw','away']));
  }
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});

test('completes a fixed non-match_winner governed market (both_teams_to_score) via the API-Football market-name alias (issue #837 req 3)',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString(),calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,query:Object.fromEntries(parsed.searchParams),method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    // No match_winner data anywhere -- only both_teams_to_score, so the fallback below is the only
    // path that can ever complete this candidate.
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(bttsOnlyPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOddsBtts(fresh)]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
    },
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,1);
  assert.equal(result.discovery.selectedBookmakerConsensus.acceptedMarket,'both_teams_to_score');
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdSourceAttempts,1);
  // Queried API-Football with its own family name ('btts'), never the governed name -- that's the
  // exact mismatch this test guards against.
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdBookmaker.market,'btts');
  assert.equal(result.discovery.selectedBookmakerConsensus.apiFootballThirdBookmaker.bookmaker,'Pinnacle');
  const bttsRows=result.events[0].odds.filter(row=>row.market==='both_teams_to_score');
  assert.deepEqual([...new Set(bttsRows.map(row=>row.bookmaker))].sort(),['Bet365','Pinnacle','Winamax FR']);
  for(const bookmaker of ['Bet365','Pinnacle','Winamax FR']){
    assert.deepEqual(new Set(bttsRows.filter(row=>row.bookmaker===bookmaker).map(row=>row.selection)),new Set(['yes','no']));
  }
  assert.equal(result.events[0].odds.some(row=>row.market==='btts'),false);
});

test('skips a stale third bookmaker and accepts the second candidate only when its full 1X2 is fresh',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z');
  const oddsApiFresh='2026-07-20T18:59:00.000Z';
  const stale='2026-07-20T18:30:00.000Z';
  const fresh='2026-07-20T18:58:00.000Z';
  const first=event(now,'event-stale','Alpha United','Beta Town',60);
  const second=event(now,'event-fresh','Gamma Athletic','Delta City',90);
  const firstFixture=apiFootballFixture(first.startsAt,701,first.homeTeam,first.awayTeam);
  const secondFixture=apiFootballFixture(second.startsAt,702,second.homeTeam,second.awayTeam);
  const calls=[];
  let fixtureProbe=0;
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers'),eventId=parsed.searchParams.get('eventId');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,eventId,fixture:parsed.searchParams.get('fixture'),method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(oddsApiFresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures'){
      fixtureProbe++;
      return response({response:[fixtureProbe===1?firstFixture:secondFixture]});
    }
    // Real API-Football /odds responses always carry paging.total -- a single real bookmaker row for
    // one exact fixture is genuinely a one-page result, so paging:{current:1,total:1} here matches
    // production, not a simplification for the test's sake.
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds'&&parsed.searchParams.get('fixture')==='701')return response({paging:{current:1,total:1},response:[apiFootballOdds(stale,701,'10Bet')]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds'&&parsed.searchParams.get('fixture')==='702')return response({paging:{current:1,total:1},response:[apiFootballOdds(fresh,702,'Pinnacle')]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
    },
    fetchImpl,
    now,
    [first,second]
  );

  const recovery=result.discovery.selectedBookmakerConsensus;
  assert.equal(MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,2);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'event-fresh');
  assert.equal(result.events[0].apiFootballFixture.fixture.id,702);
  assert.deepEqual([...new Set(result.events[0].odds.map(row=>row.bookmaker))].sort(),['Bet365','Pinnacle','Winamax FR']);
  assert.equal(recovery.eventsAccepted,1);
  assert.equal(recovery.apiFootballThirdSourceAttempts,2);
  assert.equal(recovery.apiFootballThirdBookmakers.length,2);
  assert.equal(recovery.apiFootballThirdBookmakers[0].failures[0].reason,'API_FOOTBALL_THIRD_BOOKMAKER_QUOTES_STALE');
  assert.equal(recovery.apiFootballThirdBookmakers[1].bookmaker,'Pinnacle');
  assert.equal(calls.filter(call=>call.host==='v3.football.api-sports.io').length,4);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});

test('every logged attempt carries competition/fixture/kickoff identity plus age in seconds (issue #837 req 6)',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString();
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh)]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
    },
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff,competition:'Test League'}]
  );

  const attempt=result.discovery.selectedBookmakerConsensus.apiFootballThirdBookmakers[0];
  assert.equal(attempt.competition,'Test League');
  assert.equal(attempt.homeTeam,'Home');
  assert.equal(attempt.awayTeam,'Away');
  assert.equal(attempt.kickoffAt,kickoff);
  assert.equal(typeof attempt.maxQuoteAgeSeconds,'number');
  assert.ok(attempt.maxQuoteAgeSeconds>=0);
});

// Issue #837 (CEO 2026-08-06 directive): "la prioridad del presupuesto debe seguir al
// candidato, no el orden del escaneo" -- a candidate that already has Bet365 + one real peer
// (closer to MIN_VALID_BOOKMAKERS=3) must get a real API-Football third-bookmaker attempt
// before a candidate that only has Bet365, even if the two-peer candidate appears LATER in the
// scan order. Three candidates, MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=2: A and B only have
// Bet365 (scanned first and second); C already has Bet365+Winamax FR (scanned last). The two
// real API-Football attempts must go to C first, then A (A ties B on existingBookmakerCount but
// wins the stable-sort tie-break by original scan order) -- B must never be attempted.
test('spends the bounded API-Football budget on the candidate closest to 3 bookmakers first, not scan order (issue #837)',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z';
  const eventA=event(now,'event-a','Alpha United','Beta Town',60);
  const eventB=event(now,'event-b','Charlie City','Delta Rovers',75);
  const eventC=event(now,'event-c','Gamma Athletic','Epsilon Town',90);
  function oneBookPayload(){return{updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4)}};}
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers'),eventId=parsed.searchParams.get('eventId');
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR'){
      if(eventId==='event-c')return response(twoBookPayload(fresh));
      return response(oneBookPayload());
    }
    // No real fixture ever matches -- every API-Football third-bookmaker attempt fails cleanly
    // with FIXTURE_NOT_FOUND. Irrelevant to this test, which only asserts WHICH events get a
    // real attempt and in what order, not whether the attempt itself succeeds.
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    now,
    [eventA,eventB,eventC],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.discovery.apiFootballThirdSourceAttempts,2);
  assert.deepEqual(result.discovery.apiFootballThirdBookmakers.map(entry=>entry.eventId),['event-c','event-a']);
});

test('provider orchestrator uses selected consensus before Bet365-only fallback',async()=>{
  const now=Date.now(),kickoff=new Date(now+60*60*1000).toISOString(),fresh=new Date(now-60*1000).toISOString(),calls=[];
  const env={
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    // 2026-08-09 (issue #837, CEO architectural directive): production no longer requests this
    // wide bundle by default (a live account diagnostic confirmed this odds-api.io plan only has
    // Bet365 and Winamax FR selected) -- this test still exercises the still-valid
    // selected-bookmaker recovery intersecting a hypothetical wider requested basket with the
    // account's real selection, configured explicitly here so it is decoupled from the default.
    BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,SingBet,Unibet,William Hill,Betway',
    BETPRO_API_FOOTBALL_KEY:'',
    BETPRO_FEED_PROVIDER_URL:'',
    BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1',
    LIVE_KV:new MemoryKV()
  };
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({host:parsed.hostname,path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/events'))return response([{id:'event-1',date:kickoff,home:'Home',away:'Away',league:{name:'Test League'}}]);
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/'))return response([{key:'soccer_test',group:'Soccer',title:'Test League',active:true,has_outrights:false}]);
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/soccer_test/events'))return response([{id:'peer-1',sport_key:'soccer_test',sport_title:'Test League',commence_time:kickoff,home_team:'Home',away_team:'Away'}]);
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/soccer_test/odds/'))return response({message:'unauthorized'},401);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response(selectedPayload());
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')&&bookmakers==='Bet365,Unibet,Betway')return response(consensusPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await orchestrateProviderFetch({env,requestedProvider:'the-odds-api',allowRemote:true,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.raw.events.length,1);
  assert.equal(new Set(result.raw.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.equal(result.raw.runtimeDiagnostics.discovery.consensus.selectedBookmakerConsensus.eventsAccepted,1);
  assert.equal(result.raw.runtimeDiagnostics.discovery.bet365Seed??null,null);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
});

// ---------------------------------------------------------------------------------------------
// CTO directive 2026-08-07 (issue #837): "3 BOOKMAKERS REALES, no 3 bookmakers provenientes del
// mismo provider". Cross-provider consensus is already wired end-to-end (see the tests above);
// these cover the CEO's explicit mandatory scenarios for canonicalization, exact-identity, and
// provenance across odds-api.io + API-Football.
// ---------------------------------------------------------------------------------------------

test('Bet365 + Winamax FR (odds-api.io) + Unibet (API-Football) => 3 real distinct bookmakers, bookmakersByProvider and canonicalDistinctBookmakers report the real cross-provider mix',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString();
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh,777,'Unibet')]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.selectionInsufficient,false);
  assert.equal(result.discovery.eventsAccepted,1);
  const accepted=result.events[0];
  assert.deepEqual(accepted.bookmakersByProvider,{'odds-api-io':['bet365','winamax fr'],'api-football':['unibet']});
  assert.equal(accepted.canonicalDistinctBookmakers,3);
  assert.equal(accepted.exactMarketKey,exactMarketKey(event(now).id,'match_winner',null));
});

test('Bet365 (odds-api.io) + a Bet365 feed-tier duplicate from API-Football + Winamax FR => only 2 real distinct bookmakers, stays blocked',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString();
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    // API-Football's own raw feed relabels the same real Bet365 price under a feed-tier
    // qualifier -- canonicalBookmakerKey() must collapse it into the already-excluded 'bet365'
    // key, not accept it as a genuinely new third bookmaker.
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds(fresh,777,'Bet365 (no latency)')]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,0);
  assert.equal(result.discovery.selectionInsufficient,true);
  assert.equal(result.discovery.apiFootballThirdBookmaker.failures[0].reason,'API_FOOTBALL_COMPLETE_BOOKMAKERS_INSUFFICIENT');
  assert.deepEqual(result.discovery.apiFootballThirdBookmaker.failures[0].availableBookmakers,[]);
});

test('a real API-Football bookmaker quoting a different market never completes match_winner consensus (no cross-market merge)',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString();
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(parsed.hostname==='api.odds-api.io'&&bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    // A genuinely new, distinct bookmaker (Unibet) -- but only for both_teams_to_score, never
    // for the match_winner identity this attempt actually needs.
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOddsBtts(fresh,777,'Unibet')]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds'},
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.events.length,0);
  assert.equal(result.discovery.apiFootballThirdBookmaker.failures[0].reason,'API_FOOTBALL_COMPLETE_BOOKMAKERS_INSUFFICIENT');
});

test('Bet365 absent => stays blocked even when 3 other real distinct bookmakers quote the exact same market/selection/line',()=>{
  const fresh='2026-07-20T18:59:00.000Z';
  const odds=[
    ...['home','draw','away'].map(selection=>({market:'match_winner',selection,decimalOdd:2,bookmaker:'Winamax FR',timestamp:fresh})),
    ...['home','draw','away'].map(selection=>({market:'match_winner',selection,decimalOdd:2.1,bookmaker:'Unibet',timestamp:fresh})),
    ...['home','draw','away'].map(selection=>({market:'match_winner',selection,decimalOdd:2.2,bookmaker:'Pinnacle',timestamp:fresh}))
  ];
  assert.equal(adapter.completeBookmakersForMarket(odds,'match_winner').size,3);
  assert.equal(adapter.governedConsensusMarket(odds),null);
});

test('bookmakersByProviderFromOdds/canonicalDistinctBookmakerCount collapse a Bet365 feed-tier duplicate across providers and never leak an unrelated market',()=>{
  const fresh='2026-07-20T18:59:00.000Z';
  const odds=[
    {market:'match_winner',selection:'home',decimalOdd:2.1,bookmaker:'Bet365',timestamp:fresh,sourceProvider:'odds-api-io'},
    {market:'match_winner',selection:'home',decimalOdd:2.1,bookmaker:'Bet365 (no latency)',timestamp:fresh,sourceProvider:'api-football'},
    {market:'match_winner',selection:'home',decimalOdd:2.05,bookmaker:'Winamax FR',timestamp:fresh,sourceProvider:'odds-api-io'},
    {market:'match_winner',selection:'home',decimalOdd:2.15,bookmaker:'Unibet',timestamp:fresh,sourceProvider:'api-football'},
    // A different market for the same event must never be counted toward match_winner.
    {market:'both_teams_to_score',selection:'yes',decimalOdd:1.9,bookmaker:'Pinnacle',timestamp:fresh,sourceProvider:'api-football'}
  ];
  const byProvider=bookmakersByProviderFromOdds(odds,'match_winner');
  assert.deepEqual(byProvider,{'odds-api-io':['bet365','winamax fr'],'api-football':['bet365','unibet']});
  assert.equal(canonicalDistinctBookmakerCount(byProvider),3);
});

// ---------------------------------------------------------------------------------------------
// CTO directive 2026-08-07 (issue #837): "odds-api.io fuente exclusiva de referencia Bet365 --
// no ejecutar la segunda llamada multi-bookmaker cuando Bet365 ya está disponible y cross-provider
// consensus está habilitado". Real evidence: two clean audit-only scans right after PR #862
// deployed both 429'd on that exact second (wasteful, 6-bookmaker) odds-api.io request, even
// though the account's own Bet365 catalog fetch had just succeeded moments earlier. The wrapper
// (installSelectedConsensusRecovery) now tries the lean, real-account-roster path FIRST and only
// falls back to the wasteful bundle request when Bet365 itself genuinely cannot be established
// that way. Of the CTO's 6 mandatory scenarios: "duplicado de marca entre providers no aumenta el
// count" is covered above ('Bet365 (odds-api.io) + a Bet365 feed-tier duplicate...'), "línea/mercado
// distintos no se unen" is covered above ('a real API-Football bookmaker quoting a different
// market...'), "quote stale no cuenta" is covered by 'skips a stale third bookmaker...', and "si
// falta Bet365 falla cerrado" is covered by 'fails closed when the account has no Bet365 selected
// at all'. This test covers the two new ones: Bet365 obtained once from odds-api.io plus two real
// peers from API-Football, with only one real odds-api.io /odds request in the whole flow.
// ---------------------------------------------------------------------------------------------

function apiFootballOddsTwoBookmakers(fresh,fixtureId,names){
  return {league:{name:'Test League'},fixture:{id:fixtureId},update:fresh,bookmakers:names.map((name,index)=>({
    id:42+index,name,bets:[{id:1,name:'Match Winner',values:[
      {value:'Home',odd:String(2.1+index*0.05)},
      {value:'Draw',odd:String(3.2+index*0.05)},
      {value:'Away',odd:String(3.4+index*0.05)}
    ]}]
  }))};
}

test('Bet365 obtained once from odds-api.io + 2 real peers from API-Football => valid consensus with only one odds-api.io /odds request',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',kickoff=new Date(now+60*60*1000).toISOString();
  const oddsApiIoOddsCalls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')){
      oddsApiIoOddsCalls.push(bookmakers);
      if(bookmakers==='Bet365')return response({updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4)}});
      throw new Error(`the wasteful bundle request must never be attempted: bookmakers=${bookmakers}`);
    }
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[apiFootballFixture(kickoff)]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOddsTwoBookmakers(fresh,777,['Pinnacle','Unibet'])]});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {
      BETPRO_ODDS_API_IO_KEY:'test',
      BETPRO_API_FOOTBALL_KEY:'test',
      BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds',
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'
    },
    fetchImpl,
    now,
    [{...event(now),startsAt:kickoff}]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.mode,'cross_provider_three_bookmaker_consensus');
  assert.deepEqual(oddsApiIoOddsCalls,['Bet365']);
  const bookmakers=[...new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>row.bookmaker))].sort();
  assert.deepEqual(bookmakers,['Bet365','Pinnacle','Unibet']);
  const bookmakersByProvider=result.events[0].bookmakersByProvider;
  assert.deepEqual(bookmakersByProvider,{'odds-api-io':['bet365'],'api-football':['pinnacle','unibet']});
  assert.equal(result.events[0].canonicalDistinctBookmakers,3);
});

// ---------------------------------------------------------------------------------------------
// CTO directive 2026-08-07 (second round, issue #837): real evidence -- two separate real scans
// showed /bookmakers/selected succeeding, immediately followed (same cycle, no gap) by the
// per-candidate /odds call for that exact real roster getting odds_api_io_http_429. The account's
// real selected-bookmaker roster is static operational metadata (confirmed unchanged all
// session), so caching it removes one of the two back-to-back real odds-api.io calls entirely for
// any cycle within the cache window.
// ---------------------------------------------------------------------------------------------

test('a fresh cached selected-bookmaker roster is reused -- no /bookmakers/selected request at all',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const kv=new MemoryKV();
  await kv.put('provider:odds-api-io:selected-bookmakers:v1',JSON.stringify({fetchedAt:new Date(now-60_000).toISOString(),selected:['Bet365','Winamax FR']}));
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))throw new Error('must_not_call_bookmakers_selected_when_a_fresh_cache_exists');
    if(bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv},
    fetchImpl,
    now,
    [event(now)],
    ['Bet365','SingBet','Unibet','William Hill','Betway']
  );

  assert.equal(result.discovery.selectedBookmakersSource,'cache');
  assert.deepEqual(result.discovery.usableBookmakers,['Bet365','Winamax FR']);
  assert.equal(calls.length,1);
  assert.equal(calls[0].bookmakers,'Bet365,Winamax FR');
});

test('a real /bookmakers/selected success is cached and reused by the next call within the same process',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z';
  const kv=new MemoryKV();
  let selectedCalls=0;
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.pathname.endsWith('/bookmakers/selected')){selectedCalls++;return response({selectedBookmakers:['Bet365','Winamax FR']});}
    if(bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };
  const env={BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv};

  const first=await fetchSelectedBookmakerConsensus(adapter,env,fetchImpl,now,[event(now)],['Bet365']);
  assert.equal(first.discovery.selectedBookmakersSource,'live');
  assert.equal(selectedCalls,1);

  const second=await fetchSelectedBookmakerConsensus(adapter,env,fetchImpl,now+30_000,[event(now)],['Bet365']);
  assert.equal(second.discovery.selectedBookmakersSource,'cache');
  assert.equal(selectedCalls,1,'the second call must reuse the cached roster instead of calling /bookmakers/selected again');
});

test('an expired cached roster is not reused -- a fresh /bookmakers/selected call is made',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z';
  const kv=new MemoryKV();
  await kv.put('provider:odds-api-io:selected-bookmakers:v1',JSON.stringify({fetchedAt:new Date(now-SELECTED_BOOKMAKERS_FRESH_TTL_MS-1000).toISOString(),selected:['Bet365','Winamax FR']}));
  let selectedCalls=0;
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.pathname.endsWith('/bookmakers/selected')){selectedCalls++;return response({selectedBookmakers:['Bet365','Winamax FR']});}
    if(bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv},fetchImpl,now,[event(now)],['Bet365']);
  assert.equal(result.discovery.selectedBookmakersSource,'live');
  assert.equal(selectedCalls,1);
});

test('a real /bookmakers/selected 429 falls back to a stale cached roster instead of failing closed',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z';
  const kv=new MemoryKV();
  await kv.put('provider:odds-api-io:selected-bookmakers:v1',JSON.stringify({fetchedAt:new Date(now-SELECTED_BOOKMAKERS_FRESH_TTL_MS-1000).toISOString(),selected:['Bet365','Winamax FR']}));
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({message:'rate limited'},429);
    if(bookmakers==='Bet365,Winamax FR')return response(twoBookPayload(fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test',LIVE_KV:kv},fetchImpl,now,[event(now)],['Bet365']);
  assert.equal(result.discovery.selectedBookmakersSource,'stale_cache_after_rate_limit');
  assert.deepEqual(result.discovery.usableBookmakers,['Bet365','Winamax FR']);
});
