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
function candidate(index,odds=[]){return{id:`e${index}`,sport:'football',competition:'Test League',startsAt:`2099-01-01T${String(14+index).padStart(2,'0')}:00:00Z`,homeTeam:`Home ${index}`,awayTeam:`Away ${index}`,status:'scheduled',odds};}
function fixture(index){return{fixture:{id:700+index,date:`2099-01-01T${String(14+index).padStart(2,'0')}:00:00Z`},league:{name:'Test League'},teams:{home:{name:`Home ${index}`},away:{name:`Away ${index}`}}};}
function bet365Odds(index){return{response:[{...fixture(index),update:'2099-01-01T12:08:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.50'}]}]}]}]};}

test('seventh candidate with two exact complete peers is tried first instead of being lost behind the six-candidate Bet365 cap',async()=>{
  const candidates=[1,2,3,4,5,6].map(index=>candidate(index));
  candidates.push(candidate(7,[...peerRows('Pinnacle'),...peerRows('Unibet')]));
  assert.equal(resilient.bet365RecoveryPeerDepth(candidates[0]),0);
  assert.equal(resilient.bet365RecoveryPeerDepth(candidates[6]),2);
  assert.equal(resilient.bet365RecoveryFreshPeerDepth(candidates[6],now),2);
  assert.equal(resilient.prioritizeBet365RecoveryCandidates(candidates,now)[0].id,'e7');

  const oddsFixtureCalls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[1,2,3,4,5,6,7].map(fixture)});
    if(parsed.pathname==='/odds'){
      const fixtureId=Number(parsed.searchParams.get('fixture'));
      oddsFixtureCalls.push(fixtureId);
      if(fixtureId===707&&parsed.searchParams.get('bookmaker')==='8')return response(bet365Odds(7));
      return response({response:[]});
    }
    throw new Error(`unexpected:${url}`);
  };

  const result=await resilient.recoverConsensusWithoutOddsApiIo({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,candidates,{source:'test_429'});
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'e7');
  assert.deepEqual(oddsFixtureCalls,[707],'closest-to-consensus candidate must consume the first targeted Bet365 request');
  assert.equal(result.discovery.bet365RecoveryPrioritization.mode,'fresh_complete_peer_depth_then_total_depth_then_kickoff');
  assert.equal(result.discovery.bet365RecoveryPrioritization.candidatesReceived,7);
  assert.equal(result.discovery.bet365RecoveryPrioritization.topFreshPeerDepth,2);
  assert.equal(result.discovery.bet365RecoveryPrioritization.topPeerDepth,2);
  const books=new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>String(row.bookmaker).toLowerCase()));
  assert.deepEqual([...books].sort(),['bet365','pinnacle','unibet']);
});
