import {readRapidSportsSettledIndex} from '../operations/rapid-sports-settled-backfill.js';
import {readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent} from '../ingestion/bet365-multisport-raw-mirror.js';
import {normalizeRecord} from './rapid-sports-history-warehouse.js';
import {wilsonLower} from './rapid-sports-evidence-backtest.js';
import {buildTableTennisEloEvidence} from './table-tennis-elo-evidence.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const SETTLED_PREFIX='operations:rapid-sports-settled-backfill:v1:';
const settledEventKey=(family,id)=>`${SETTLED_PREFIX}${family.toLowerCase()}:event:${encodeURIComponent(text(id))}`;
const playerId=p=>lower(p?.name||p?.display||p?.nickname);
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function loadSettled(env,family,maxEvents=1000){const idx=await readRapidSportsSettledIndex(env,family),rows=Array.isArray(idx?.events)?idx.events:[],kv=store(env),out=[];for(const row of rows.slice(0,Math.max(1,Math.min(1500,Number(maxEvents)||1000)))){const raw=await readJson(kv,settledEventKey(family,row.eventId));if(raw?.normalized?.score)out.push(raw.normalized);}return out.sort((a,b)=>Date.parse(a.startsAt||0)-Date.parse(b.startsAt||0));}
async function loadPrematch(env,sport,maxEvents=100,nowMs=Date.now()){const idx=await readBet365MultisportMirrorIndex(env,sport),rows=Array.isArray(idx?.events)?idx.events:[],out=[];for(const row of rows.slice(0,Math.max(1,Math.min(200,Number(maxEvents)||100)))){const snap=await readBet365MultisportMirrorEvent(env,sport,row.eventId);if(!snap)continue;const rec=normalizeRecord(sport==='table-tennis'?'table_tennis':'esports',snap);if(String(rec.status||'').toLowerCase()==='live')continue;const startMs=Date.parse(rec.startsAt||'');if(!Number.isFinite(startMs)||startMs<=Number(nowMs))continue;out.push(rec);}return out;}
function splitEval(rows,won,{minTrain=30,minHoldout=10,holdoutFraction=0.2}={}){const decided=rows.filter(r=>won(r)!==null),n=decided.length;if(!n)return{samples:0,evidenceReady:false,lower95:null,train:{samples:0,hitRate:null},holdout:{samples:0,hitRate:null}};const holdoutSize=Math.max(1,Math.floor(n*holdoutFraction)),train=decided.slice(0,Math.max(0,n-holdoutSize)),holdout=decided.slice(Math.max(0,n-holdoutSize)),rate=a=>a.length?a.filter(r=>won(r)).length/a.length:null,wins=decided.filter(r=>won(r)).length;return{samples:n,hitRate:wins/n,lower95:wilsonLower(wins,n),train:{samples:train.length,hitRate:rate(train)},holdout:{samples:holdout.length,hitRate:rate(holdout)},evidenceReady:train.length>=minTrain&&holdout.length>=minHoldout};}
// 2026-09-13 (explicit CEO request: "tampoco veo esport ni tenis de mesa"): this used to hard-
// require event.format==='EA_FC_QUICK', so every other real, correctly-classified esports title
// (CS2/LOL/DOTA/VALORANT -- see esports-format-segmentation.js's classifyVerifiedEsportsFormat(),
// now actually reached thanks to rapid-sports-provider-catalog.js's sportKey rotation) produced
// zero evidence groups no matter how much real settled history accumulated for it. The
// over/under-vs-real-settled-total comparison below never assumed anything EA-FC-specific -- it
// only needs a real numeric market.line/selection and a real settled score.total, both already
// populated generically for any title by rapid-sports-settled-backfill.js's resolvedScore()
// (which tries home/away score pairs, not an EA-FC-specific field). Generalized to the event's
// own verified format instead of one hardcoded literal; 'UNKNOWN' (unclassified) titles are still
// rejected outright rather than guessed.
function esportsTotalsEvidence(history,event,market,options){const line=num(market.line),side=lower(market.selection).startsWith('over')?'OVER':lower(market.selection).startsWith('under')?'UNDER':null;const format=text(event.format);if(line===null||!side||!format||format==='UNKNOWN')return[];const competition=text(event.competition)||'UNKNOWN',home=playerId(event.home),away=playerId(event.away),pair=[home,away].sort().join('::');const base=history.filter(r=>r.format===format&&text(r.competition)===competition&&num(r?.score?.total)!==null),playerRows=p=>base.filter(r=>playerId(r.home)===p||playerId(r.away)===p),h2hRows=base.filter(r=>[playerId(r.home),playerId(r.away)].sort().join('::')===pair),won=r=>{const total=num(r?.score?.total);if(total===null||total===line)return null;return side==='OVER'?total>line:total<line;};const groups=[['COMPETITION_FORMAT',`esports|${format}|${competition}|${line}|${side}`,base],['COMPETITION_PLAYER',`esports|${format}|${competition}|${home}|${line}|${side}`,playerRows(home)],['COMPETITION_PLAYER',`esports|${format}|${competition}|${away}|${line}|${side}`,playerRows(away)],['COMPETITION_H2H',`esports|${format}|${competition}|${pair}|${line}|${side}`,h2hRows]];return groups.map(([scope,key,rows])=>({scope,key,...splitEval(rows,won,options)}));}
// 2026-09-15 (real CEO order: "necesitamos esos picks de todo su mercado"): esports betting is
// not only totals -- match-winner (moneyline) and map/round handicap markets are real, common
// esports markets that never produced a single candidate because esportsTotalsEvidence() only
// recognizes an 'over'/'under' selection. marketFeatures() (rapid-sports-history-warehouse.js)
// already normalizes a handicap/spread row's selection to the literal 'HOME'/'AWAY' string with
// its line already signed from that side's perspective via sideLine() (home keeps the sign,
// away is negated) -- the exact same convention this function mirrors for historical rows, so a
// player's real settled margin is always evaluated from THAT player's own side, never assumed to
// line up with which slot (home/away) they happened to occupy in a given historical match.
function esportsHandicapEvidence(history,event,market,options){
  const marketName=text(market.marketName);
  if(!/spread|handicap/i.test(marketName))return[];
  const line=num(market.line),raw=lower(market.selection),side=raw==='home'?'HOME':raw==='away'?'AWAY':null;
  const format=text(event.format);
  if(line===null||!side||!format||format==='UNKNOWN')return[];
  const competition=text(event.competition)||'UNKNOWN',home=playerId(event.home),away=playerId(event.away),target=side==='HOME'?home:away,pair=[home,away].sort().join('::');
  const base=history.filter(r=>r.format===format&&text(r.competition)===competition&&num(r?.score?.home)!==null&&num(r?.score?.away)!==null);
  const playerRows=base.filter(r=>playerId(r.home)===target||playerId(r.away)===target);
  const h2hRows=base.filter(r=>[playerId(r.home),playerId(r.away)].sort().join('::')===pair);
  const won=r=>{
    const rHome=playerId(r.home),rAway=playerId(r.away);
    let diff;
    if(rHome===target)diff=num(r.score.home)-num(r.score.away);
    else if(rAway===target)diff=num(r.score.away)-num(r.score.home);
    else return null;
    const adjusted=diff+line;
    if(adjusted===0)return null; // exact push, excluded from both numerator and denominator
    return adjusted>0;
  };
  const groups=[['COMPETITION_PLAYER_HANDICAP',`esports_handicap|${format}|${competition}|${target}|${line}|${side}`,playerRows],['COMPETITION_H2H_HANDICAP',`esports_handicap|${format}|${competition}|${pair}|${line}|${side}`,h2hRows]];
  return groups.map(([scope,key,rows])=>({scope,key,...splitEval(rows,won,options)}));
}
// 2026-09-15 (same CEO order): esports match-winner is a genuine, distinct market from totals
// and handicap -- a HOME/AWAY selection with no line at all (marketFeatures() only ever attaches
// a non-null line to a spread/handicap row; a plain moneyline row's line is always null). Mirrors
// tableTennisEvidence()'s already-proven moneyline structure, generalized to esports formats.
function esportsMoneylineEvidence(history,event,market,options){
  const marketName=text(market.marketName);
  if(/spread|handicap/i.test(marketName)||market.line!==null&&market.line!==undefined)return[];
  const raw=lower(market.selection),side=raw==='home'?'HOME':raw==='away'?'AWAY':null;
  const format=text(event.format);
  if(!side||!format||format==='UNKNOWN')return[];
  const competition=text(event.competition)||'UNKNOWN',selected=side==='HOME'?playerId(event.home):playerId(event.away),opponent=side==='HOME'?playerId(event.away):playerId(event.home),pair=[selected,opponent].sort().join('::');
  const base=history.filter(r=>r.format===format&&num(r?.score?.home)!==null&&num(r?.score?.away)!==null);
  const competitionRows=base.filter(r=>text(r.competition)===competition);
  const playerRows=competitionRows.filter(r=>playerId(r.home)===selected||playerId(r.away)===selected);
  const h2hRows=competitionRows.filter(r=>[playerId(r.home),playerId(r.away)].sort().join('::')===pair);
  const won=r=>{const h=playerId(r.home),a=playerId(r.away);if(h!==selected&&a!==selected)return null;if(num(r.score.home)===num(r.score.away))return null;return h===selected?num(r.score.home)>num(r.score.away):num(r.score.away)>num(r.score.home);};
  const groups=[['COMPETITION_PLAYER_ML',`esports_ml|${format}|${competition}|${selected}|ML`,playerRows],['COMPETITION_H2H_ML',`esports_ml|${format}|${competition}|${pair}|ML`,h2hRows]];
  return groups.map(([scope,key,rows])=>({scope,key,...splitEval(rows,won,options)}));
}
function esportsEvidence(history,event,market,options){return[...esportsTotalsEvidence(history,event,market,options),...esportsHandicapEvidence(history,event,market,options),...esportsMoneylineEvidence(history,event,market,options)];}
function participantAliases(p={}){return new Set([p?.display,p?.name,p?.nickname].map(lower).filter(Boolean));}
function resolveTableTennisSelection(event={},market={}){const raw=lower(market.selection),homeAliases=participantAliases(event.home),awayAliases=participantAliases(event.away);if(raw==='home'||raw==='1'||raw==='player 1')return'HOME';if(raw==='away'||raw==='2'||raw==='player 2')return'AWAY';if(homeAliases.has(raw))return'HOME';if(awayAliases.has(raw))return'AWAY';return null;}
function tableTennisEvidence(history,event,market,options){if(!/(^ml$|moneyline|match|winner|match winner|to win)/i.test(text(market.marketName)))return[];const selection=resolveTableTennisSelection(event,market);if(!selection)return[];const selected=selection==='HOME'?playerId(event.home):playerId(event.away),opponent=selection==='HOME'?playerId(event.away):playerId(event.home),pair=[selected,opponent].sort().join('::'),format=text(event.format)||'UNKNOWN',competition=text(event.competition)||'UNKNOWN';const base=history.filter(r=>text(r.format)===format&&num(r?.score?.home)!==null&&num(r?.score?.away)!==null),competitionRows=base.filter(r=>text(r.competition)===competition),playerRows=base.filter(r=>playerId(r.home)===selected||playerId(r.away)===selected),competitionPlayerRows=competitionRows.filter(r=>playerId(r.home)===selected||playerId(r.away)===selected),h2hRows=competitionRows.filter(r=>[playerId(r.home),playerId(r.away)].sort().join('::')===pair),won=r=>{const h=playerId(r.home),a=playerId(r.away),score=r.score;if(h!==selected&&a!==selected)return null;if(score.home===score.away)return null;return h===selected?score.home>score.away:score.away>score.home;};return[['PLAYER',`table_tennis|${format}|${selected}|ML`,playerRows],['COMPETITION_PLAYER',`table_tennis|${format}|${competition}|${selected}|ML`,competitionPlayerRows],['COMPETITION_H2H',`table_tennis|${format}|${competition}|${pair}|${selected}|ML`,h2hRows]].map(([scope,key,rows])=>({scope,key,...splitEval(rows,won,options)}));}
function bestReady(groups=[]){return groups.filter(g=>g.evidenceReady).sort((a,b)=>(b.lower95??0)-(a.lower95??0)||(b.holdout.hitRate??0)-(a.holdout.hitRate??0))[0]||null;}
function candidateEvidenceGroups(event={},groups=[]){if(event.sport!=='table_tennis')return groups;return groups.filter(g=>g.scope==='COMPETITION_PLAYER'||g.scope==='COMPETITION_H2H');}
function candidate(event,market,evidence,{nowMs=Date.now(),minOdds=1.4,maxAgeSeconds=900}={}){if(!evidence)return null;const odds=num(market.odds);if(odds===null||odds<minOdds)return null;const capturedAt=market.capturedAt||event.capturedAt,ts=Date.parse(capturedAt||''),ageSeconds=Number.isFinite(ts)?Math.max(0,(nowMs-ts)/1000):Infinity;if(ageSeconds>maxAgeSeconds)return null;const fair=num(evidence.lower95);if(fair===null||fair<=0.5)return null;const implied=1/odds,edge=fair-implied,ev=fair*odds-1;if(edge<=0||ev<=0)return null;return{eventId:event.eventId,sport:event.sport,format:event.format,competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,selection:market.selection,line:market.line,odds,capturedAt,ageSeconds,fairProbabilityConservative:fair,marketImpliedProbability:implied,edge,ev,evidence,status:'CANDIDATE_REQUIRES_EXACT_BET365_REVIEW'};}
function nearReadyRow(event,market,g,{minTrain=30,minHoldout=10}={}){const trainMissing=Math.max(0,minTrain-(g?.train?.samples||0)),holdoutMissing=Math.max(0,minHoldout-(g?.holdout?.samples||0));return{eventId:event.eventId,sport:event.sport,format:event.format,competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,selection:market.selection,line:market.line,odds:market.odds,scope:g.scope,key:g.key,samples:g.samples,hitRate:g.hitRate,lower95:g.lower95,train:g.train,holdout:g.holdout,evidenceReady:g.evidenceReady,trainMissing,holdoutMissing,totalMissing:trainMissing+holdoutMissing};}
async function buildRapidSportsThresholdOpportunities(env={},options={}){const nowMs=Number(options.nowMs??Date.now());const [eh,th,ep,tp]=await Promise.all([loadSettled(env,'ESPORTS',options.maxHistory),loadSettled(env,'TABLE_TENNIS',options.maxHistory),loadPrematch(env,'esports',options.maxPrematch,nowMs),loadPrematch(env,'table-tennis',options.maxPrematch,nowMs)]),rows=[],near=[],evidenceCounts={evaluated:0,ready:0,pAbove50:0,oddsAbove140:0,positiveEV:0};for(const event of [...ep,...tp])for(const market of event.markets||[]){const groups=event.sport==='esports'?esportsEvidence(eh,event,market,options):tableTennisEvidence(th,event,market,options);if(!groups.length)continue;evidenceCounts.evaluated+=groups.length;evidenceCounts.ready+=groups.filter(g=>g.evidenceReady).length;for(const g of groups)if((g.samples||0)>0)near.push(nearReadyRow(event,market,g,options));const best=bestReady(candidateEvidenceGroups(event,groups));if(best&&num(best.lower95)>0.5)evidenceCounts.pAbove50++;if(num(market.odds)!==null&&num(market.odds)>=Number(options.minOdds??1.4))evidenceCounts.oddsAbove140++;if(best&&num(best.lower95)>0.5&&num(market.odds)!==null&&num(best.lower95)*num(market.odds)-1>0)evidenceCounts.positiveEV++;const c=candidate(event,market,best,{...options,nowMs});if(c)rows.push(c);}rows.sort((a,b)=>b.fairProbabilityConservative-a.fairProbabilityConservative||(b.evidence?.samples??0)-(a.evidence?.samples??0)||b.ev-a.ev);near.sort((a,b)=>a.totalMissing-b.totalMissing||b.samples-a.samples||(b.lower95??0)-(a.lower95??0));const tableTennisElo=buildTableTennisEloEvidence(th,tp,{holdoutFraction:0.25,minTrain:100,minHoldout:30,minPlayerMatches:8,k:24});return{schemaVersion:8,generatedAt:new Date(nowMs).toISOString(),counts:{settledEsports:eh.length,settledTableTennis:th.length,prematchEsports:ep.length,prematchTableTennis:tp.length,evidenceGroupsEvaluated:evidenceCounts.evaluated,evidenceGroupsReady:evidenceCounts.ready,pAbove50:evidenceCounts.pAbove50,oddsAbove140:evidenceCounts.oddsAbove140,positiveEV:evidenceCounts.positiveEV,candidates:rows.length},nearReadyEvidence:near.slice(0,20),tableTennisElo,candidates:rows.slice(0,25),modelReady:evidenceCounts.ready>0,pickGenerationEnabled:false,policy:{priority:'CONFIDENCE_FIRST',minimumOdds:Number(options.minOdds??1.4),minimumProbabilityExclusive:0.5,positiveEdgeRequired:true,positiveEvRequired:true,minTrain:Number(options.minTrain??30),minHoldout:Number(options.minHoldout??10)},blockers:rows.length?['EXACT_BET365_REVIEW_REQUIRED']:['NO_CURRENT_PREMATCH_CANDIDATE_PASSES_EVIDENCE_CONFIDENCE_AND_POSITIVE_VALUE_GATES']};}
export{loadSettled,loadPrematch,splitEval,esportsEvidence,esportsTotalsEvidence,esportsHandicapEvidence,esportsMoneylineEvidence,participantAliases,resolveTableTennisSelection,tableTennisEvidence,bestReady,candidateEvidenceGroups,candidate,nearReadyRow,buildRapidSportsThresholdOpportunities};
export default{buildRapidSportsThresholdOpportunities};
