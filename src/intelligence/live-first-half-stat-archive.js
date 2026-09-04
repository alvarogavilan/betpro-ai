const SNAPSHOT_KEY='betpro:live-api:verified-scan-snapshot-v1';
const FIXTURE_PREFIX='betpro:live-first-half-stat-tape:v1:fixture:';
const TEAM_PREFIX='betpro:live-first-half-stat-history:v1:team:';
// A single small durable index of first-half fixtures whose snapshot tape has NOT yet been
// post-hoc labeled with a real half-time outcome (live-first-half-outcome-labeling.js owns
// resolving/consuming it). This module has no KV list() capability available to it (see that
// module's own header comment for why), so this index is the only way the labeling pass can ever
// discover which fixture tapes are waiting on a real outcome without re-scanning every LIVE cycle
// from scratch. Registration only ever ADDS a real fixtureId the instant its first eligible
// first-half snapshot is archived -- never guesses membership, never removes an entry itself
// (removal/expiry is the labeling module's job, once it has a real resolved-or-terminated reason).
const PENDING_LABEL_INDEX_KEY='betpro:live-first-half-outcome-labels:v1:pending-index';
const MAX_PENDING_LABEL_FIXTURES=300;
const TTL_SECONDS=60*60*24*400;
const MAX_FIXTURE_SNAPSHOTS=24;
const MAX_TEAM_FIXTURES=250;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function rawId(value){const v=text(value);return v.includes(':')?v.split(':').pop():v;}
async function readJson(store,key,fallback=null){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,key,value){await store.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});}
function pace45(value,minute){const n=finite(value),m=finite(minute);return n===null||m===null||m<=0?null:Math.round((n*45/m)*100)/100;}
function eligible(event={}){const minute=finite(event.minute??event?.fixture?.status?.elapsed),period=text(event?.radar?.period||event.period||event.status||event?.fixture?.status?.short).toUpperCase();return minute!==null&&minute>=8&&minute<=45&&(period==='1H'||period==='HT'||period==='FIRST_HALF'||period==='IN_PROGRESS'||period==='LIVE');}
function snapshotFor(event={},observedAt){
  const values=object(event?.radar?.values),home=object(values.home),away=object(values.away),minute=finite(event.minute??event?.fixture?.status?.elapsed),homeSot=finite(home.shotsOnTarget),awaySot=finite(away.shotsOnTarget),homeShots=finite(home.totalShots),awayShots=finite(away.totalShots),homeXg=finite(home.xg),awayXg=finite(away.xg);
  if(homeSot===null&&awaySot===null&&homeShots===null&&awayShots===null&&homeXg===null&&awayXg===null)return null;
  const totalSot=(homeSot??0)+(awaySot??0),totalShots=(homeShots??0)+(awayShots??0),totalXg=(homeXg??0)+(awayXg??0);
  // redCards/yellowCards: real fields already produced upstream by the same live radar values
  // block (api-football-live-radar-adapter.js's TYPE_MAP -> live-radar-engine.js's LIVE_STAT_KEYS)
  // -- this snapshot simply wasn't capturing them before. Null (never 0) whenever the provider
  // never reported a card count for this exact snapshot, same discipline as every other field here.
  const homeRed=finite(home.redCards),awayRed=finite(away.redCards),homeYellow=finite(home.yellowCards),awayYellow=finite(away.yellowCards);
  // leagueId/season: the exact same real fallback order live-history-snapshot-calibration.js's own
  // eventLeagueId() already establishes for this identical live-event shape -- reused, not
  // reinvented, so a fixture's competition/season resolves identically everywhere in the LIVE
  // pipeline. Needed so conditional first-half statistics can honestly segment by league+season
  // (first-half-conditional-outcome-stats.js) without a second guess at where that id lives.
  const leagueId=text(event.leagueId||event.competitionId||event?.league?.id||event?.fixture?.league?.id)||null;
  const season=text(event.season||event?.league?.season||event?.fixture?.league?.season)||null;
  return{fixtureId:text(event.fixtureId)||null,homeTeamId:text(event.homeTeamId)||null,awayTeamId:text(event.awayTeamId)||null,homeTeam:text(event.homeTeam)||null,awayTeam:text(event.awayTeam)||null,leagueId,season,observedAt,minute,period:text(event?.radar?.period||event.period||event.status)||null,scoreline:text(event.scoreline)||null,home:{shotsOnTarget:homeSot,totalShots:homeShots,xg:homeXg,corners:finite(home.corners),dangerousAttacks:finite(home.dangerousAttacks),redCards:homeRed,yellowCards:homeYellow},away:{shotsOnTarget:awaySot,totalShots:awayShots,xg:awayXg,corners:finite(away.corners),dangerousAttacks:finite(away.dangerousAttacks),redCards:awayRed,yellowCards:awayYellow},total:{shotsOnTarget:totalSot,totalShots,xg:Math.round(totalXg*100)/100,redCards:homeRed===null&&awayRed===null?null:(homeRed??0)+(awayRed??0)},pace45:{totalShotsOnTarget:pace45(totalSot,minute),totalShots:pace45(totalShots,minute),totalXg:pace45(totalXg,minute)},momentumScore:finite(event?.radar?.momentumScore),signalCount:finite(event?.radar?.signalCount)};
}
function teamRecord(snapshot={},side='home'){
  const own=object(snapshot[side]),opponent=object(snapshot[side==='home'?'away':'home']);
  return{fixtureId:snapshot.fixtureId,observedAt:snapshot.observedAt,minute:snapshot.minute,period:snapshot.period,side,homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam,scoreline:snapshot.scoreline,own,opponent,total:snapshot.total,pace45:snapshot.pace45,momentumScore:snapshot.momentumScore,signalCount:snapshot.signalCount};
}
async function appendFixture(store,snapshot){const key=`${FIXTURE_PREFIX}${encodeURIComponent(snapshot.fixtureId)}`,current=await readJson(store,key,{model:'live-first-half-stat-tape-v1',fixtureId:snapshot.fixtureId,snapshots:[]}),byMinute=new Map(list(current.snapshots).map(row=>[`${row.minute}:${row.observedAt}`,row]));byMinute.set(`${snapshot.minute}:${snapshot.observedAt}`,snapshot);const snapshots=[...byMinute.values()].sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)).slice(-MAX_FIXTURE_SNAPSHOTS);await writeJson(store,key,{...current,model:'live-first-half-stat-tape-v1',fixtureId:snapshot.fixtureId,homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam,snapshots,updatedAt:snapshot.observedAt});}
// Adds a real fixture to the pending-label index the first time (and only the first time) one of
// its first-half snapshots is archived. Idempotent (re-registering an already-pending fixture is a
// no-op) and self-bounding: if somehow more than MAX_PENDING_LABEL_FIXTURES fixtures are pending at
// once (should never happen in practice -- a first half is at most ~24 scan cycles long), the
// OLDEST entries are dropped rather than growing this index unboundedly; a dropped fixture simply
// never gets a post-hoc label, which is an honest (logged) capacity trade-off, never a fabricated one.
async function registerPendingLabel(store,snapshot={}){
  if(!snapshot?.fixtureId)return;
  const current=await readJson(store,PENDING_LABEL_INDEX_KEY,{model:'live-first-half-outcome-labels-pending-index-v1',fixtures:[]});
  const rows=list(current.fixtures);
  if(rows.some(row=>text(row.fixtureId)===text(snapshot.fixtureId)))return;
  rows.push({fixtureId:snapshot.fixtureId,homeTeamId:snapshot.homeTeamId,awayTeamId:snapshot.awayTeamId,firstObservedAt:snapshot.observedAt});
  await writeJson(store,PENDING_LABEL_INDEX_KEY,{...current,model:'live-first-half-outcome-labels-pending-index-v1',fixtures:rows.slice(-MAX_PENDING_LABEL_FIXTURES)});
}
async function upsertTeam(store,teamId,record){if(!text(teamId))return;const key=`${TEAM_PREFIX}${encodeURIComponent(rawId(teamId))}`,current=await readJson(store,key,{model:'live-first-half-stat-history-v1',teamId:text(teamId),fixtures:[]}),rows=list(current.fixtures),index=rows.findIndex(row=>text(row.fixtureId)===text(record.fixtureId));if(index<0)rows.push(record);else{const previous=rows[index],prevMinute=finite(previous.minute)??0,nextMinute=finite(record.minute)??0;if(nextMinute>=prevMinute)rows[index]=record;}rows.sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));await writeJson(store,key,{...current,model:'live-first-half-stat-history-v1',teamId:text(teamId),fixtures:rows.slice(0,MAX_TEAM_FIXTURES),updatedAt:record.observedAt});}
export async function archiveFirstHalfLiveStats(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};const scan=await readJson(store,SNAPSHOT_KEY,null);if(!scan)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};const observedAt=text(scan.generatedAt)||new Date(options.nowMs||Date.now()).toISOString(),events=list(scan.events),archived=[];
  for(const event of events){if(!eligible(event))continue;const snapshot=snapshotFor(event,observedAt);if(!snapshot?.fixtureId)continue;await appendFixture(store,snapshot);await Promise.all([upsertTeam(store,snapshot.homeTeamId,teamRecord(snapshot,'home')),upsertTeam(store,snapshot.awayTeamId,teamRecord(snapshot,'away')),registerPendingLabel(store,snapshot)]);archived.push({fixtureId:snapshot.fixtureId,minute:snapshot.minute,totalShotsOnTarget:snapshot.total.shotsOnTarget,totalShots:snapshot.total.totalShots,totalXg:snapshot.total.xg});}
  return{ok:true,skipped:false,archived:archived.length,fixtures:archived};
}
export async function loadFirstHalfTeamHistory(env={},teamId){const store=env.LIVE_KV;if(!store?.get)return null;return readJson(store,`${TEAM_PREFIX}${encodeURIComponent(rawId(teamId))}`,null);}
export function summarizeFirstHalfStatHistory(history={}){const rows=list(history.fixtures),values=rows.filter(row=>finite(row?.pace45?.totalShotsOnTarget)!==null),avg=key=>values.length?Math.round((values.reduce((sum,row)=>sum+(finite(row?.pace45?.[key])??0),0)/values.length)*100)/100:null,pctAtLeast=(key,threshold)=>values.length?Math.round((values.filter(row=>(finite(row?.pace45?.[key])??-Infinity)>=threshold).length/values.length)*1000)/10:null;return{matches:values.length,avg45PaceShotsOnTarget:avg('totalShotsOnTarget'),avg45PaceShots:avg('totalShots'),avg45PaceXg:avg('totalXg'),fivePlusSotPacePct:pctAtLeast('totalShotsOnTarget',5),tenPlusShotsPacePct:pctAtLeast('totalShots',10),xg065PlusPacePct:pctAtLeast('totalXg',0.65)};}

export{SNAPSHOT_KEY,FIXTURE_PREFIX,TEAM_PREFIX,PENDING_LABEL_INDEX_KEY,MAX_PENDING_LABEL_FIXTURES,eligible,snapshotFor,pace45,teamRecord,registerPendingLabel};
export default{archiveFirstHalfLiveStats,loadFirstHalfTeamHistory,summarizeFirstHalfStatHistory};
