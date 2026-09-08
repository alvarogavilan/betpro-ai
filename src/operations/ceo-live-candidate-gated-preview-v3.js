import {sendCeoLiveCandidatePreview as sendBasePreview} from './ceo-live-candidate-feedback-v2.js';
import normalizer from '../intelligence/bet365-live-quote-normalizer.js';
import backpressure from '../intelligence/api-football-backpressure.js';
import {resolveApiFootballBaseUrl} from '../ingestion/api-football-proxy-base-url.js';

const SNAPSHOT_KEY='betpro:live-api:verified-scan-snapshot-v1';
const DEFAULT_MIN_CEO_LIVE_ODDS=1.40;
const MIN_EDGE=0.03;
const MIN_EXPECTED_VALUE=0.05;
const SNAPSHOT_TTL_SECONDS=1500;

const {requestApiFootballRows}=backpressure;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function normalize(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function rootSnapshot(snapshot={}){return snapshot?.result&&typeof snapshot.result==='object'?snapshot.result:snapshot;}
function minUsefulOdds(env={}){const configured=finite(env.BETPRO_CEO_LIVE_MIN_ODDS);return configured!==null&&configured>1?configured:DEFAULT_MIN_CEO_LIVE_ODDS;}
function marketIdentity(candidate={}){return{
  market:normalizer.candidateMarket(candidate),
  selection:normalizer.canonicalSelection(candidate.selection),
  line:finite(candidate.line),
  period:normalizer.canonicalPeriod(candidate.period)||'live'
};}
function sameExactMarket(quote={},candidate={}){const requested=marketIdentity(candidate),quoteLine=finite(quote.line),quotePeriod=normalizer.canonicalPeriod(quote.period)||'live';return quote.market===requested.market&&normalizer.canonicalSelection(quote.selection)===requested.selection&&(requested.line===null||quoteLine===requested.line)&&quotePeriod===requested.period;}
function selectedMarket(event={}){const radar=event?.radar||{};return radar.bestVerifiedMarket||list(radar.rankedVerifiedMarkets)[0]||null;}
function eventPool(root={}){return[...list(root.verifiedCandidates),...list(root.candidates),...list(root.events)];}
function candidateEvent(root={}){return eventPool(root).find(event=>{const selected=selectedMarket(event);return selected?.bet365Verified===true&&selected?.selectionEligible===true;})||null;}
function exactFreshQuotes(event={},selected={}){return list(event?.radar?.prefetchedConsensusQuotes).filter(quote=>sameExactMarket(quote,selected));}
function quoteAgeMs(quote={},nowMs=Date.now()){const parsed=Date.parse(text(quote.timestamp||quote.quoteTimestamp));return Number.isFinite(parsed)?nowMs-parsed:null;}
function preflight(root={},env={},nowMs=Date.now()){
  const event=candidateEvent(root);if(!event)return{ok:false,reason:'NO_VALUE_ELIGIBLE_LIVE_CANDIDATE'};
  const selected=selectedMarket(event),quotes=exactFreshQuotes(event,selected),bet365=quotes.find(quote=>normalize(quote.bookmaker)==='bet365')||selected?.bet365Quote||null;
  const price=finite(bet365?.decimalOdd??bet365?.price),ageMs=quoteAgeMs(bet365,nowMs),bookmakers=new Set(quotes.map(quote=>normalize(quote.bookmaker)).filter(Boolean)),edge=finite(selected?.edge),expectedValue=finite(selected?.expectedValue),minimumOdds=minUsefulOdds(env);
  if(!bet365||price===null)return{ok:false,reason:'BET365_EXACT_QUOTE_REQUIRED',event,selected};
  if(ageMs===null||ageMs<0||ageMs>normalizer.MAX_LIVE_QUOTE_AGE_MS)return{ok:false,reason:'BET365_QUOTE_OLDER_THAN_60S',event,selected,price,ageMs};
  bookmakers.add('bet365');
  if(edge===null||edge<MIN_EDGE)return{ok:false,reason:'MINIMUM_LIVE_EDGE_REQUIRED',event,selected,price,ageMs,edge,bookmakerCount:bookmakers.size,minimumBookmakersRequired:1};
  if(expectedValue===null||expectedValue<MIN_EXPECTED_VALUE)return{ok:false,reason:'MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED',event,selected,price,ageMs,expectedValue,bookmakerCount:bookmakers.size,minimumBookmakersRequired:1};
  if(price<minimumOdds)return{ok:false,reason:'CEO_LIVE_PRICE_BELOW_USEFUL_FLOOR',event,selected,price,ageMs,minimumOdds,edge,expectedValue,bookmakerCount:bookmakers.size,minimumBookmakersRequired:1};
  return{ok:true,event,selected,price,ageMs,minimumOdds,edge,expectedValue,bookmakerCount:bookmakers.size,minimumBookmakersRequired:1,peerBookmakers:[...bookmakers].filter(bookmaker=>bookmaker!=='bet365'),peerDepthOptional:false,quotes};
}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function incidentMinute(row={}){return finite(row?.time?.elapsed??row?.minute);}
function incidentExtra(row={}){return finite(row?.time?.extra??row?.extra);}
function normalizeIncident(row={}){const type=text(row.type),detail=text(row.detail),comments=text(row.comments),minute=incidentMinute(row),extra=incidentExtra(row);return{minute,extra,team:text(row?.team?.name)||null,teamId:finite(row?.team?.id),player:text(row?.player?.name)||null,playerId:finite(row?.player?.id),assist:text(row?.assist?.name)||null,type:type||null,detail:detail||null,comments:comments||null};}
function incidentKind(row={}){const raw=normalize(`${row.type} ${row.detail} ${row.comments}`);if(raw.includes('red card')||raw.includes('second yellow'))return'RED_CARD';if(raw.includes('goal'))return'GOAL';if(raw.includes('var'))return'VAR';if(raw.includes('subst'))return'SUBSTITUTION';if(raw.includes('injur'))return'INJURY';if(raw.includes('yellow card'))return'YELLOW_CARD';return'OTHER';}
function importantIncident(row={},currentMinute=null){const kind=incidentKind(row),minute=finite(row.minute);if(['RED_CARD','INJURY','VAR'].includes(kind))return true;if(kind==='GOAL')return currentMinute===null||minute===null||currentMinute-minute<=15;if(kind==='SUBSTITUTION')return currentMinute===null||minute===null||currentMinute-minute<=10;return false;}
function incidentLabel(row={}){const minute=row.minute===null||row.minute===undefined?'?':`${row.minute}${row.extra?`+${row.extra}`:''}'`,kind=incidentKind(row),who=[row.team,row.player].filter(Boolean).join(' · '),detail=[row.detail,row.comments].filter(Boolean).join(' · ');return`${minute} ${kind}${who?` ${who}`:''}${detail?` (${detail})`:''}`.slice(0,220);}
async function fetchFreshIncidents(env={},fixtureId,options={}){const key=apiKey(env);if(!key)return{ok:false,reason:'API_FOOTBALL_KEY_REQUIRED_FOR_INCIDENT_CHECK',incidents:[]};const fetchImpl=options.fetchImpl||fetch,requestRows=options.requestRows||requestApiFootballRows,base=resolveApiFootballBaseUrl(env),url=new URL('/fixtures/events',base);url.searchParams.set('fixture',text(fixtureId));try{const rows=await requestRows({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl,store:env.LIVE_KV,lane:'live'});return{ok:true,checkedAt:new Date(options.nowMs||Date.now()).toISOString(),incidents:list(rows).map(normalizeIncident),providerRequests:1};}catch(error){return{ok:false,reason:/rate.?limit|429|too many requests/i.test(text(error?.message||error))?'INCIDENT_CHECK_RATE_LIMITED':'INCIDENT_CHECK_FAILED',error:text(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]').slice(0,240),incidents:[],providerRequests:1};}}
function incidentSummary(incidents=[],currentMinute=null){const important=list(incidents).filter(row=>importantIncident(row,currentMinute)).sort((a,b)=>(finite(b.minute)??-1)-(finite(a.minute)??-1)).slice(0,5);return important.length?`Incidencias LIVE verificadas ahora: ${important.map(incidentLabel).join(' | ')}`:'Incidencias LIVE verificadas ahora: sin roja, lesión, VAR, gol reciente o cambio reciente relevante reportado por el proveedor.';}
function enrichEvent(event={},incidentCheck={}){const summary=incidentSummary(incidentCheck.incidents,finite(event.minute)),radar=event.radar||{},prior=text(radar.suggestedThesis);return{...event,liveIncidents:incidentCheck.incidents,liveIncidentCheck:{checkedAt:incidentCheck.checkedAt,provider:'api-football-fixture-events',providerRequests:incidentCheck.providerRequests,complete:true},radar:{...radar,suggestedThesis:[prior,summary].filter(Boolean).join(' · ').slice(0,900)}};}
function replaceFixture(events=[],fixtureId,enriched={}){return list(events).map(event=>text(event?.fixtureId)===text(fixtureId)?enriched:event);}
function enrichSnapshot(snapshot={},event={},incidentCheck={}){const root=rootSnapshot(snapshot),enriched=enrichEvent(event,incidentCheck),nextRoot={...root,verifiedCandidates:replaceFixture(root.verifiedCandidates,event.fixtureId,enriched),candidates:replaceFixture(root.candidates,event.fixtureId,enriched),events:replaceFixture(root.events,event.fixtureId,enriched),liveIncidentVerification:{fixtureId:event.fixtureId,checkedAt:incidentCheck.checkedAt,provider:'api-football-fixture-events',providerRequests:incidentCheck.providerRequests,failClosed:true}};return snapshot?.result&&typeof snapshot.result==='object'?{...snapshot,result:nextRoot}:nextRoot;}
async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeSnapshot(store,snapshot){await store.put(SNAPSHOT_KEY,JSON.stringify(snapshot),{expirationTtl:SNAPSHOT_TTL_SECONDS});}
export async function sendCeoLiveCandidateGatedPreview(env={},options={}){const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};const snapshot=await readSnapshot(store);if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT'};const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),root=rootSnapshot(snapshot),gate=preflight(root,env,nowMs);if(!gate.ok)return{ok:true,skipped:true,...gate};const incidentCheck=await fetchFreshIncidents(env,gate.event.fixtureId,{...options,nowMs});if(!incidentCheck.ok)return{ok:true,skipped:true,reason:incidentCheck.reason,incidentCheck,gate};const enriched=enrichSnapshot(snapshot,gate.event,incidentCheck);await writeSnapshot(store,enriched);const delivery=await sendBasePreview(env,options);return{...delivery,gate:{price:gate.price,minimumOdds:gate.minimumOdds,quoteAgeMs:gate.ageMs,bookmakerCount:gate.bookmakerCount,minimumBookmakersRequired:gate.minimumBookmakersRequired,peerBookmakers:gate.peerBookmakers,peerDepthOptional:gate.peerDepthOptional,edge:gate.edge,expectedValue:gate.expectedValue},incidentCheck:{ok:true,checkedAt:incidentCheck.checkedAt,count:incidentCheck.incidents.length,providerRequests:incidentCheck.providerRequests}};}

export{DEFAULT_MIN_CEO_LIVE_ODDS,MIN_EDGE,MIN_EXPECTED_VALUE,minUsefulOdds,marketIdentity,sameExactMarket,selectedMarket,candidateEvent,exactFreshQuotes,quoteAgeMs,preflight,normalizeIncident,incidentKind,importantIncident,incidentLabel,fetchFreshIncidents,incidentSummary,enrichEvent,enrichSnapshot};
export default{sendCeoLiveCandidateGatedPreview};