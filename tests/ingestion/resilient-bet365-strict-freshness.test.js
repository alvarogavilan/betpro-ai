const test=require('node:test');
const assert=require('node:assert/strict');
const resilient=require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');

const now=Date.parse('2099-01-01T12:10:00Z');
function response(payload,status=200){return new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json'}});}
function peerRows(bookmaker){return[
  {bookmaker,market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'},
  {bookmaker,market:'match_winner',selection:'draw',decimalOdd:3.3,timestamp:'2099-01-01T12:09:00Z'},
  {bookmaker,market:'match_winner',selection:'away',decimalOdd:3.4,timestamp:'2099-01-01T12:09:00Z'}
];}
function candidate(index,hour){return{id:`e${index}`,sport:'football',competition:'Test League',startsAt:`2099-01-01T${hour}:00:00Z`,homeTeam:`Home ${index}`,awayTeam:`Away ${index}`,status:'scheduled',odds:[...peerRows('Pinnacle'),...peerRows('Unibet')]};}
function fixture(index,hour){return{fixture:{id:700+index,date:`2099-01-01T${hour}:00:00Z`},league:{name:'Test League'},teams:{home:{name:`Home ${index}`},away:{name:`Away ${index}`}}};}
function bet365Odds(index,hour,update){return{response:[{...fixture(index,hour),update,bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.50'}]}]}]}]};}

test('strict pick recovery skips provider-fresh Bet365 older than 900s and keeps searching',async()=>{
  const candidates=[candidate(1,'14'),candidate(2,'15')];
  const oddsFixtureCalls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[fixture(1,'14'),fixture(2,'15')]});
    if(parsed.pathname==='/odds'){
      const fixtureId=Number(parsed.searchParams.get('fixture'));
      oddsFixtureCalls.push(fixtureId);
      if(fixtureId===701)return response(bet365Odds(1,'14','2099-01-01T11:40:00Z'));
      if(fixtureId===702)return response(bet365Odds(2,'15','2099-01-01T12:08:00Z'));
    }
    throw new Error(`unexpected:${url}`);
  };

  const result=await resilient.recoverConsensusWithoutOddsApiIo({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,candidates,{source:'test_429'});

  assert.deepEqual(oddsFixtureCalls,[701,702],'a 30-minute Bet365 quote must not stop the bounded search before a fresh candidate');
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'e2');
  assert.equal(result.discovery.apiFootballBet365Fallback.maxQuoteAgeMs,15*60*1000);

  const stale=result.discovery.apiFootballBet365Fallback.attempts.find(item=>item.stage==='CANDIDATE_MATCH'&&item.candidateId==='e1');
  assert.ok(stale);
  assert.equal(stale.reason,'API_FOOTBALL_BET365_QUOTE_STALE');
  assert.equal(stale.requestedMaxQuoteAgeMs,15*60*1000);
  assert.equal(stale.rawBet365.freshWithinProviderWindow,true,'provider capability may still regard the quote as available');
  assert.equal(stale.rawBet365.freshWithin900s,false,'pick recovery must enforce the stricter global window');

  const books=new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>String(row.bookmaker).toLowerCase()));
  assert.deepEqual([...books].sort(),['bet365','pinnacle','unibet']);
});
