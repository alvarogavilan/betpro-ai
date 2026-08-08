const test=require('node:test');
const assert=require('node:assert/strict');
const reference=require('../../src/ingestion/api-football-bet365-reference');

const now=Date.parse('2099-01-01T12:10:00Z');

function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}

test('isFreshBet365 accepts only real Bet365 quotes inside the unchanged 15-minute window',()=>{assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),true);assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T11:54:00Z'},now),false);assert.equal(reference.isFreshBet365({bookmaker:'Other',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),false);});

test('sameFixture tolerates harmless club-name noise but keeps kickoff matching strict',()=>{const candidate={homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:08:00Z'}),true);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:11:00Z'}),false);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee United',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:00:00Z'}),false);});

test('remapToCandidates preserves provider candidate identity while adding only matched Bet365 odds',()=>{const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[{bookmaker:'Peer A',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'}]};const refEvent={id:'api-football-fixture',homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:04:00Z',odds:[{bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:'2099-01-01T12:08:00Z'}]};const mapped=reference.remapToCandidates([refEvent],[candidate]);assert.equal(mapped.length,1);assert.equal(mapped[0].id,'the-odds-event');assert.equal(mapped[0].apiFootballReferenceEventId,'api-football-fixture');assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Bet365'),true);assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Peer A'),true);});

test('candidate-aware Bet365 fallback resolves the exact fixture first, then asks odds only for that fixture and stops after the first fresh match',async()=>{
  const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[
    {bookmaker:'Pinnacle',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'},
    {bookmaker:'Pinnacle',market:'match_winner',selection:'draw',decimalOdd:3.2,timestamp:'2099-01-01T12:09:00Z'},
    {bookmaker:'Pinnacle',market:'match_winner',selection:'away',decimalOdd:3.4,timestamp:'2099-01-01T12:09:00Z'}
  ]};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams)});
    if(parsed.pathname==='/fixtures')return response({response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}}}]});
    if(parsed.pathname==='/odds')return response({response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}},update:'2099-01-01T12:08:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]}]});
    throw new Error(`unexpected:${url}`);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.discovery.targetedCandidates,true);
  assert.equal(result.discovery.candidateMatchedEvents,1);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'the-odds-event');
  assert.equal(result.events[0].apiFootballReferenceEventId,'777');
  assert.equal(result.events[0].odds.filter(row=>row.bookmaker==='Bet365'&&row.market==='match_winner').length,3);
  assert.deepEqual(calls.map(call=>call.path),['/fixtures','/odds']);
  assert.equal(calls[0].query.date,'2099-01-01');
  assert.equal(calls[1].query.fixture,'777');
  assert.equal(calls[1].query.bookmaker,'8');
  assert.equal('date' in calls[1].query,false,'candidate-aware odds lookup must never fall back to broad page-1 date odds');
});

test('candidate-aware fallback does not spend an odds call when no exact fixture exists',async()=>{
  const calls=[];
  const candidate={id:'missing',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push(parsed.pathname);return response({response:[{fixture:{id:888,date:'2099-01-01T15:00:00Z'},teams:{home:{name:'Other'},away:{name:'Teams'}}}]});};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.targetCandidatesAttempted,0);
  assert.deepEqual(calls,['/fixtures']);
  assert.equal(result.discovery.attempts.some(item=>item.reason==='API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'),true);
});

// Issue #837 real evidence (run 31269788863): the first date's FIXTURES call succeeded with real
// rows (quota 449/450 remaining) but the second date's FIXTURES call hit a real MINUTE_RATE_LIMITED
// 429 -- the fallback must still match candidates against the date that DID succeed instead of
// discarding that real, already-paid-for response and giving up with zero attempts.
test('a rate limit on a later date does not discard an earlier date\'s real successful fixtures',async()=>{
  const candidateDay1={id:'day-1-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const candidateDay2={id:'day-2-event',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-02T15:00:00Z'};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams)});
    if(parsed.pathname==='/fixtures'&&parsed.searchParams.get('date')==='2099-01-01')return response({response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}}}]});
    if(parsed.pathname==='/fixtures'&&parsed.searchParams.get('date')==='2099-01-02')return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);
    if(parsed.pathname==='/odds')return response({response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}},update:'2099-01-01T12:08:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]}]});
    throw new Error(`unexpected:${url}`);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidateDay1,candidateDay2]);
  assert.equal(result.discovery.targetCandidatesAttempted,1);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'day-1-event');
  assert.equal(calls.filter(call=>call.path==='/fixtures').length,2,'must still request the second date once, then stop -- not skip it entirely');
  assert.equal(calls.some(call=>call.path==='/odds'),true,'must still spend the odds call on the candidate matched from the successful date');
  assert.equal(result.discovery.attempts.some(item=>item.stage==='FIXTURES'&&item.date==='2099-01-02'&&item.rateLimited===true),true,'the rate limit on the second date is still recorded in the attempts evidence trail');
});

test('a candidate whose own date never got fetched (rate limited) is reported as unavailable, not a fabricated no-match',async()=>{
  const candidateRateLimitedDate={id:'day-2-only',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-02T15:00:00Z'};
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures'&&parsed.searchParams.get('date')==='2099-01-02')return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);
    throw new Error(`unexpected:${url}`);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidateRateLimitedDate]);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.targetCandidatesAttempted,0);
  assert.equal(result.discovery.rateLimited,true,'no date ever succeeded, so the fallback honestly reports it was rate limited rather than silently reporting a clean no-match');
  assert.equal(result.discovery.attempts.some(item=>item.stage==='FIXTURE_MATCH'&&item.reason==='API_FOOTBALL_FIXTURES_UNAVAILABLE_FOR_DATE'),true);
});
