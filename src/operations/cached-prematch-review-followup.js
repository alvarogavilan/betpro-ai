import pickReviewHandoff from '../orchestration/pick-review-handoff.js';

const FEED_RESULT_CACHE_KEY='feed:ingestion:last-preview:v1';
const PRIVATE_REVIEW_STATUS_KEY='scheduler:private-review:last:v1';
const FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY='scheduler:private-review:first-verified:v1';

function safeJson(value){try{return JSON.parse(value);}catch{return null;}}
function redacted(result={}){
  return{
    at:new Date().toISOString(),
    attempted:result?.attempted===true,
    ok:result?.ok===true,
    stage:result?.stage||null,
    skipped:result?.skipped||null,
    persisted:result?.persisted===true,
    reviewRequested:result?.reviewRequested===true,
    messageReceiptPresent:result?.messageId!==null&&result?.messageId!==undefined,
    chatReceiptPresent:result?.chatId!==null&&result?.chatId!==undefined,
    idempotent:result?.idempotent===true,
    duplicate:result?.duplicate===true,
    blockers:Array.isArray(result?.blockers)?result.blockers.slice(0,10):[],
    error:result?.error||null
  };
}
function verified(status={}){return status.reviewRequested===true&&status.messageReceiptPresent===true&&status.chatReceiptPresent===true;}
async function readJson(store,key){if(!store?.get)return null;try{return safeJson(await store.get(key));}catch{return null;}}
function cachedCandidates(feed={}){
  if(Array.isArray(feed?.picks)&&feed.picks.length)return feed.picks;
  if(feed?.bestPick)return[feed.bestPick];
  return[];
}

export async function followUpCachedPrematchReview(env={},options={}){
  if(!env?.LIVE_KV?.get)return{ok:true,attempted:false,skipped:'kv_unavailable',reviewRequested:false};
  const feed=await readJson(env.LIVE_KV,FEED_RESULT_CACHE_KEY);
  const candidates=cachedCandidates(feed);
  if(!candidates.length)return{ok:true,attempted:false,skipped:'no_cached_prematch_pick',reviewRequested:false};
  const runner=options.handoffRunner||pickReviewHandoff.handoffBestPickToPrivateReview;
  let primary=null;
  for(const bestPick of candidates.slice(0,Math.max(1,Math.min(25,Number(env.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE||25))))){
    const result=await runner({env,bestPick});
    if(!primary||verified(redacted(result)))primary=result;
    if(verified(redacted(result)))break;
  }
  const status={...redacted(primary||{}),candidatesReceived:candidates.length,source:'cached_prematch_candidate_follow_up'};
  if(env?.LIVE_KV?.put){
    await env.LIVE_KV.put(PRIVATE_REVIEW_STATUS_KEY,JSON.stringify(status),{expirationTtl:60*60*24*30});
    if(verified(status)&&!(await readJson(env.LIVE_KV,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY))){
      await env.LIVE_KV.put(FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY,JSON.stringify({...status,firstVerifiedAt:status.at}),{expirationTtl:60*60*24*365});
    }
  }
  return status;
}

export{FEED_RESULT_CACHE_KEY,PRIVATE_REVIEW_STATUS_KEY,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY,cachedCandidates,redacted,verified};
export default{followUpCachedPrematchReview};