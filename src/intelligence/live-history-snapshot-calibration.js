import { getLiveHistoricalContext } from './live-historical-context.js';
import historyCalibrator from './live-history-probability-calibrator.js';

const MODEL='live-history-snapshot-calibration-v1';
const SNAPSHOT_KEY='betpro:live-api:verified-scan-snapshot-v1';
const DEFAULT_LIMIT=4;
const MAX_LIMIT=8;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function finite(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function rootSnapshot(snapshot={}){return snapshot?.result&&typeof snapshot.result==='object'?snapshot.result:snapshot;}
function limitFor(env={},options={}){const raw=finite(options.limit??env.BETPRO_LIVE_HISTORICAL_CONTEXT_LIMIT),value=raw===null?DEFAULT_LIMIT:Math.floor(raw);return Math.max(1,Math.min(MAX_LIMIT,value));}
function teamId(event={},side='home'){return text(event?.[`${side}TeamId`]||event?.teams?.[side]?.id||event?.fixture?.teams?.[side]?.id);}
function hasVerifiedBet365Markets(event={}){return list(event?.radar?.verifiedMarkets).some(candidate=>candidate?.bet365Verified===true);}
function historyEligible(event={}){return Boolean(text(event?.fixtureId)&&teamId(event,'home')&&teamId(event,'away')&&hasVerifiedBet365Markets(event));}
function eventPriority(event={}){const radar=object(event.radar),verified=list(radar.verifiedMarkets).filter(candidate=>candidate?.bet365Verified===true).length,signals=finite(radar.signalCount)||0,momentum=finite(radar.momentumScore)||0,minute=finite(event.minute)||0,playable=minute>=8&&minute<=80;return(verified*10000)+(signals*100)+(momentum*10)+(playable?5000:0)+minute;}
function prioritized(events=[]){return list(events).filter(historyEligible).slice().sort((a,b)=>eventPriority(b)-eventPriority(a)||String(a.fixtureId).localeCompare(String(b.fixtureId)));}
// Same leagueId fallback order already established for this exact live-event shape by
// live-radar-verified-scan.js's libraryCandidate() (event.competitionId||event.league?.id||
// event.fixture?.league?.id) -- reused here rather than reinvented, so a fixture's competition
// resolves identically everywhere in the LIVE pipeline.
function eventLeagueId(event={}){return text(event.leagueId||event.competitionId||event?.league?.id||event?.fixture?.league?.id)||null;}
function candidateEvent(event={}){return{fixtureId:event.fixtureId,homeTeamId:teamId(event,'home'),awayTeamId:teamId(event,'away'),season:event.season||event?.league?.season||event?.fixture?.league?.season,leagueId:eventLeagueId(event)};}
function candidateRows(events=[]){return list(events).filter(event=>event?.radar?.allowed===true&&list(event?.radar?.recommendedMarkets).length>0);}
function verifiedCandidateRows(events=[]){return candidateRows(events).filter(event=>event?.radar?.marketCoverage?.completeForPick===true);}
function calibrationMetrics(events=[]){let appliedEvents=0,appliedCandidates=0,promotedEvents=0,vetoedEvents=0;for(const event of list(events)){const calibration=event?.radar?.historicalCalibration;if(!calibration)continue;if(Number(calibration.appliedCandidates||0)>0)appliedEvents+=1;appliedCandidates+=Number(calibration.appliedCandidates||0);if(event?.deepHistoryCalibration?.promoted===true)promotedEvents+=1;if(event?.deepHistoryCalibration?.vetoed===true)vetoedEvents+=1;}return{appliedEvents,appliedCandidates,promotedEvents,vetoedEvents};}
async function readSnapshot(store){try{const raw=await store.get(SNAPSHOT_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeSnapshot(store,snapshot){await store.put(SNAPSHOT_KEY,JSON.stringify(snapshot),{expirationTtl:1500});}

export async function calibrateVerifiedLiveSnapshotWithHistory(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED',model:MODEL};
  const snapshot=await readSnapshot(store);if(!snapshot)return{ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_SNAPSHOT',model:MODEL};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),root=rootSnapshot(snapshot),events=list(root.events),targets=prioritized(events).slice(0,limitFor(env,options)),historyLoader=options.historyLoader||getLiveHistoricalContext,calibrator=options.calibrator||historyCalibrator;
  if(!targets.length)return{ok:true,skipped:true,reason:'NO_BET365_VERIFIED_MARKETS_FOR_HISTORY_CALIBRATION',model:MODEL,targeted:0};
  const byFixture=new Map(),errors=[];
  for(const event of targets){
    try{
      const context=await historyLoader(env,{...candidateEvent(event),limit:2500},{nowMs,allowProviderFallback:false,fetchImpl:options.fetchImpl});
      if(context?.available!==true){byFixture.set(String(event.fixtureId),{...event,liveHistoricalContext:context,deepHistoryCalibration:{model:MODEL,applied:false,reason:list(context?.blockers)[0]||'HISTORICAL_CONTEXT_UNAVAILABLE'}});continue;}
      const beforeReady=event?.radar?.marketCoverage?.completeForPick===true,beforeBest=event?.radar?.bestVerifiedMarket||null,radar=calibrator.calibrateRadarWithHistoricalContext(event.radar||{},context,event),afterReady=radar?.marketCoverage?.completeForPick===true,afterBest=radar?.bestVerifiedMarket||null;
      byFixture.set(String(event.fixtureId),{...event,radar,liveHistoricalContext:context,deepHistoryCalibration:{model:MODEL,applied:Number(radar?.historicalCalibration?.appliedCandidates||0)>0,beforeReady,afterReady,promoted:!beforeReady&&afterReady,vetoed:beforeReady&&!afterReady,beforeBest:{market:beforeBest?.market||null,selection:beforeBest?.selection||null,line:beforeBest?.line??null,edge:beforeBest?.edge??null,expectedValue:beforeBest?.expectedValue??null},afterBest:{market:afterBest?.market||null,selection:afterBest?.selection||null,line:afterBest?.line??null,edge:afterBest?.edge??null,expectedValue:afterBest?.expectedValue??null},historyHomeMatches:finite(context?.summaries?.home?.matches)||0,historyAwayMatches:finite(context?.summaries?.away?.matches)||0,h2hMatches:finite(context?.summaries?.headToHead?.matches)||0}});
    }catch(error){errors.push({fixtureId:event.fixtureId,error:text(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]').slice(0,240)});}
  }
  const calibratedEvents=events.map(event=>byFixture.get(String(event?.fixtureId))||event),candidates=candidateRows(calibratedEvents),verifiedCandidates=verifiedCandidateRows(calibratedEvents),metrics=calibrationMetrics(calibratedEvents),coverage={...object(root.marketCoverage),picksReady:verifiedCandidates.length,blocker:verifiedCandidates.length?null:'POSITIVE_EXPECTED_VALUE_REQUIRED'};
  const nextRoot={...root,mode:`${text(root.mode)||'live'}+deep-history-v1`,events:calibratedEvents,candidates,verifiedCandidates,actionableEvents:candidates.length,picksReady:verifiedCandidates.length,marketCoverage:coverage,deepHistoryCalibration:{model:MODEL,checkedAt:new Date(nowMs).toISOString(),targetLimit:limitFor(env,options),eligibleEvents:prioritized(events).length,targetedEvents:targets.length,...metrics,errors,providerCallsExecuted:0,localWarehouseOnly:true,bet365Required:true,thresholdsUnchanged:true,humanReviewRequired:true}};
  const nextSnapshot=snapshot?.result&&typeof snapshot.result==='object'?{...snapshot,result:nextRoot}:nextRoot;await writeSnapshot(store,nextSnapshot);
  return{ok:true,skipped:false,model:MODEL,targeted:targets.length,picksReady:verifiedCandidates.length,...metrics,errors,providerCallsExecuted:0};
}

export{MODEL,SNAPSHOT_KEY,DEFAULT_LIMIT,MAX_LIMIT,limitFor,teamId,eventLeagueId,candidateEvent,historyEligible,eventPriority,prioritized,candidateRows,verifiedCandidateRows};
export default{calibrateVerifiedLiveSnapshotWithHistory};