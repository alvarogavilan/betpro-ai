const test=require('node:test');
const assert=require('node:assert/strict');

const resilient=require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');

function response(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});}
function moneyline(home,draw,away){return[{name:'ML',odds:[{home,draw,away}],updatedAt:'2026-08-11T16:59:00.000Z'}];}
function candidate(){return{id:'evt-1',sport:'football',competition:'La Liga',startsAt:'2026-08-11T18:00:00.000Z',homeTeam:'Real Betis',awayTeam:'Girona',status:'scheduled',odds:[]};}
function fixture(){return{fixture:{id:777,date:'2026-08-11T18:00:00.000Z'},league:{name:'La Liga'},teams:{home:{name:'Real Betis'},away:{name:'Girona'}}};}
function apiFootballOdds(){return{fixture:{id:777},league:{name:'La Liga'},update:'2026-08-11T16:59:00.000Z',bookmakers:[{id:1,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.20'},{value:'Draw',odd:'3.30'},{value:'Away',odd:'3.40'}]}]}]};}

test('the real resilient batch path completes Bet365 + Winamax with an API-Football third bookmaker',async()=>{
  const calls=[];
  const fetchImpl=async(url)=>{
    const parsed=new URL(url);calls.push(parsed.toString());
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')){
      assert.equal(parsed.searchParams.get('bookmakers'),'Bet365,Winamax FR');
      return response({updatedAt:'2026-08-11T16:59:00.000Z',bookmakers:{Bet365:moneyline(2.10,3.25,3.55),'Winamax FR':moneyline(2.12,3.20,3.50)}});
    }
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/fixtures')return response({response:[fixture()]});
    if(parsed.hostname==='v3.football.api-sports.io'&&parsed.pathname==='/odds')return response({response:[apiFootballOdds()]});
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await resilient.fetchOddsApiIoConsensusBatch({BETPRO_ODDS_API_IO_KEY:'test',BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,Date.parse('2026-08-11T17:00:00.000Z'),[candidate()]);
  assert.equal(result.discovery.batchRecoveryConnected,true);
  assert.equal(result.discovery.mode,'cross_provider_three_bookmaker_consensus');
  assert.equal(result.events.length,1);
  const books=new Set(result.events[0].odds.filter(row=>row.market==='match_winner').map(row=>row.bookmaker));
  assert.equal(books.has('Bet365'),true);
  assert.equal(books.has('Winamax FR'),true);
  assert.equal(books.has('Pinnacle'),true);
  assert.equal(books.size,3);
  assert.equal(calls.some(url=>url.includes('/odds/multi')),false,'real batch must not bypass the selected-roster recovery with the legacy multi-event request');
});
