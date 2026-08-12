const test=require('node:test');
const assert=require('node:assert/strict');
const reference=require('../../src/ingestion/api-football-bet365-reference');

const now=Date.parse('2099-01-01T12:10:00Z');
function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function fixturesPayload({id=777,home='Dundee',away='Aberdeen',date='2099-01-01T15:00:00Z'}={}){return{response:[{fixture:{id,date},league:{name:'Test League'},teams:{home:{name:home},away:{name:away}}}]};}
function bet365OddsPayload({id=777,home='Dundee',away='Aberdeen',date='2099-01-01T15:00:00Z'}={}){return{response:[{fixture:{id,date},league:{name:'Test League'},teams:{home:{name:home},away:{name:away}},update:'2099-01-01T12:08:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]}]};}

test('isFreshBet365 uses API-Football PREMATCH three-hour provider window without weakening bookmaker identity',()=>{assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),true);assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T09:11:00Z'},now),true);assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T09:09:00Z'},now),false);assert.equal(reference.isFreshBet365({bookmaker:'Other',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),false);});

test('sameFixture tolerates harmless club-name noise but keeps kickoff matching strict',()=>{const candidate={homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:08:00Z'}),true);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:11:00Z'}),false);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee United',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:00:00Z'}),false);});

test('remapToCandidates preserves provider candidate identity while adding only matched Bet365 odds',()=>{const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[{bookmaker:'Peer A',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'}]};const refEvent={id:'api-football-fixture',homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:04:00Z',odds:[{bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:'2099-01-01T12:08:00Z'}]};const mapped=reference.remapToCandidates([refEvent],[candidate]);assert.equal(mapped.length,1);assert.equal(mapped[0].id,'the-odds-event');assert.equal(mapped[0].apiFootballReferenceEventId,'api-football-fixture');assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Bet365'),true);assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Peer A'),true);});

// 2026-08-09 (issue #837, PR #921 real production evidence): the targeted recovery now resolves
// the exact real fixture ID via /fixtures?date=X first (mirroring api-football-third-bookmaker.js,
// the sibling module that already proved this pattern), then requests /odds?fixture=ID&bookmaker=8
// directly -- one fixtures request plus one targeted odds request per candidate, instead of
// paginating every Bet365-quoted fixture on that date hoping to find a match.
test('candidate-aware Bet365 fallback resolves the exact fixture ID first, then requests Bet365 odds by fixture directly',async()=>{
  const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[{bookmaker:'Pinnacle',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'}]};
  const calls=[];
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams)});if(parsed.pathname==='/fixtures')return response(fixturesPayload());if(parsed.pathname==='/odds')return response(bet365OddsPayload());throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.discovery.targetedCandidates,true);assert.equal(result.discovery.candidateMatchedEvents,1);assert.equal(result.events.length,1);assert.equal(result.events[0].id,'the-odds-event');assert.equal(result.events[0].apiFootballReferenceEventId,'777');assert.equal(result.events[0].odds.filter(row=>row.bookmaker==='Bet365'&&row.market==='match_winner').length,3);
  assert.deepEqual(calls.map(call=>call.path),['/fixtures','/odds']);
  assert.equal(calls[0].query.date,'2099-01-01');
  assert.equal(calls[1].query.fixture,'777');assert.equal(calls[1].query.bookmaker,'8');assert.equal(calls[1].query.page,'1');assert.equal('date' in calls[1].query,false);
});

test('reuses the same fixtures response for multiple same-date candidates without a second /fixtures request',async()=>{
  const day1a={id:'day1-a',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const day1b={id:'day1-b',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-01T17:00:00Z'};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push(parsed.pathname);
    if(parsed.pathname==='/fixtures')return response({response:[fixturesPayload().response[0],fixturesPayload({id:888,home:'Celtic',away:'Rangers'}).response[0]]});
    if(parsed.pathname==='/odds'){const fixtureId=Number(parsed.searchParams.get('fixture'));return response(bet365OddsPayload({id:fixtureId,home:fixtureId===777?'Dundee':'Celtic',away:fixtureId===777?'Aberdeen':'Rangers'}));}
    throw new Error(`unexpected:${url}`);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[day1a,day1b]);
  assert.equal(result.events.length,1,'stops immediately after the first candidate matches');
  assert.deepEqual(calls,['/fixtures','/odds'],'the single /fixtures response is reused across candidates on the same date');
});

test('candidate-aware fallback reports honestly when no exact fixture exists in the date catalogue',async()=>{
  const calls=[];const candidate={id:'missing',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push(parsed.pathname);if(parsed.pathname==='/fixtures')return response(fixturesPayload({id:888,home:'Other',away:'Teams'}));throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,0);assert.equal(result.discovery.targetCandidatesAttempted,1);assert.deepEqual(calls,['/fixtures'],'no odds request is made when the fixture catalogue has no exact match');assert.equal(result.discovery.attempts.some(item=>item.stage==='CANDIDATE_MATCH'&&item.reason==='API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'),true);
});

// 2026-08-09 (issue #837, CEO architectural directive): this is the CEO's #1 priority real
// consumer -- targeted Bet365 recovery must go out through the configured dedicated proxy IP
// instead of Cloudflare Workers' shared egress IP pool, using the exact same API key and
// endpoints/parameters, only the network path changes.
test('candidate-aware Bet365 fallback routes both /fixtures and /odds through the configured API-Football proxy base URL',async()=>{
  const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const calls=[];
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push({origin:parsed.origin,path:parsed.pathname});if(parsed.pathname==='/fixtures')return response(fixturesPayload());if(parsed.pathname==='/odds')return response(bet365OddsPayload());throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_PROXY_BASE_URL:'https://api-football-proxy.example.com'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,1,'the proxy must not change what counts as a matched candidate');
  assert.deepEqual(calls.map(call=>call.origin),['https://api-football-proxy.example.com','https://api-football-proxy.example.com']);
});

