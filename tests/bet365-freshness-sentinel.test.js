import test from 'node:test';
import assert from 'node:assert/strict';
import { freshSignature, runBet365FreshnessSentinel, markBet365FreshnessTriggered, SENTINEL_TRIGGER_KEY } from '../src/operations/bet365-freshness-sentinel.js';

function kv(){
  const store=new Map();
  return {
    store,
    async get(key){return store.get(key)??null;},
    async put(key,value){store.set(key,String(value));}
  };
}

const NOW=Date.parse('2026-08-11T10:00:00Z');
const EVENT={
  id:'api-football-1',homeTeam:'Alpha',awayTeam:'Beta',startsAt:'2026-08-11T15:00:00Z',
  odds:[{bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:'2026-08-11T09:58:00Z'}]
};

test('fresh signature changes when the Bet365 quote timestamp changes',()=>{
  const first=freshSignature([EVENT]);
  const second=freshSignature([{...EVENT,odds:[{...EVENT.odds[0],timestamp:'2026-08-11T09:59:00Z'}]}]);
  assert.ok(first);
  assert.notEqual(first,second);
});

test('sentinel requests a PREMATCH promotion only for a new fresh Bet365 observation',async()=>{
  const LIVE_KV=kv(),env={BETPRO_API_FOOTBALL_KEY:'KEY',LIVE_KV};
  const referenceFetcher=async()=>({source:'api-football-bet365',events:[EVENT],discovery:{attempted:true}});
  const first=await runBet365FreshnessSentinel(env,async()=>{},NOW,referenceFetcher);
  assert.equal(first.freshEvents,1);
  assert.equal(first.shouldTriggerPrematch,true);
  await markBet365FreshnessTriggered(env,first.signature,NOW);
  assert.ok(await LIVE_KV.get(SENTINEL_TRIGGER_KEY));
  const duplicate=await runBet365FreshnessSentinel(env,async()=>{},NOW+60_000,referenceFetcher);
  assert.equal(duplicate.freshEvents,1);
  assert.equal(duplicate.shouldTriggerPrematch,false);
});

test('sentinel remains fail-closed when API-Football has no fresh Bet365 events',async()=>{
  const LIVE_KV=kv(),env={BETPRO_API_FOOTBALL_KEY:'KEY',LIVE_KV};
  const result=await runBet365FreshnessSentinel(env,async()=>{},NOW,async()=>({source:'api-football-bet365',events:[],discovery:{attempted:true}}));
  assert.equal(result.freshEvents,0);
  assert.equal(result.shouldTriggerPrematch,false);
  assert.equal(result.signature,null);
});
