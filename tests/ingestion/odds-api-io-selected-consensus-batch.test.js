const assert=require('node:assert/strict');
const test=require('node:test');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {fetchSelectedBookmakerConsensus}=require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function moneyline(updatedAt,home,draw,away){return[{name:'ML',updatedAt,odds:[{home,draw,away}]}];}
function twoBookPayload(id,fresh){return{id,updatedAt:fresh,bookmakers:{Bet365:moneyline(fresh,2.1,3.2,3.4),'Winamax FR':moneyline(fresh,2.08,3.22,3.45)}};}
function candidate(now,index){return{id:`event-${index}`,competition:'Test League',startsAt:new Date(now+(60+index)*60*1000).toISOString(),homeTeam:`Home ${index}`,awayTeam:`Away ${index}`};}

test('12 selected-consensus candidates use two /odds/multi price calls and zero single-event /odds calls',async()=>{
  const now=Date.parse('2026-08-08T16:00:00.000Z'),fresh='2026-08-08T15:59:00.000Z';
  const candidates=Array.from({length:12},(_,index)=>candidate(now,index+1));
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push({path:parsed.pathname,eventId:parsed.searchParams.get('eventId'),eventIds:parsed.searchParams.get('eventIds'),bookmakers:parsed.searchParams.get('bookmakers')});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.pathname.endsWith('/odds/multi')){
      const ids=parsed.searchParams.get('eventIds').split(',');
      assert.ok(ids.length<=10,'provider batch must never exceed its 10-event contract');
      assert.equal(parsed.searchParams.get('bookmakers'),'Bet365,Winamax FR');
      return response(ids.map(id=>twoBookPayload(id,fresh)));
    }
    if(parsed.pathname.endsWith('/odds'))throw new Error('single-event odds call must not be used for a 12-candidate scan');
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,now,candidates,['Bet365','Winamax FR']);
  const multiCalls=calls.filter(call=>call.path.endsWith('/odds/multi'));
  const singleCalls=calls.filter(call=>call.path.endsWith('/odds'));

  assert.equal(result.discovery.batchRequest,true);
  assert.equal(result.discovery.oddsApiIoPriceRequests,2);
  assert.equal(result.discovery.candidatesExamined,12);
  assert.equal(multiCalls.length,2);
  assert.deepEqual(multiCalls.map(call=>call.eventIds.split(',').length),[10,2]);
  assert.equal(singleCalls.length,0);
  assert.equal(result.events.length,0,'two bookmakers must still fail closed; batching never relaxes MIN_VALID_BOOKMAKERS=3');
});

test('exactly 10 selected-consensus candidates use one /odds/multi request and zero single-event requests',async()=>{
  const now=Date.parse('2026-08-08T16:00:00.000Z'),fresh='2026-08-08T15:59:00.000Z';
  const candidates=Array.from({length:10},(_,index)=>candidate(now,index+1));
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push({path:parsed.pathname,eventId:parsed.searchParams.get('eventId'),eventIds:parsed.searchParams.get('eventIds')});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.pathname.endsWith('/odds/multi')){
      const ids=parsed.searchParams.get('eventIds').split(',');
      assert.equal(ids.length,10,'exact provider capacity should be served by one batch');
      return response(ids.map(id=>twoBookPayload(id,fresh)));
    }
    if(parsed.pathname.endsWith('/odds'))throw new Error('single-event odds call must not be used at exact batch capacity');
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,now,candidates,['Bet365','Winamax FR']);
  assert.equal(result.discovery.batchRequest,true);
  assert.equal(result.discovery.oddsApiIoPriceRequests,1);
  assert.equal(result.discovery.candidatesExamined,10);
  assert.equal(calls.filter(call=>call.path.endsWith('/odds/multi')).length,1);
  assert.equal(calls.filter(call=>call.path.endsWith('/odds')).length,0);
  assert.equal(result.events.length,0,'batch threshold change must not relax three-bookmaker consensus');
});

test('9 selected-consensus candidates preserve the individual request path below batch capacity',async()=>{
  const now=Date.parse('2026-08-08T16:00:00.000Z'),fresh='2026-08-08T15:59:00.000Z';
  const candidates=Array.from({length:9},(_,index)=>candidate(now,index+1));
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push(parsed.pathname);
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.pathname.endsWith('/odds/multi'))throw new Error('multi request must not be used below provider batch capacity');
    if(parsed.pathname.endsWith('/odds'))return response(twoBookPayload(parsed.searchParams.get('eventId'),fresh));
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,now,candidates,['Bet365','Winamax FR']);
  assert.equal(result.discovery.batchRequest,false);
  assert.equal(result.discovery.oddsApiIoPriceRequests,9);
  assert.equal(result.discovery.candidatesExamined,9);
  assert.equal(calls.filter(path=>path.endsWith('/odds/multi')).length,0);
  assert.equal(calls.filter(path=>path.endsWith('/odds')).length,9);
  assert.equal(result.events.length,0,'below-threshold behavior must remain fail-closed');
});

test('a 429 on the first /odds/multi call fails closed after exactly one price request and never falls back to per-event calls',async()=>{
  const now=Date.parse('2026-08-08T16:00:00.000Z');
  const candidates=Array.from({length:12},(_,index)=>candidate(now,index+1));
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push(parsed.pathname);
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR']});
    if(parsed.pathname.endsWith('/odds/multi'))return response({message:'rate limited'},429);
    if(parsed.pathname.endsWith('/odds'))throw new Error('must_not_fallback_to_single_event_odds_after_batch_429');
    throw new Error(`unexpected_request:${url}`);
  };

  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,now,candidates,['Bet365','Winamax FR']);
  assert.equal(result.discovery.batchRequest,true);
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(result.discovery.oddsApiIoPriceRequests,1);
  assert.equal(calls.filter(path=>path.endsWith('/odds/multi')).length,1);
  assert.equal(calls.filter(path=>path.endsWith('/odds')).length,0);
  assert.equal(result.events.length,0);
});
