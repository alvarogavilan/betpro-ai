const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../src/operations/manual-prematch-market-audit.js?bet365Inventory=${sequence}`);}
function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},async list({prefix=''}={}){return{keys:[...values.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};},values};}
function response(status,payload){return{ok:status>=200&&status<300,status,headers:{get(){return null;}},async json(){return payload;}};}

const nowMs=Date.parse('2026-09-06T20:00:00Z');
const kickoff='2026-09-06T21:30:00.000Z';

test('Bet365-only full-market inventory initializes from Bet365 catalog without peer-provider calls',async()=>{
  const {initializeState,INVENTORY_KEY}=await loadAudit();
  const store=memoryStore(),calls=[];
  const fetchImpl=async input=>{
    const url=new URL(input);calls.push(url);
    assert.equal(url.hostname,'api.odds-api.io');
    assert.equal(url.pathname,'/v3/events');
    assert.equal(url.searchParams.get('bookmaker'),'Bet365');
    return response(200,[{id:'bot-1',date:kickoff,home:'Botafogo',away:'Palmeiras',league:{name:'Brazil Serie A'}}]);
  };
  const state=await initializeState({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'io-key'},fetchImpl,nowMs);
  assert.equal(calls.length,1);
  assert.equal(state.status,'pending');
  assert.equal(state.catalog.length,1);
  assert.equal(state.catalog[0].homeTeam,'Botafogo');
  assert.equal(state.peerDiscovery.reason,'BET365_ONLY_FULL_MARKET_INVENTORY');
  assert.ok(store.values.has(INVENTORY_KEY));
});

test('manual audit step fetches Bet365 full markets and remains dry/human-reviewed',async()=>{
  const {runManualPrematchAuditStep,INVENTORY_KEY}=await loadAudit();
  const store=memoryStore(),calls=[];
  const fetchImpl=async input=>{
    const url=new URL(input);calls.push(url);
    if(url.pathname==='/v3/events')return response(200,[{id:'bot-1',date:kickoff,home:'Botafogo',away:'Palmeiras',league:{name:'Brazil Serie A'}}]);
    if(url.pathname==='/v3/odds/multi')return response(200,[{id:'bot-1',home:'Botafogo',away:'Palmeiras',updatedAt:'2026-09-06T20:00:00.000Z',bookmakers:{Bet365:[
      {name:'Botafogo Cards',updatedAt:'2026-09-06T20:00:00.000Z',odds:[{selection:'Over 2.5',odds:'1.72'},{selection:'Under 2.5',odds:'2.00'}]},
      {name:'Total Cards',updatedAt:'2026-09-06T20:00:00.000Z',odds:[{selection:'Over 4.5',odds:'1.61'},{selection:'Under 4.5',odds:'2.20'}]}
    ]}}]);
    throw new Error(`unexpected_${url.pathname}`);
  };
  const result=await runManualPrematchAuditStep({env:{LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'io-key',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'10'},fetchImpl,nowMs});
  assert.equal(result.ok,true);
  assert.ok(calls.some(url=>url.pathname==='/v3/events'));
  assert.ok(calls.some(url=>url.pathname==='/v3/odds/multi'));
  const inventory=JSON.parse(store.values.get(INVENTORY_KEY));
  const bot=inventory.events.find(e=>e.id==='bot-1');
  assert.ok(bot.odds.some(q=>q.family==='team_cards'&&q.team==='home'&&q.selection==='under'&&q.line===2.5&&q.decimalOdd===2));
  assert.equal(result.publicStatus.safety.dryRun,true);
  assert.equal(result.publicStatus.safety.humanReviewRequired,true);
  assert.equal(result.publicStatus.inventory.bet365Only,true);
});
