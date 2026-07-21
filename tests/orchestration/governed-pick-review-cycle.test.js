const test=require('node:test');
const assert=require('node:assert/strict');
let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?test=${sequence}`);}
class MemoryKV{constructor(entries=[]){this.map=new Map(entries);}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
function pick(id,eventId){return{id,eventId};}

test('hands every cached prematch candidate to private review',async()=>{
  const {runGovernedPickReviewCycle,FEED_CACHE_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV([[FEED_CACHE_KEY,JSON.stringify({picks:[pick('a','fa'),pick('b','fb'),pick('c','fc')]})]]),seen=[];
  const result=await runGovernedPickReviewCycle({
    env:{LIVE_KV,BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'false'},
    schedulerResult:{ok:true,skipped:false},
    dependencies:{handoff:async({bestPick})=>{seen.push(bestPick.id);return{ok:true,attempted:true,reviewRequested:true,recordId:`r-${bestPick.id}`,messageId:seen.length,chatId:'private'};}}
  });
  assert.deepEqual(seen,['a','b','c']);
  assert.equal(result.metrics.prematchReviewsRequested,3);
});

test('requests a two-leg combination from distinct successful reviews',async()=>{
  const {runGovernedPickReviewCycle,FEED_CACHE_KEY}=await loadModule();
  const LIVE_KV=new MemoryKV([[FEED_CACHE_KEY,JSON.stringify({picks:[pick('a','fa'),pick('b','fb')]})]]),calls=[];
  const result=await runGovernedPickReviewCycle({
    env:{LIVE_KV,BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'true'},
    schedulerResult:{ok:true,skipped:false},
    dependencies:{
      handoff:async({bestPick})=>({ok:true,attempted:true,reviewRequested:true,recordId:`r-${bestPick.id}`,messageId:1,chatId:'private'}),
      createCombination:async(_env,ids)=>{calls.push(['create',ids]);return{status:201,body:{ok:true,combination:{combinationId:'combo'}}};},
      requestCombination:async(_env,id)=>{calls.push(['request',id]);return{status:200,body:{ok:true}};}
    }
  });
  assert.deepEqual(calls,[['create',['r-a','r-b']],['request','combo']]);
  assert.equal(result.metrics.combinationReviewRequested,true);
});

test('requires Bet365 and at least three live bookmakers for the exact selection',async()=>{
  const {fetchLiveConsensus}=await loadModule();
  const now='2026-07-21T15:00:00.000Z';
  const market=name=>[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:name==='Bet365'?2:2.04}]}];
  const payload={updatedAt:now,bookmakers:{Bet365:market('Bet365'),SingBet:market('SingBet'),Unibet:market('Unibet')}};
  const ok=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'key'},eventId:'event',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify(payload),{status:200})});
  assert.equal(ok.ok,true);
  const blocked=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'key'},eventId:'event',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify({...payload,bookmakers:{Bet365:payload.bookmakers.Bet365,SingBet:payload.bookmakers.SingBet}}),{status:200})});
  assert.equal(blocked.blockers.includes('THREE_BOOKMAKER_CONSENSUS_REQUIRED'),true);
});