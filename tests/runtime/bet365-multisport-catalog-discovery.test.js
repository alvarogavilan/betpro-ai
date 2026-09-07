const assert=require('node:assert/strict');
const test=require('node:test');

function kv(){const map=new Map();return {map,async get(key){return map.has(key)?map.get(key):null;},async put(key,value){map.set(key,value);}};}

test('provider discovery remains Bet365-unproven and preserves prior observed coverage',async()=>{
  const mod=await import('../../src/operations/bet365-multisport-catalog-discovery.js');
  const store=kv();
  store.map.set(mod.CATALOG_KEY,JSON.stringify({sports:[{sportKey:'basketball',bet365Coverage:'OBSERVED',observedBet365At:'2026-09-01T00:00:00.000Z'}]}));
  let requested='';
  const fetchImpl=async url=>{requested=String(url);return {ok:true,status:200,async json(){return [{key:'basketball',name:'Basketball'},{key:'tennis',name:'Tennis'}];}};};
  const result=await mod.discoverBet365MultisportCatalog({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'secret-key'},{fetchImpl,nowMs:Date.parse('2026-09-07T04:30:00Z')});
  assert.equal(result.ok,true);assert.equal(result.sportsDiscovered,2);assert.equal(result.bet365Observed,1);
  assert.match(requested,/\/sports/);assert.match(requested,/apiKey=secret-key/);
  const catalog=JSON.parse(store.map.get(mod.CATALOG_KEY));
  const basketball=catalog.sports.find(row=>row.sportKey==='basketball');
  const tennis=catalog.sports.find(row=>row.sportKey==='tennis');
  assert.equal(basketball.bet365Coverage,'OBSERVED');assert.equal(basketball.observedBet365At,'2026-09-01T00:00:00.000Z');
  assert.equal(tennis.bet365Coverage,'UNPROVEN');assert.equal(catalog.coverageSemantics,'PROVIDER_DISCOVERY_DOES_NOT_PROVE_BET365');
});

test('catalog discovery fails closed on provider error',async()=>{
  const mod=await import('../../src/operations/bet365-multisport-catalog-discovery.js');
  const store=kv();
  const result=await mod.discoverBet365MultisportCatalog({LIVE_KV:store},{fetchImpl:async()=>({ok:false,status:429,async json(){return {};}}),nowMs:Date.parse('2026-09-07T04:31:00Z')});
  assert.equal(result.ok,false);assert.equal(result.httpStatus,429);assert.equal(result.sportsDiscovered,0);
  const status=JSON.parse(store.map.get(mod.STATUS_KEY));assert.equal(status.ok,false);
});
