import test from 'node:test';
import assert from 'node:assert/strict';
import { reservePrivateReviewNotification } from '../../src/operations/private-review-delivery-policy.js';

function memoryKv(){
  const store=new Map();
  return {
    async get(key){ return store.get(key) ?? null; },
    async put(key,value){ store.set(key,value); },
    async delete(key){ store.delete(key); }
  };
}

const record={
  recordId:'record-1',
  state:'SHADOW_PENDING_HUMAN_REVIEW',
  fixtureId:'fixture-1',
  market:'match_winner',
  selection:'home',
  odds:2.1
};

for(const live of [true,false]){
  test(`reserves one private review notification for ${live?'live':'prematch'} candidates`,async()=>{
    const LIVE_KV=memoryKv();
    const publication={
      fixtureId:'fixture-1',
      homeTeam:'Betis',
      awayTeam:'Sevilla',
      market:'match_winner',
      selection:'home',
      odds:2.1,
      live,
      startsAt:live ? null : new Date(Date.now()+60*60*1000).toISOString()
    };

    const first=await reservePrivateReviewNotification({LIVE_KV},record,publication);
    const second=await reservePrivateReviewNotification({LIVE_KV},record,publication);

    assert.equal(first.ok,true);
    assert.equal(first.duplicate,false);
    assert.equal(second.ok,true);
    assert.equal(second.duplicate,true);
  });
}