test('candidate-aware Bet365 fallback uses the official endpoint directly when no proxy is configured',async()=>{
  const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const calls=[];
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push(parsed.origin);if(parsed.pathname==='/fixtures')return response(fixturesPayload());if(parsed.pathname==='/odds')return response(bet365OddsPayload());throw new Error(`unexpected:${url}`);};
  await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.deepEqual(calls,['https://v3.football.api-sports.io','https://v3.football.api-sports.io']);
});

test('a rate limit on a later date does not discard an earlier date direct odds recovery',async()=>{
  const day1={id:'day-1-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};const day2={id:'day-2-event',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-02T15:00:00Z'};const calls=[];
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams)});if(parsed.pathname==='/fixtures'&&parsed.searchParams.get('date')==='2099-01-01')return response(fixturesPayload());if(parsed.pathname==='/odds')return response(bet365OddsPayload());if(parsed.pathname==='/fixtures'&&parsed.searchParams.get('date')==='2099-01-02')return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[day1,day2]);
  assert.equal(result.events.length,1);assert.equal(result.events[0].id,'day-1-event');assert.equal(calls.length,2,'successful first-date recovery returns immediately and spends no later-date request');assert.deepEqual(calls.map(call=>call.path),['/fixtures','/odds']);
});

test('a rate-limited fixtures lookup is reported honestly with zero recovered events',async()=>{
  const candidate={id:'day-2-only',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-02T15:00:00Z'};
  const fetchImpl=async url=>{const parsed=new URL(url);assert.equal(parsed.pathname,'/fixtures');return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,0);assert.equal(result.discovery.rateLimited,true);assert.equal(result.discovery.attempts.some(item=>item.stage==='FIXTURES'&&item.rateLimited===true),true);
});

test('a rate-limited odds-by-fixture request is reported honestly with zero recovered events',async()=>{
  const candidate={id:'target',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const fetchImpl=async url=>{const parsed=new URL(url);if(parsed.pathname==='/fixtures')return response(fixturesPayload());if(parsed.pathname==='/odds')return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,0);assert.equal(result.discovery.rateLimited,true);assert.equal(result.discovery.attempts.some(item=>item.stage==='ODDS_FIXTURE'&&item.rateLimited===true),true);
});

// 2026-08-09 (issue #837, PR #922 real production evidence, run 31328794007): a clean-timing
// real cycle showed the first 2 same-date candidates both fail the unchanged 15-minute freshness
// gate honestly (stale/missing Bet365 quotes) while real per-minute headroom remained -- proving
// the old per-date cap of 2 gave up before exhausting real candidates that had a chance at a
// genuinely fresh quote. MAX_TARGETED_CANDIDATES now allows trying a 3rd same-date candidate
// without touching MAX_QUOTE_AGE_MS or any bookmaker-count threshold.
test('does not give up after 2 same-date candidates: keeps trying until a genuinely fresh Bet365 quote is found',async()=>{
  const staleCandidate1={id:'stale-1',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const staleCandidate2={id:'stale-2',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-01T15:00:00Z'};
  const freshCandidate={id:'fresh-3',homeTeam:'Hearts',awayTeam:'Hibs',startsAt:'2099-01-01T15:00:00Z'};
  const fixturesResponse={response:[
    fixturesPayload({id:777,home:'Dundee',away:'Aberdeen'}).response[0],
    fixturesPayload({id:888,home:'Celtic',away:'Rangers'}).response[0],
    fixturesPayload({id:999,home:'Hearts',away:'Hibs'}).response[0]
  ]};
  const staleOdds=fixtureId=>({response:[{fixture:{id:fixtureId,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'x'},away:{name:'y'}},update:'2099-01-01T09:00:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'}]}]}]}]});
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);calls.push(parsed.pathname+':'+(parsed.searchParams.get('fixture')||''));
    if(parsed.pathname==='/fixtures')return response(fixturesResponse);
    if(parsed.pathname==='/odds'){
      const fixtureId=Number(parsed.searchParams.get('fixture'));
      if(fixtureId===999)return response(bet365OddsPayload({id:999,home:'Hearts',away:'Hibs'}));
      return response(staleOdds(fixtureId));
    }
    throw new Error(`unexpected:${url}`);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[staleCandidate1,staleCandidate2,freshCandidate]);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'fresh-3');
  assert.deepEqual(calls,['/fixtures:','/odds:777','/odds:888','/odds:999']);
  const staleMatches=result.discovery.attempts.filter(item=>item.stage==='CANDIDATE_MATCH'&&item.reason==='API_FOOTBALL_BET365_QUOTE_STALE');
  assert.equal(staleMatches.length,2);
  assert.equal(staleMatches.every(item=>item.rawBet365.bet365BookmakerPresent===true&&item.rawBet365.freshWithinProviderWindow===false),true);
});
