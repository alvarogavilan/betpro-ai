const test=require('node:test');
const assert=require('node:assert/strict');
const {fetchActiveTheOddsApiFootball}=require('../src/ingestion/the-odds-api-active-football');

const nowMs=Date.parse('2026-07-23T12:00:00.000Z');
const kickoff='2026-07-23T16:00:00.000Z';

function response(body,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>body};}
function bookmaker(key,title,home,draw,away){return{key,title,last_update:'2026-07-23T11:59:00.000Z',markets:[{key:'h2h',last_update:'2026-07-23T11:59:00.000Z',outcomes:[{name:'Qarabag FK',price:home},{name:'Draw',price:draw},{name:'CSKA Sofia',price:away}]}]};}

test('queries competition-targeted odds directly when the free events endpoint fails',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push(parsed);
    if(parsed.pathname==='/v4/sports/')return response([
      {key:'soccer_uefa_europa_league',title:'UEFA Europa League',group:'Soccer',active:true,has_outrights:false},
      {key:'soccer_norway_eliteserien',title:'Norway Eliteserien',group:'Soccer',active:true,has_outrights:false}
    ]);
    if(parsed.pathname==='/v4/sports/soccer_uefa_europa_league/events')return response({error:'temporary discovery failure'},500);
    if(parsed.pathname==='/v4/sports/soccer_norway_eliteserien/events')return response([{id:'norway',sport_key:'soccer_norway_eliteserien',sport_title:'Norway Eliteserien',commence_time:kickoff,home_team:'Other Home',away_team:'Other Away'}]);
    if(parsed.pathname==='/v4/sports/soccer_uefa_europa_league/odds/')return response([{id:'target',sport_key:'soccer_uefa_europa_league',sport_title:'UEFA Europa League',commence_time:kickoff,home_team:'Qarabag FK',away_team:'CSKA Sofia',bookmakers:[bookmaker('winamax_fr','Winamax FR',1.55,4.1,5.8),bookmaker('unibet','Unibet',1.56,4.0,5.7)]}]);
    throw new Error(`unexpected_${parsed.pathname}`);
  };
  const targets=[{id:'bet365-target',competition:'UEFA Europa League',startsAt:kickoff,homeTeam:'Qarabag FK',awayTeam:'CSKA Sofia'}];
  const result=await fetchActiveTheOddsApiFootball({BETPRO_THE_ODDS_API_KEY:'key',BETPRO_THE_ODDS_API_REGIONS:'eu,uk',BETPRO_THE_ODDS_API_MARKETS:'h2h',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'5',BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1'},fetchImpl,nowMs,targets);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].homeTeam,'Qarabag FK');
  assert.equal(new Set(result.events[0].odds.map(row=>row.bookmaker)).size,2);
  assert.equal(result.discovery.selectionMode,'competition_targeted_plus_rotating_active');
  // 2026-09-06: PR #1367 ("fix: restore minor-league coverage in PREMATCH and LIVE") deliberately
  // reserves rotating capacity for other real active leagues (here, Norway Eliteserien, which
  // this mock also serves odds for) alongside the competition-targeted recovery -- the targeted
  // league must still succeed, but it is no longer the only one queried.
  assert.ok(result.discovery.successfulSportKeys.includes('soccer_uefa_europa_league'));
  assert.equal(result.discovery.eventRequestFailures[0].sportKey,'soccer_uefa_europa_league');
});

test('still spends bounded rotating capacity on other real active competitions even when a Bet365 competition target exists',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push(parsed);
    if(parsed.pathname==='/v4/sports/')return response([
      {key:'soccer_uefa_europa_league',title:'UEFA Europa League',group:'Soccer',active:true,has_outrights:false},
      {key:'soccer_norway_eliteserien',title:'Norway Eliteserien',group:'Soccer',active:true,has_outrights:false}
    ]);
    if(parsed.pathname==='/v4/sports/soccer_uefa_europa_league/events')return response([]);
    if(parsed.pathname==='/v4/sports/soccer_norway_eliteserien/events')return response([{id:'norway',sport_key:'soccer_norway_eliteserien',sport_title:'Norway Eliteserien',commence_time:kickoff,home_team:'Other Home',away_team:'Other Away'}]);
    if(parsed.pathname==='/v4/sports/soccer_uefa_europa_league/odds/')return response([]);
    if(parsed.pathname==='/v4/sports/soccer_norway_eliteserien/odds/')return response([]);
    throw new Error(`unexpected_${parsed.pathname}`);
  };
  // 2026-09-06: PR #1367 intentionally reverses the old "zero unrelated spend" guarantee this
  // test used to assert -- ligas menores (owner priority, issue #837) now get real, bounded
  // rotating capacity even when a Bet365 competition target exists, instead of being crowded out
  // entirely. This proves that real rotating spend now happens, bounded by MAX_GUIDED_ODDS_SPORT_LIMIT.
  const result=await fetchActiveTheOddsApiFootball({BETPRO_THE_ODDS_API_KEY:'key',BETPRO_THE_ODDS_API_REGIONS:'eu,uk',BETPRO_THE_ODDS_API_MARKETS:'h2h',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'5'},fetchImpl,nowMs,[{competition:'UEFA Europa League'}]);
  assert.equal(calls.some(url=>url.pathname==='/v4/sports/soccer_norway_eliteserien/odds/'),true);
  assert.ok(calls.filter(url=>url.pathname.endsWith('/odds/')).length<=5);
});
