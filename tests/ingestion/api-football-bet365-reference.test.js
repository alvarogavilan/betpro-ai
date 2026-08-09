const test=require('node:test');
const assert=require('node:assert/strict');
const reference=require('../../src/ingestion/api-football-bet365-reference');

const now=Date.parse('2099-01-01T12:10:00Z');
function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function bet365OddsPayload({id=777,home='Dundee',away='Aberdeen',date='2099-01-01T15:00:00Z',page=1,total=1}={}){return{paging:{current:page,total},response:[{fixture:{id,date},league:{name:'Test League'},teams:{home:{name:home},away:{name:away}},update:'2099-01-01T12:08:00Z',bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]}]};}

test('isFreshBet365 accepts only real Bet365 quotes inside the unchanged 15-minute window',()=>{assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),true);assert.equal(reference.isFreshBet365({bookmaker:'Bet365',decimalOdd:2.1,timestamp:'2099-01-01T11:54:00Z'},now),false);assert.equal(reference.isFreshBet365({bookmaker:'Other',decimalOdd:2.1,timestamp:'2099-01-01T12:05:00Z'},now),false);});

test('sameFixture tolerates harmless club-name noise but keeps kickoff matching strict',()=>{const candidate={homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:08:00Z'}),true);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:11:00Z'}),false);assert.equal(reference.sameFixture(candidate,{homeTeam:'Dundee United',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:00:00Z'}),false);});

test('remapToCandidates preserves provider candidate identity while adding only matched Bet365 odds',()=>{const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[{bookmaker:'Peer A',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'}]};const refEvent={id:'api-football-fixture',homeTeam:'Dundee',awayTeam:'Aberdeen',startsAt:'2099-01-01T15:04:00Z',odds:[{bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:'2099-01-01T12:08:00Z'}]};const mapped=reference.remapToCandidates([refEvent],[candidate]);assert.equal(mapped.length,1);assert.equal(mapped[0].id,'the-odds-event');assert.equal(mapped[0].apiFootballReferenceEventId,'api-football-fixture');assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Bet365'),true);assert.equal(mapped[0].odds.some(row=>row.bookmaker==='Peer A'),true);});

test('candidate-aware Bet365 fallback requests date odds directly and locally exact-matches the fixture',async()=>{
  const candidate={id:'the-odds-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z',odds:[{bookmaker:'Pinnacle',market:'match_winner',selection:'home',decimalOdd:2.2,timestamp:'2099-01-01T12:09:00Z'}]};
  const calls=[];
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams)});if(parsed.pathname==='/odds')return response(bet365OddsPayload());throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.discovery.targetedCandidates,true);assert.equal(result.discovery.candidateMatchedEvents,1);assert.equal(result.events.length,1);assert.equal(result.events[0].id,'the-odds-event');assert.equal(result.events[0].apiFootballReferenceEventId,'777');assert.equal(result.events[0].odds.filter(row=>row.bookmaker==='Bet365'&&row.market==='match_winner').length,3);
  assert.deepEqual(calls.map(call=>call.path),['/odds']);assert.equal(calls[0].query.date,'2099-01-01');assert.equal(calls[0].query.bookmaker,'8');assert.equal(calls[0].query.page,'1');assert.equal('fixture' in calls[0].query,false);
});

test('targeted Bet365 recovery paginates until an exact fixture is found and stops immediately',async()=>{
  const candidate={id:'target',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),page=Number(parsed.searchParams.get('page'));calls.push(page);
    if(page===1){const rows=Array.from({length:10},(_,index)=>bet365OddsPayload({id:1000+index,home:`Other ${index}`,away:`Away ${index}`,page:1,total:3}).response[0]);return response({paging:{current:1,total:3},response:rows});}
    if(page===2)return response(bet365OddsPayload({id:777,page:2,total:3}));
    throw new Error(`unexpected page ${page}`);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,1);assert.equal(result.events[0].id,'target');assert.deepEqual(calls,[1,2],'must stop immediately after the exact fresh Bet365 fixture is found');
  assert.equal(result.discovery.maxTargetedOddsPagesPerDate,10);assert.equal(result.discovery.attempts.some(item=>item.stage==='ODDS_DATE'&&item.page===2&&item.ok===true),true);
});

test('candidate-aware fallback does not require fixtures discovery when no exact odds-row fixture exists',async()=>{
  const calls=[];const candidate={id:'missing',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push(parsed.pathname);return response(bet365OddsPayload({id:888,home:'Other',away:'Teams'}));};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,0);assert.equal(result.discovery.targetCandidatesAttempted,1);assert.deepEqual(calls,['/odds']);assert.equal(result.discovery.attempts.some(item=>item.stage==='CANDIDATE_MATCH'&&item.reason==='API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'),true);
});

test('a rate limit on a later date does not discard an earlier date direct odds recovery',async()=>{
  const day1={id:'day-1-event',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'};const day2={id:'day-2-event',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-02T15:00:00Z'};const calls=[];
  const fetchImpl=async url=>{const parsed=new URL(url);calls.push({path:parsed.pathname,query:Object.fromEntries(parsed.searchParams)});if(parsed.searchParams.get('date')==='2099-01-01')return response(bet365OddsPayload());if(parsed.searchParams.get('date')==='2099-01-02')return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);throw new Error(`unexpected:${url}`);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[day1,day2]);
  assert.equal(result.events.length,1);assert.equal(result.events[0].id,'day-1-event');assert.equal(calls.length,1,'successful first-date recovery returns immediately and spends no later-date request');assert.equal(calls[0].path,'/odds');
});

test('a rate-limited direct date odds request is reported honestly with zero recovered events',async()=>{
  const candidate={id:'day-2-only',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-02T15:00:00Z'};
  const fetchImpl=async url=>{const parsed=new URL(url);assert.equal(parsed.pathname,'/odds');return response({error:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'},429);};
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[candidate]);
  assert.equal(result.events.length,0);assert.equal(result.discovery.rateLimited,true);assert.equal(result.discovery.attempts.some(item=>item.stage==='ODDS_DATE'&&item.rateLimited===true),true);
});
