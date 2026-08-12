const test=require('node:test');
const assert=require('node:assert/strict');
const reference=require('../../src/ingestion/api-football-bet365-reference');

const now=Date.parse('2099-01-01T12:10:00Z');
function response(payload,status=200){return{ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};}
function payload({page=1,total=1,update='2099-01-01T09:00:00Z',id=7000+page,date='2099-01-01T15:00:00Z'}={}){return{paging:{current:page,total},response:[{fixture:{id,date},league:{name:'Test League'},teams:{home:{name:`Home ${page}`},away:{name:`Away ${page}`}},update,bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]}]};}

test('Bet365-first universe reaches page 2 when page 1 is stale and recovers only the fresh quote',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),date=parsed.searchParams.get('date'),page=Number(parsed.searchParams.get('page'));
    calls.push({date,page});
    if(date==='2099-01-01')return response(payload({page,total:2,update:page===1?'2099-01-01T09:00:00Z':'2099-01-01T12:08:00Z'}));
    return response({paging:{current:1,total:1},response:[]});
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[]);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'7002');
  assert.equal(result.events[0].odds.every(row=>row.bookmaker==='Bet365'),true);
  assert.deepEqual(calls.slice(0,2).map(call=>call.page),[1,2]);
  assert.equal(result.discovery.attempts.some(item=>item.page===2&&item.ok===true),true);
});

test('Bet365-first universe hard-caps provider paging at twenty pages per date',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),page=Number(parsed.searchParams.get('page'));
    calls.push({date:parsed.searchParams.get('date'),page});
    return response({paging:{current:page,total:99},response:[]});
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[]);
  assert.equal(reference.MAX_UNIVERSE_PAGES_PER_DATE,20);
  assert.equal(calls.length,40,'two dates x twenty pages maximum');
  assert.deepEqual(calls.slice(0,20).map(call=>call.page),Array.from({length:20},(_,index)=>index+1));
  assert.deepEqual(calls.slice(20).map(call=>call.page),Array.from({length:20},(_,index)=>index+1));
  assert.equal(result.discovery.maxPagesPerDate,20);
  assert.equal(result.discovery.attempts[0].providerTotalPages,99);
  assert.equal(result.events.length,0);
});

test('rate limit on a later universe page stops safely without advancing beyond that page',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),page=Number(parsed.searchParams.get('page'));
    calls.push(page);
    if(page===1)return response(payload({page:1,total:20,update:'2099-01-01T09:00:00Z'}));
    return response({errors:{rateLimit:'Too many requests. You have exceeded the limit of requests per minute of your subscription.'}},429);
  };
  const result=await reference.fetchApiFootballBet365Reference({BETPRO_API_FOOTBALL_KEY:'test'},fetchImpl,now,[]);
  assert.equal(calls[0],1);
  assert.equal(calls.slice(1).every(page=>page===2),true,'shared backpressure may retry page 2 but pagination must never advance to page 3');
  assert.equal(calls.includes(3),false);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.rateLimited,true);
  assert.equal(result.discovery.attempts.some(item=>item.page===2&&item.ok===false&&item.rateLimited===true),true);
});
