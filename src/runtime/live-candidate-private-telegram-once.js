import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { sendPrivateLiveNearMissTelegram, NOTIFIED_KEY_PREFIX } from './live-candidate-private-telegram.js';

const FIXTURE_NOTIFIED_KEY_PREFIX='betpro:ceo:live-fixture-notified:v1:';
const FIXTURE_NOTIFY_TTL_SECONDS=60*60*48;
const FIXTURE_IN_FLIGHT_TTL_SECONDS=60*5;
const FIXTURE_IN_FLIGHT_MESSAGE_ID='__FAST_LIVE_IN_FLIGHT__';
const FIXTURE_IN_FLIGHT_CHAT_ID='__FAST_LIVE_IN_FLIGHT__';

function text(value){return String(value??'').trim();}
function safeKey(value){return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,220);}
async function readSnapshot(store){if(!store?.get)return null;try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}

export function stableLiveFixtureFingerprint(data={}){
  const fixtureId=text(data.fixtureId||data.eventId);
  if(fixtureId)return safeKey(fixtureId);
  const home=safeKey(data.homeTeam),away=safeKey(data.awayTeam),competition=safeKey(data.competition||data.league||data.competitionName),kickoff=safeKey(data.kickoff||data.startTime||data.startAt);
  if(!home||!away)return'';
  return safeKey([competition,home,away,kickoff].filter(Boolean).join(':'));
}

async function previousFineGrainedNotificationExists(store,fixtureFingerprint){
  if(!store?.list||!fixtureFingerprint)return false;
  try{
    const listed=await store.list({prefix:`${NOTIFIED_KEY_PREFIX}${fixtureFingerprint}`,limit:1});
    return Array.isArray(listed?.keys)&&listed.keys.length>0;
  }catch{return false;}
}

async function clearInflight(store,key){
  try{if(store?.delete)await store.delete(key);}catch{}
}

export async function sendPrivateLiveNearMissTelegramOnce(env={},options={}){
  const store=env.LIVE_KV;
  if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
  const snapshot=await readSnapshot(store);
  if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const baseData=summarizeLiveCandidateSnapshot(snapshot,env,nowMs);
  const fixtureFingerprint=stableLiveFixtureFingerprint(baseData);
  if(!fixtureFingerprint)return sendPrivateLiveNearMissTelegram(env,options);
  const fixtureKey=`${FIXTURE_NOTIFIED_KEY_PREFIX}${fixtureFingerprint}`;
  const existing=await store.get(fixtureKey);
  if(existing)return{ok:true,skipped:true,reason:'LIVE_FIXTURE_ALREADY_NOTIFIED',fixtureFingerprint,data:baseData};

  // Migration guard: before this fixture-level lock existed, the v9 sender wrote many
  // fine-grained keys whose suffix changed with score, price, market and minute.
  // If any old notification exists for this fixture, consider the fixture already sent.
  if(await previousFineGrainedNotificationExists(store,fixtureFingerprint)){
    await store.put(fixtureKey,JSON.stringify({state:'sent',fixtureFingerprint,migratedFromFineGrainedDedupe:true,lockedAt:new Date(nowMs).toISOString()}),{expirationTtl:FIXTURE_NOTIFY_TTL_SECONDS});
    return{ok:true,skipped:true,reason:'LIVE_FIXTURE_ALREADY_NOTIFIED_MIGRATED',fixtureFingerprint,data:baseData};
  }

  // Short pre-lock prevents overlapping cron executions from sending the same fixture twice.
  // messageId/chatId sentinels deliberately make the shared Shadow sender treat this fixture
  // as already reserved while FAST is in-flight; the reservation is deleted on failure/skip.
  await store.put(fixtureKey,JSON.stringify({state:'sending',reserved:true,fixtureFingerprint,lockedAt:new Date(nowMs).toISOString(),messageId:FIXTURE_IN_FLIGHT_MESSAGE_ID,chatId:FIXTURE_IN_FLIGHT_CHAT_ID}),{expirationTtl:FIXTURE_IN_FLIGHT_TTL_SECONDS});
  let result;
  try{result=await sendPrivateLiveNearMissTelegram(env,options);}catch(error){await clearInflight(store,fixtureKey);throw error;}

  if(result?.ok===true&&result?.skipped===false){
    await store.put(fixtureKey,JSON.stringify({state:'sent',fixtureFingerprint,fingerprint:result.fingerprint||null,candidateId:result.candidateId||null,fixtureId:result.data?.fixtureId||baseData.fixtureId||null,notifiedAt:new Date(nowMs).toISOString()}),{expirationTtl:FIXTURE_NOTIFY_TTL_SECONDS});
    return{...result,fixtureFingerprint,fixtureDedupe:'ONE_DOSSIER_PER_FIXTURE'};
  }
  if(result?.reason==='LIVE_PICK_ALREADY_NOTIFIED'){
    await store.put(fixtureKey,JSON.stringify({state:'sent',fixtureFingerprint,fingerprint:result.fingerprint||null,migratedFromFineGrainedDedupe:true,lockedAt:new Date(nowMs).toISOString()}),{expirationTtl:FIXTURE_NOTIFY_TTL_SECONDS});
    return{...result,reason:'LIVE_FIXTURE_ALREADY_NOTIFIED_MIGRATED',fixtureFingerprint};
  }
  await clearInflight(store,fixtureKey);
  return{...result,fixtureFingerprint};
}

export{FIXTURE_NOTIFIED_KEY_PREFIX,FIXTURE_NOTIFY_TTL_SECONDS,FIXTURE_IN_FLIGHT_TTL_SECONDS,FIXTURE_IN_FLIGHT_MESSAGE_ID,FIXTURE_IN_FLIGHT_CHAT_ID,previousFineGrainedNotificationExists};
export default{sendPrivateLiveNearMissTelegramOnce,stableLiveFixtureFingerprint};
