const test=require('node:test');
const assert=require('node:assert/strict');
const {probeBet365MultisportCoverage,limitOf,CATALOG_KEY}=require('../../src/operations/bet365-multisport-coverage-probe');

function kv(seed={}){const map=new Map(Object.entries(seed));return{async get(key){return map.get(key)||null;},async put(key,value){map.set(key,value);},map};}
function catalog(){return{schemaVersion:1,updatedAt:'2026-09-07T00:00:00Z',coverageSemantics:'PROVIDER_DISCOVERY_DOES_NOT_PROVE_BET365',sports:[
  {sportKey:'football',bet365Coverage:'UNPROVEN'},
  {sportKey:'basketball',bet365Coverage:'UNPROVEN'},
  {sportKey:'tennis',bet365Coverage:'UNPROVEN'},
  {sportKey:'baseball',bet365Coverage:'UNPROVEN'},
  {sportKey:'ice-hockey',bet365Coverage:'UNPROVEN'},
  {sportKey:'mma',bet365Coverage:'UNPROVEN'}
]};}

test('coverage probe is bounded to at most five sports',()=>{
  assert.equal(limitOf(999),5);
  assert.equal(limitOf(0),1);
  assert.equal(limitOf(undefined),3);
});

test('provider-discovered sport remains unproven when Bet365 event query is empty',async()=>{
  const store=kv({[CATALOG_KEY]:JSON.stringify(catalog())});
  const calls=[];
  const result=await probeBet365MultisportCoverage({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'secret'},{maxSports:1,nowMs:Date.parse('2026-09-07T01:00:00Z'),fetchImpl:async url=>{calls.push(new URL(url));return{ok:true,status:200,async json(){return[];}};}});
  assert.equal(result.requests,1);
  assert.equal(result.observedNow,0);
  assert.equal(calls[0].searchParams.get('bookmaker'),'Bet365');
  const saved=JSON.parse(await store.get(CATALOG_KEY));
  assert.equal(saved.sports[0].bet365Coverage,'UNPROVEN');
});

test('coverage changes to OBSERVED only after a real Bet365-filtered event exists',async()=>{
  const store=kv({[CATALOG_KEY]:JSON.stringify(catalog())});
  const result=await probeBet365MultisportCoverage({LIVE_KV:store,BETPRO_ODDS_API_IO_KEY:'secret'},{maxSports:2,nowMs:Date.parse('2026-09-07T02:00:00Z'),fetchImpl:async url=>{const sport=new URL(url).searchParams.get('sport');return{ok:true,status:200,async json(){return sport==='basketball'?[{id:'real-event'}]:[];}};}});
  assert.equal(result.requests,2);
  assert.equal(result.observedNow,1);
  const saved=JSON.parse(await store.get(CATALOG_KEY));
  assert.equal(saved.sports[0].bet365Coverage,'UNPROVEN');
  assert.equal(saved.sports[1].bet365Coverage,'OBSERVED');
  assert.equal(saved.sports[1].observedBet365At,'2026-09-07T02:00:00.000Z');
});
