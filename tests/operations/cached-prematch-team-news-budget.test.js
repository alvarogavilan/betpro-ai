import test from 'node:test';
import assert from 'node:assert/strict';
import { followUpCachedPrematchReview, FEED_RESULT_CACHE_KEY } from '../../src/operations/cached-prematch-review-followup.js';

function kvWithFeed(feed){
  const values=new Map([[FEED_RESULT_CACHE_KEY,JSON.stringify(feed)]]);
  return{
    async get(key){return values.get(key)??null;},
    async put(key,value){values.set(key,value);}
  };
}
function candidate(id,kickoff){return{eventId:id,fixture:{kickoff}};}

test('bounds API-Football team-news checks and prioritizes nearest kickoffs',async()=>{
  const checked=[];
  const env={
    LIVE_KV:kvWithFeed({picks:[
      candidate('late','2026-07-27T22:00:00.000Z'),
      candidate('first','2026-07-27T18:00:00.000Z'),
      candidate('second','2026-07-27T19:00:00.000Z'),
      candidate('third','2026-07-27T20:00:00.000Z')
    ]}),
    BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE:'25'
  };
  const result=await followUpCachedPrematchReview(env,{
    currentTeamNewsEnricher:async(_env,pick)=>{checked.push(pick.eventId);return{ok:false,pick,blockers:['CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE']};},
    handoffRunner:async()=>({ok:false,attempted:true,stage:'shadow_ledger',blockers:['CURRENT_TEAM_NEWS_EVIDENCE_REQUIRED'],persisted:false,reviewRequested:false})
  });
  assert.deepEqual(checked,['first','second']);
  assert.equal(result.teamNewsChecks,2);
  assert.equal(result.teamNewsCheckLimit,2);
  assert.equal(result.candidatesReceived,4);
});

test('honors an explicit lower team-news limit',async()=>{
  let checks=0;
  const env={
    LIVE_KV:kvWithFeed({picks:[candidate('one','2026-07-27T18:00:00.000Z'),candidate('two','2026-07-27T19:00:00.000Z')]}),
    BETPRO_CURRENT_TEAM_NEWS_MAX_PER_CYCLE:'1'
  };
  const result=await followUpCachedPrematchReview(env,{
    currentTeamNewsEnricher:async(_env,pick)=>{checks+=1;return{ok:false,pick,blockers:['CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE']};},
    handoffRunner:async()=>({ok:false,attempted:true,stage:'shadow_ledger',blockers:['CURRENT_TEAM_NEWS_EVIDENCE_REQUIRED'],persisted:false,reviewRequested:false})
  });
  assert.equal(checks,1);
  assert.equal(result.teamNewsChecks,1);
  assert.equal(result.teamNewsCheckLimit,1);
});
