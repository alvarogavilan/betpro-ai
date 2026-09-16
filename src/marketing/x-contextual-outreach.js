import { publishApprovedXPost } from './x-controlled-publisher.js';
import { searchRecentPosts, scoreDiscoveredPost, safetyFilterCandidate, draftReplyForCandidate } from './x-discovery.js';

export const X_CONTEXTUAL_OUTREACH_STATUS_KEY='betpro:marketing:x:contextual-outreach:last:v2';
// 2026-09-16 (real production evidence: /health/x-contextual-outreach showing
// blockers:["X_API_REJECTED_PUBLICATION"], httpStatus:429 -- X's own account-level rate limit, not
// a bug in this code). Before this fix, a 429 was surfaced for diagnosis but the NEXT attempt still
// ran on the same fixed BETPRO_X_CONTEXTUAL_OUTREACH_INTERVAL_MINUTES cadence, which can land
// squarely inside the same still-active rate-limit window and just fail again -- burning the
// account's limited daily write budget on guaranteed-to-fail attempts instead of giving the window
// time to actually reset. This adds a real, escalating cooldown keyed off repeated 429s (30min,
// 60min, 120min, capped at 4h) that is checked before ever calling the network again, and clears
// itself the moment an attempt is genuinely allowed through and does not 429.
const COOLDOWN_KEY='betpro:marketing:x:contextual-outreach:rate-limit-cooldown:v1';
const COOLDOWN_BASE_MINUTES=30,COOLDOWN_MAX_MINUTES=240;
const text=v=>String(v??'').trim();
const enabled=v=>v===true||text(v).toLowerCase()==='true';
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
const num=(v,f=0)=>Number.isFinite(Number(v))?Number(v):f;
function madridDate(nowMs){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(nowMs));}
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value,ttl=60*60*24*120){await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});}
function ageHours(candidate,nowMs){const t=Date.parse(candidate?.createdAt||'');return Number.isFinite(t)?Math.max(0,(nowMs-t)/3600000):999;}
function conversationPotential(candidate,nowMs){const age=ageHours(candidate,nowMs),freshness=Math.max(0,1-age/6),replies=num(candidate.replyCount),retweets=num(candidate.retweetCount),likes=num(candidate.likeCount),relevance=num(candidate?.relevance?.score);return Number((relevance+(replies*6)+(retweets*4)+Math.min(8,likes)+(freshness*12)).toFixed(2));}
function eligible(candidate,nowMs){
 const safety=safetyFilterCandidate(candidate);if(!safety.safe)return false;
 if(!candidate?.authorId||!candidate?.authorUsername||!/^[A-Za-z0-9_]{1,15}$/.test(candidate.authorUsername))return false;
 if(/betpro/i.test(candidate.authorUsername))return false;
 if(ageHours(candidate,nowMs)>6)return false;
 if(num(candidate?.relevance?.score)<35)return false;
 const engagement=num(candidate.likeCount)+num(candidate.replyCount)+num(candidate.retweetCount);
 return engagement>=2;
}
export async function runXContextualOutreach(env={},options={}){
 const kv=store(env),nowMs=Number.isFinite(options.nowMs)?options.nowMs:Date.now(),now=new Date(nowMs).toISOString();
 if(!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED))return{ok:true,skipped:'X_AUTOMATIC_DISABLED'};
 if(!enabled(env.BETPRO_X_CONTEXTUAL_OUTREACH_ENABLED))return{ok:true,skipped:'CONTEXTUAL_OUTREACH_DISABLED'};
 if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const intervalMin=Math.max(60,num(env.BETPRO_X_CONTEXTUAL_OUTREACH_INTERVAL_MINUTES,120));
 const previous=await readJson(kv,X_CONTEXTUAL_OUTREACH_STATUS_KEY,null),previousMs=Date.parse(previous?.at||'');
 if(!options.force&&Number.isFinite(previousMs)&&nowMs-previousMs<intervalMin*60000)return{ok:true,skipped:'OUTREACH_INTERVAL_NOT_DUE'};
 const cooldown=await readJson(kv,COOLDOWN_KEY,null),cooldownUntilMs=Date.parse(cooldown?.until||'');
 if(!options.force&&Number.isFinite(cooldownUntilMs)&&nowMs<cooldownUntilMs)return{ok:true,skipped:'OUTREACH_RATE_LIMIT_COOLDOWN',cooldownUntil:cooldown.until,strikes:num(cooldown.strikes)};
 const date=madridDate(nowMs),dailyKey=`betpro:marketing:x:contextual-outreach:daily:v2:${date}`;
 const daily=await readJson(kv,dailyKey,{count:0,postIds:[]});
 const limit=Math.min(2,Math.max(1,num(env.BETPRO_X_CONTEXTUAL_OUTREACH_DAILY_LIMIT,2)));
 if(num(daily.count)>=limit)return{ok:true,skipped:'OUTREACH_DAILY_LIMIT',date,count:num(daily.count),limit};
 const search=await searchRecentPosts(env,{...options,now,maxResults:25});
 // 2026-09-15 (real production evidence: a forced attempt failed with blockers:["X_API_REJECTED_SEARCH"]
 // and no further detail): searchRecentPosts() already returns the real X API httpStatus/apiError
 // on a rejected search, same as publishApprovedXPost() does for a rejected reply -- this branch
 // dropped both just like the reply branch below used to, for the same reason: undiagnosable
 // without live Cloudflare log access.
 if(!search.ok){const status={ok:false,at:now,blockers:search.blockers||['X_SEARCH_FAILED'],httpStatus:search.httpStatus??null,apiError:search.apiError??null};await writeJson(kv,X_CONTEXTUAL_OUTREACH_STATUS_KEY,status);return status;}
 const candidates=search.candidates.map(c=>scoreDiscoveredPost(c,{nowMs})).filter(c=>eligible(c,nowMs)).map(c=>({...c,conversationPotential:conversationPotential(c,nowMs)})).sort((a,b)=>b.conversationPotential-a.conversationPotential||b.relevance.score-a.relevance.score);
 let selected=null;
 for(const c of candidates){const key=`betpro:marketing:x:contextual-outreach:post:v2:${c.postId}`;if(!await kv.get(key)){selected=c;break;}}
 if(!selected){const status={ok:true,at:now,skipped:'NO_SAFE_HIGH_RELEVANCE_CANDIDATE',term:search.term,candidatesFound:search.candidates.length};await writeJson(kv,X_CONTEXTUAL_OUTREACH_STATUS_KEY,status);return status;}
 const draft=draftReplyForCandidate(selected);
 const result=await publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:`betpro-x-contextual-outreach:v2:${selected.postId}`,content:draft.content,evidenceReference:draft.evidenceReference,replyToPostId:selected.postId,externalEffectsExecuted:false},env,options);
 // 2026-09-15 (real CEO report: "Twitter está estancado"): publishApprovedXPost() already returns
 // the real X API error (httpStatus + apiError.detail/type) on a rejected reply, but this status
 // object used to drop it, keeping only the generic X_API_REJECTED_PUBLICATION blocker code --
 // making a real rejection undiagnosable from /health/x-contextual-outreach alone.
 const rateLimited=result.httpStatus===429;
 const status={ok:result.ok===true,at:now,term:search.term,targetPostId:selected.postId,targetAuthor:selected.authorUsername,relevanceScore:selected.relevance.score,conversationPotential:selected.conversationPotential,replyPostId:result.postId||null,blockers:result.blockers||[],httpStatus:result.httpStatus??null,apiError:result.apiError??null,rateLimited};
 await writeJson(kv,X_CONTEXTUAL_OUTREACH_STATUS_KEY,status);
 if(result.ok){await writeJson(kv,`betpro:marketing:x:contextual-outreach:post:v2:${selected.postId}`,{at:now,replyPostId:result.postId,targetAuthor:selected.authorUsername});await writeJson(kv,dailyKey,{count:num(daily.count)+1,postIds:[selected.postId,...(daily.postIds||[])].slice(0,10)});await writeJson(kv,COOLDOWN_KEY,{strikes:0,until:null});}
 else if(rateLimited){const strikes=num(cooldown?.strikes,0)+1,minutes=Math.min(COOLDOWN_MAX_MINUTES,COOLDOWN_BASE_MINUTES*(2**(strikes-1))),until=new Date(nowMs+minutes*60000).toISOString();await writeJson(kv,COOLDOWN_KEY,{strikes,until,minutes,lastAt:now});status.cooldownUntil=until;status.cooldownMinutes=minutes;}
 return status;
}
export async function readXContextualOutreachStatus(env={}){return readJson(store(env),X_CONTEXTUAL_OUTREACH_STATUS_KEY,null);}
export default{runXContextualOutreach,readXContextualOutreachStatus,X_CONTEXTUAL_OUTREACH_STATUS_KEY};