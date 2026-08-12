const test=require('node:test');
const assert=require('node:assert/strict');

const resilient=require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');

const now=Date.parse('2099-01-01T12:10:00Z');
function response(payload,status=200,headers={}){return new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json',...headers}});}
function peerRows(bookmaker,home,draw,away){return[
  {bookmaker,market:'match_winner',selection:'home',decimalOdd:home,timestamp:'2099-01-01T12:09:00Z'},
  {bookmaker,market:'match_winner',selection:'draw',decimalOdd:draw,timestamp:'2099-01-01T12:09:00Z'},
  {bookmaker,market:'match_winner',selection:'away',decimalOdd:away,timestamp:'2099-01-01T12:09:00Z'}
];}
function candidate(){return{id:'evt-429',sport:'football',competition:'La Liga',startsAt:'2099-01-01T15:00:00Z',homeTeam:'Real Betis',awayTeam:'Girona',status:'scheduled',odds:[...peerRows('Pinnacle',2.2,3.3,3.4),...peerRows('Unibet',2.18,3.28,3.45)]};}
function fixture(){return{fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'La Liga'},teams:{home:{name:'Real Betis'},away:{name:'Girona'}}};}
function bet365Odds(){return{response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'La Liga'},teams:{home:{name:'Real Betis'},away:{name:'Girona'}},update:'2099-01-01T12:08:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.50'}]}]}]}]};}

test('selected price 429 uses one reset-aware multi probe then Bet365-first fallback when reset is outside bound',async()=>{
  let oddsApiPriceCalls=0;
  let oddsApiMultiCalls=0;
  let targetedBet365Calls=0;
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push(parsed.toString());
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds/multi')){oddsApiMultiCalls++;return response({error:'rate limited'},429,{'retry-after':'120','x-ratelimit-limit':'5000','x-ratelimit-remaining':'0'});}
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')){oddsApiPriceCalls++;return response({error:'rate limited'},429,{'retry-after':'120'});}
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds'){
      if(parsed.searchParams.get('bookmaker')==='8'){targetedBet365Calls++;return response(bet365Odds());}
      return response({response:[]});
    }
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS:'4'},fetchImpl,now,[candidate()]);
  assert.equal(result.discovery.batchRecoveryConnected,true);
  assert.equal(result.discovery.recoveryTriggeredBy,'selected_price_429_reset_aware_multi');
  assert.equal(oddsApiPriceCalls,1,'selected path makes only its first price request');
  assert.equal(oddsApiMultiCalls,1,'far reset allows one multi probe and zero same-cycle retry');
  assert.equal(result.discovery.rateLimitRetry.attempted,false);
  assert.equal(result.discovery.rateLimitRetry.reason,'RESET_OUTSIDE_BOUNDED_WAIT');
  assert.equal(targetedBet365Calls,1,'recovery must explicitly request API-Football bookmaker=8');
  assert.equal(result.events.length,1);
  const books=new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>String(row.bookmaker).toLowerCase()));
  assert.equal(books.has('bet365'),true);
  assert.equal(books.has('pinnacle'),true);
  assert.equal(books.has('unibet'),true);
  assert.ok(books.size>=3);
  assert.equal(calls.filter(url=>url.includes('api.odds-api.io/v3/odds')).length,2);
});
