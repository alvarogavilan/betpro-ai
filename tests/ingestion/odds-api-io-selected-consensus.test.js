const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const {
  extractSelectedBookmakers,
  selectedConsensusNames,
  fetchSelectedBookmakerConsensus,
  installSelectedConsensusRecovery
} = require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){
  return {ok:status>=200&&status<300,status,json:async()=>payload};
}
function moneyline(updatedAt,home,draw,away){
  return [{name:'ML',updatedAt,odds:[{home,draw,away}]}];
}
function event(now){
  return {id:'event-1',startsAt:new Date(now+60*60*1000).toISOString(),homeTeam:'Home',awayTeam:'Away'};
}

test('extracts selected bookmaker names from supported response shapes',()=>{
  assert.deepEqual(extractSelectedBookmakers({bookmakers:['Bet365','Unibet','Betway']}),['Bet365','Unibet','Betway']);
  assert.deepEqual(extractSelectedBookmakers({data:{selectedBookmakers:[{name:'Bet365'},{bookmaker:'Unibet'}]}}),['Bet365','Unibet']);
  assert.deepEqual(extractSelectedBookmakers({Bet365:true,Unibet:{selected:true},Other:false}),['Bet365','Unibet']);
  assert.deepEqual(selectedConsensusNames(['Bet365','SingBet','Unibet','Betway'],['bet365','Unibet','Betway','Other']),['bet365','Unibet','Betway']);
});

test('reads account-selected bookmakers and accepts only Bet365 plus two peers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);
    calls.push({path:parsed.pathname,bookmakers:parsed.searchParams.get('bookmakers'),method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({bookmakers:['Bet365','Unibet','Betway','Other']});
    return response({updatedAt:fresh,bookmakers:{
      Bet365:moneyline(fresh,2.1,3.2,3.4),
      Unibet:moneyline(fresh,2.05,3.25,3.5),
      Betway:moneyline(fresh,2.15,3.1,3.35)
    }});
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
  assert.equal(result.events[0].odds.length,9);
  assert.equal(new Set(result.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.deepEqual(calls.map(call=>call.method),['GET','GET']);
  assert.equal(calls.some(call=>call.method==='PUT'),false);
  assert.equal(calls[1].bookmakers,'Bet365,Unibet,Betway');
});

test('fails closed when the account has fewer than three usable selected bookmakers',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),calls=[];
  const result=await fetchSelectedBookmakerConsensus(
    adapter,
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async(url,options={})=>{calls.push({url,method:options.method||'GET'});return response({bookmakers:['Bet365']});},
    now,
    [event(now)],
    ['Bet365','Unibet','Betway']
  );

  assert.equal(result.events.length,0);
  assert.equal(result.discovery.selectionInsufficient,true);
  assert.deepEqual(result.discovery.usableBookmakers,['Bet365']);
  assert.equal(calls.length,1);
  assert.equal(calls[0].method,'GET');
});

test('wrapper recovers a hardcoded bundle 403 with the selected account set',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z',calls=[];
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({path:parsed.pathname,bookmakers,method:options.method||'GET'});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Unibet','Betway']});
    if(bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle not available'},403);
    if(bookmakers==='Bet365,Unibet,Betway')return response({updatedAt:fresh,bookmakers:{
      Bet365:moneyline(fresh,2.1,3.2,3.4),
      Unibet:moneyline(fresh,2.05,3.25,3.5),
      Betway:moneyline(fresh,2.15,3.1,3.35)
    }});
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'},
    fetchImpl,
    now,
    [event(now)]
  );

  assert.equal(result.events.length,1);
  assert.equal(result.discovery.mode,'account_selected_multi_bookmaker_consensus');
  assert.equal(result.discovery.capabilityBlocked,false);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,1);
  assert.deepEqual(calls.map(call=>call.bookmakers),[
    'Bet365,SingBet,Unibet,William Hill,Betway',
    null,
    'Bet365,Unibet,Betway'
  ]);
  assert.equal(calls.every(call=>call.method==='GET'),true);
});

test('wrapper preserves the original capability blocker when the selected endpoint is unavailable',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z');
  const result=await adapter.fetchOddsApiIoConsensusFeed(
    {BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'1'},
    async url=>{
      const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
      if(bookmakers)return response({message:'bundle not available'},403);
      throw new Error('selected_endpoint_unavailable');
    },
    now,
    [event(now)]
  );
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.capabilityBlocked,true);
  assert.equal(result.discovery.selectedBookmakerConsensus.eventsAccepted,0);
  assert.equal(result.discovery.selectedBookmakerConsensus.failures[0].reason,'SELECTED_BOOKMAKERS_UNAVAILABLE');
});