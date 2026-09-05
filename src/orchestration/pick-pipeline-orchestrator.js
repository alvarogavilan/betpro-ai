const { normalizeOpportunity } = require('../opportunities/opportunity-normalizer');
const { rankOpportunities, compareOpportunities } = require('../opportunities/opportunity-ranking');
const { calculateClv, calculateKelly, DEFAULT_SAFETY } = require('../opportunities/clv-kelly-engine');
const { buildMatchDossier } = require('../intelligence/match-dossier');
const { buildPickExplanation, signed } = require('../intelligence/pick-explanation-builder');
const { applySportingProbabilityModel, HYBRID_MODE, INDEPENDENT_MODE } = require('../intelligence/sporting-probability-model');

const MODE='event-to-publishable-pick-orchestrator-v1';
const X_MAX_CHARS=280;
const MAX_PREMATCH_HORIZON_MS=24*60*60*1000;
const MAX_REFERENCE_QUOTE_AGE_MS=15*60*1000;
const REFERENCE_BOOKMAKER='Bet365';

function asEvents(input){if(Array.isArray(input))return input;if(Array.isArray(input?.events))return input.events;if(Array.isArray(input?.opportunities))return input.opportunities;if(input&&typeof input==='object')return[input];return[];}
function round2(value){return Math.round(Number(value||0)*100)/100;}
// 2026-09-05 (CTO P0): Number(null)===0 is finite, so finite(null) previously returned a
// fabricated 0 instead of correctly reporting "genuinely missing" -- a candidate with no real
// modelProbabilityPct (e.g. blocked before the sporting model ever ran) silently pulled
// avgBetProProbabilityPct/etc. toward 0 in decompositionAggregate instead of being excluded from
// the average entirely. null/undefined/'' must stay null; every other finite() caller in this
// file already treats its result as "a real number or null" and is unaffected.
function finite(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function trimText(text,max=X_MAX_CHARS){const chars=Array.from(String(text||'').normalize('NFC'));return chars.length<=max?chars.join(''):`${chars.slice(0,Math.max(0,max-1)).join('').trimEnd()}…`;}
function fixtureFrom(event){const home=event.home||event.homeTeam||event.fixture?.home||event.match?.home||event.teams?.home||'Equipo local',away=event.away||event.awayTeam||event.fixture?.away||event.match?.away||event.teams?.away||'Equipo visitante';return{home:String(home),away:String(away),label:event.match||event.fixture?.label||`${home} vs ${away}`,kickoff:event.kickoff||event.startTime||event.fixture?.kickoff||null,status:event.type||event.status||event.fixture?.status||'PRE_MATCH',minute:event.minute||event.fixture?.minute||null,scoreline:event.scoreline||event.fixture?.scoreline||null};}
function normalizedBookmaker(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function isBet365(value){return normalizedBookmaker(value)==='bet365';}
function periodLabel(value){const period=String(value||'full_match');if(period==='first_half')return'1.ª parte';if(period==='second_half')return'2.ª parte';return'partido completo';}
function dynamicLine(event={}){const parsed=Number(event.line??event.market?.line);return Number.isFinite(parsed)?parsed:null;}
function selectionLabel(event,selection){
  const line=dynamicLine(event),period=periodLabel(event.period||event.market?.period),market=String(event.family||event.market||'');
  if(selection==='home')return event.homeTeam||event.home||event.fixture?.home||'Equipo local';
  if(selection==='away')return event.awayTeam||event.away||event.fixture?.away||'Equipo visitante';
  if(selection==='draw')return'Empate';
  if(selection==='home_or_draw')return'Local o empate';
  if(selection==='away_or_draw')return'Visitante o empate';
  if(selection==='home_or_away')return'Local o visitante';
  if(selection==='over')return`Más de ${line===null?'la línea':line}${market.includes('corners')?' córners':market.includes('cards')?' tarjetas':market.includes('goals')?' goles':''} · ${period}`;
  if(selection==='under')return`Menos de ${line===null?'la línea':line}${market.includes('corners')?' córners':market.includes('cards')?' tarjetas':market.includes('goals')?' goles':''} · ${period}`;
  if(selection==='yes')return`Sí · ${period}`;
  if(selection==='no')return`No · ${period}`;
  if(selection==='odd')return`Total impar · ${period}`;
  if(selection==='even')return`Total par · ${period}`;
  if(selection==='none')return'Ningún equipo';
  return selection;
}
function realMetrics(event={}){return['market_consensus_v1',HYBRID_MODE,INDEPENDENT_MODE].includes(event.metricsSource?.mode);}
function referenceQuote(event={}){const quotes=Array.isArray(event.availableOdds)?event.availableOdds:[];return quotes.find(quote=>isBet365(quote.bookmaker))||null;}
function hasCommitteeEvidence(event={}){return!!(event.historicalContext||event.history||event.libraryContext||event.sportingAnalysis||event.sportingContext||event.analysis||event.marketAnalysis||event.marketContext||event.liveStats||event.statistics||event.fixture?.statistics||event.newsIntelligence||event.newsContext||event.sportingThesis||event.thesis||(Array.isArray(event.risks)&&event.risks.length)||(Array.isArray(event.analysisRisks)&&event.analysisRisks.length));}
function publishabilityGate(event={},nowMs=Date.now(),options={}){
  if(!realMetrics(event))return{allowed:true,blockers:[],referenceQuote:null,dossier:null};
  const blockers=[],kickoff=Date.parse(event.kickoff||event.startTime||event.fixture?.kickoff||''),status=String(event.status||event.type||event.fixture?.status||'').toUpperCase(),live=['LIVE','IN_PROGRESS','IN-PLAY'].includes(status);
  if(!live){const untilKickoff=kickoff-nowMs;if(!Number.isFinite(kickoff)||untilKickoff<0||untilKickoff>MAX_PREMATCH_HORIZON_MS)blockers.push('OUTSIDE_SAME_DAY_WINDOW');}
  const ref=referenceQuote(event);
  if(!ref)blockers.push('REFERENCE_BOOKMAKER_ODD_MISSING');else{const ageMs=nowMs-Date.parse(ref.quoteTimestamp||'');if(!Number.isFinite(ageMs)||ageMs<0||ageMs>MAX_REFERENCE_QUOTE_AGE_MS)blockers.push('REFERENCE_BOOKMAKER_ODD_STALE');if(!Number.isFinite(Number(ref.decimalOdd))||Number(ref.decimalOdd)<=1)blockers.push('REFERENCE_BOOKMAKER_ODD_INVALID');}
  if(live){const stats=event.liveStats||event.statistics||event.fixture?.statistics,hasStats=stats&&typeof stats==='object'&&Object.keys(stats).length>0,thesis=String(event.sportingThesis||event.thesis||event.explanation?.summary||'').trim();if(!hasStats)blockers.push('LIVE_STATS_MISSING');if(!thesis||thesis==='RANKED_REVIEW_REQUIRED')blockers.push('SPORTING_THESIS_MISSING');}
  const enforceCommittee=options.enforceCommittee===true||hasCommitteeEvidence(event),dossier=enforceCommittee?buildMatchDossier(event):null;
  if(dossier&&!dossier.committee.approved){blockers.push('COMMITTEE_REJECTED');for(const veto of dossier.committee.vetoes)blockers.push(`COMMITTEE_VETO_${String(veto).toUpperCase()}`);for(const missing of dossier.committee.missingEvidence)blockers.push(`MISSING_${String(missing).toUpperCase()}_EVIDENCE`);}
  return{allowed:blockers.length===0,blockers:[...new Set(blockers)],referenceQuote:ref,dossier};
}
function applyGate(opportunity,gate){if(gate.allowed)return opportunity;const blockers=[...new Set([...(opportunity.reasonCodes||[]),...(opportunity.blockedReasons||[]),...gate.blockers])];return{...opportunity,blocked:true,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:blockers,blockedReasons:blockers};}
// "Motor de decisión y selección" fix (2026-08-03): governedConsensusMarket() upstream (the
// odds-api-io adapter) only ever gates whether a fixture is INCLUDED at all -- it never filters
// which market families' real quotes flow through, and nothing downstream (`.consensusMarket`
// has zero readers anywhere in src/) restricts a fixture to a single candidate. So a real
// fixture where match_winner AND double_chance (or home vs draw vs away) each independently
// reach genuine 3-bookmaker/Bet365 consensus produces MULTIPLE separate, fully-modeled
// opportunities sharing one eventId -- with no code ever comparing them against each other for
// that specific fixture. rankOpportunities() sorts everything globally (across every fixture in
// the scan), so two real candidates for the SAME match could both silently surface as separate
// "picks" with no explanation of why one beats the other for THAT match. This groups by real
// fixture identity (eventId) and keeps only the genuinely best one (by the exact same
// EV/confidence/risk ordering already used for global ranking -- compareOpportunities, no new
// threshold), attaching every other real, unblocked candidate for that fixture as a fully
// modeled (never fabricated) alternative on the winner's own dossier.
function selectBestPerFixture(rankedOpportunities=[]){
  const byFixture=new Map();
  for(const opportunity of rankedOpportunities){
    if(opportunity.blocked)continue;
    const key=String(opportunity.eventId||'').trim().toLowerCase();
    if(!key)continue;
    if(!byFixture.has(key))byFixture.set(key,[]);
    byFixture.get(key).push(opportunity);
  }
  const winners=[],alternativesByWinnerId=new Map();
  for(const candidates of byFixture.values()){
    const [winner,...rest]=[...candidates].sort(compareOpportunities);
    winners.push(winner);
    if(rest.length)alternativesByWinnerId.set(winner.opportunityId,rest.map(evaluatedAlternative));
  }
  return{winners,alternativesByWinnerId};
}
// Every field here comes straight from that alternative's OWN real opportunity (the same
// modelProbabilityPct/expectedValue/expectedEdge/confidence any winning pick would carry) --
// never estimated for the comparison, never a market-implied proxy standing in for a real
// model result.
function evaluatedAlternative(opportunity={}){
  const modelProbabilityPct=finite(opportunity.modelProbabilityPct),expectedValuePct=finite(opportunity.expectedValue),expectedEdgePct=finite(opportunity.expectedEdge),confidencePct=finite(opportunity.confidence);
  const probabilityText=modelProbabilityPct===null?'no disponible':`${modelProbabilityPct}%`,evText=expectedValuePct===null?'no disponible':`${expectedValuePct>=0?'+':''}${expectedValuePct}%`;
  return{
    market:opportunity.market||null,selection:opportunity.selection||null,
    line:Number.isFinite(Number(opportunity.line))?Number(opportunity.line):null,
    bookmaker:opportunity.bookmaker||null,odd:finite(opportunity.odd),
    modelProbabilityPct,expectedValuePct,expectedEdgePct,confidencePct,
    reason:`Alcanzó consenso real de mercado y completó la evaluación del modelo deportivo (probabilidad estimada ${probabilityText}, valor esperado ${evText}), pero resultó inferior a la selección elegida para este mismo partido.`
  };
}
function buildCanonicalPick(event,opportunity,clv,kelly,gate=publishabilityGate(event),discardedMarkets=[]){
  const fixture=fixtureFrom(event),remoteReal=realMetrics(event),ref=gate.referenceQuote,referenceOdd=Number(ref?.decimalOdd),bestAvailable=Array.isArray(event.availableOdds)?event.availableOdds.reduce((best,quote)=>!best||Number(quote.decimalOdd)>Number(best.decimalOdd)?quote:best,null):null,groundedExplanation=buildPickExplanation({event,opportunity,dossier:gate.dossier,referenceQuote:ref}),line=dynamicLine(event),period=event.period||'full_match',family=event.family||event.market,valueLane=event.valueLane||event.consensusTrace?.valueLane||'CONSENSUS',marketDepth=event.marketDepth||event.consensusTrace?.marketDepth||'BET365_PLUS_PEERS';
  // Priority 4 ("comparación explícita del mercado elegido frente a los descartados"): when a
  // real, fully-modeled alternative for this SAME fixture actually lost (selectBestPerFixture
  // above), state the comparison in the narrative itself -- both EV numbers are each
  // candidate's own real modeled output, never fabricated for the comparison.
  if(discardedMarkets.length){
    const runnerUp=[...discardedMarkets].sort((a,b)=>(b.expectedValuePct??-Infinity)-(a.expectedValuePct??-Infinity))[0];
    if(runnerUp){
      const ownEv=finite(opportunity.expectedValue);
      groundedExplanation.marketFactors.push(`Comparación explícita de mercados: ${opportunity.market} · ${selectionLabel(event,opportunity.selection)} alcanza un valor esperado de ${ownEv!==null?signed(ownEv):'no disponible'}, superior al de la mejor alternativa real evaluada para este mismo partido -- ${runnerUp.market} · ${selectionLabel(event,runnerUp.selection)} (EV ${runnerUp.expectedValuePct!==null?signed(runnerUp.expectedValuePct):'no disponible'}).`);
    }
  }
  return{id:opportunity.opportunityId,mode:'canonical-pick-v1',sport:event.sport||'football',competition:event.competition||event.league||null,eventId:opportunity.eventId,fixture,market:{name:opportunity.market,family,period,line,team:event.team||null,player:event.player||null,selection:selectionLabel(event,opportunity.selection),canonicalSelection:opportunity.selection},odds:{price:remoteReal?referenceOdd:clv?.entryOdd,referenceBookmaker:REFERENCE_BOOKMAKER,referenceBookmakerOdd:remoteReal?referenceOdd:clv?.entryOdd,referenceBookmakerOddTimestamp:ref?.quoteTimestamp||null,referenceBookmakerVerified:remoteReal?!!ref&&gate.allowed:(event.quoteStatus==='VERIFICADA'||event.odds?.verified===true),bestAvailableOdd:Number(bestAvailable?.decimalOdd)||null,bestAvailableBookmaker:bestAvailable?.bookmaker||null,availableOdds:Array.isArray(event.availableOdds)?event.availableOdds:[],currentMarketOdd:remoteReal?referenceOdd:clv?.currentMarketOdd,projectedClosingOdd:remoteReal?null:clv?.projectedClosingOdd,fair:event.fairOdd??clv?.fairOdd,verified:remoteReal?!!ref&&gate.allowed:(event.quoteStatus==='VERIFICADA'||event.odds?.verified===true),marketDepth},intelligence:{betProScore:opportunity.overallScore,priority:opportunity.priority,confidencePct:opportunity.confidence,riskPct:opportunity.risk,expectedValuePct:opportunity.expectedValue,expectedEdgePct:opportunity.expectedEdge,modelProbability:opportunity.modelProbabilityPct,edge:opportunity.expectedEdge,expectedValue:opportunity.expectedValue,fairOdds:opportunity.fairOdd,dataQuality:opportunity.dataQuality,valueLane,clvPct:remoteReal?null:clv?.clvPct,clvGrade:remoteReal?null:clv?.grade,kellyRecommendedPct:remoteReal?null:kelly?.recommendedPct,kellyRecommendedStake:remoteReal?null:kelly?.recommendedStake},explanation:{...(opportunity.explanation||{}),grounded:groundedExplanation},committee:gate.dossier?.committee||null,dossier:gate.dossier||null,discardedMarkets,editorial:{publishable:false,state:'DRAFT_REVIEW',blocker:'human_review_required',humanApprovalRequired:true,realBettingDisabled:true,autoPublishEnabled:false,telegramAutoSend:false},source:remoteReal?{opportunity,valueLane,marketDepth,marketEvidence:event.consensusTrace,matchDossier:gate.dossier}:{opportunity,clv,kelly},generatedAt:new Date().toISOString()};
}
function composeTweetPreview(pick){if(!pick)return'';const odds=pick.odds.referenceBookmakerVerified?` · ${pick.odds.referenceBookmaker} @${pick.odds.referenceBookmakerOdd}`:'',rationale=pick.explanation?.grounded?.marketFactors?.[0]||pick.explanation?.grounded?.summary||'';return trimText(`🧠 BetPro AI Radar\n\n${pick.fixture.label}\n${pick.market.name} · ${pick.market.selection}${odds}\n\n${rationale}\nEV: ${pick.intelligence.expectedValuePct>=0?'+':''}${pick.intelligence.expectedValuePct}%\n\nDraft para revisión humana.`);}
function composeTelegramPreview(pick){if(!pick)return'';const odds=pick.odds.referenceBookmakerVerified?`\nCuota verificada: ${pick.odds.referenceBookmaker} @${pick.odds.referenceBookmakerOdd}`:'',depth=pick.intelligence.valueLane==='BET365_INDEPENDENT'?'\nValidación: Bet365 + modelo deportivo independiente conservador; sin consenso completo de tres casas.':'\nValidación: Bet365 + consenso exacto de mercado.',grounded=pick.explanation?.grounded,factors=[...(grounded?.sportingFactors||[]),...(grounded?.marketFactors||[])].slice(0,4).map(item=>`• ${item}`).join('\n'),risks=(grounded?.risks||[]).slice(0,3).map(item=>`• ${item}`).join('\n');return`💎 BETPRO AI · PICK DRAFT\n\n${pick.fixture.label}\n${pick.market.name} · ${pick.market.selection}${odds}${depth}\n\nFundamentos:\n${factors||'• Evidencia validada por el comité.'}\n\nRiesgos:\n${risks||'• Sin riesgos materiales adicionales detectados.'}\n\nScore: ${pick.intelligence.betProScore}/100 · EV: ${pick.intelligence.expectedValuePct>=0?'+':''}${pick.intelligence.expectedValuePct}%\n\nEstado: revisión humana obligatoria. No enviado a Telegram.`;}
function metricsFrom(processed,picks,consolidatedAlternatives=0){const blocked=processed.filter(item=>item.opportunity.blocked);return{receivedEvents:processed.length,normalizedEvents:processed.length,blockedOpportunities:blocked.length,discardedOpportunities:blocked.length,picksReadyForReview:picks.length,committeeApproved:processed.filter(item=>item.gate.dossier?.committee?.approved).length,committeeRejected:processed.filter(item=>item.gate.dossier&&!item.gate.dossier.committee.approved).length,consensusPicks:picks.filter(item=>item.intelligence.valueLane==='CONSENSUS').length,independentBet365Picks:picks.filter(item=>item.intelligence.valueLane==='BET365_INDEPENDENT').length,averageScore:round2(picks.reduce((sum,pick)=>sum+pick.intelligence.betProScore,0)/(picks.length||1)),averageExpectedValuePct:round2(picks.reduce((sum,pick)=>sum+pick.intelligence.expectedValuePct,0)/(picks.length||1)),bestPickId:picks[0]?.id||null,consolidatedAlternativeOpportunities:consolidatedAlternatives};}
// 2026-09-05 (P0 owner ask, issue #837): NON_POSITIVE_EXPECTED_VALUE was only ever visible as an
// aggregate count -- no visibility into WHICH market families/leagues it hits, or whether BetPro's
// own modeled probability is running close to Bet365's break-even (real market friction) or
// systematically below it (a genuine model-calibration problem). Every input used here already
// exists in-memory on `event`/`opportunity` at this exact point (modelProbabilityPct is BetPro's
// own independent/hybrid sporting-model probability -- see sporting-probability-model.js's
// applyIndependentModel/applySportingProbabilityModel -- and 100/odd is Bet365's own break-even
// probability, the same math each of those functions already uses internally); this only
// aggregates it by family/league instead of discarding it once the gate decision is made. Every
// row here is an AVERAGE across candidates (no individual odds, team names, or bookmaker identity
// exposed) -- same safety posture as marketFamilySurvivalTable's existing counts-only aggregation.
function averageOf(values){const finiteValues=values.filter(value=>Number.isFinite(value));return finiteValues.length?round2(finiteValues.reduce((sum,value)=>sum+value,0)/finiteValues.length):null;}
// 2026-09-05 (P0 owner follow-up, then CTO review correction on this same PR): "saber si
// simplemente hoy no hay value o si el modelo esta infravalorando sistematicamente". A candidate
// can be blocked for structurally different reasons that all end up tagged
// NON_POSITIVE_EXPECTED_VALUE by opportunity-normalizer.js's generic scores.expectedValue<=0
// check, and are otherwise indistinguishable without this -- but they are NOT all the same kind
// of "not evaluated". sporting-probability-model.js's applyIndependentModel checks, in this exact
// order: (1) INDEPENDENT_SAMPLE_TOO_SMALL -- bails before ever building a settlement profile, no
// real probability computed at all; (2) INDEPENDENT_MARKET_MODEL_UNSUPPORTED -- profile/
// pointProbability came back null, also never a real probability; (3) SPORTING_MARKET_DISAGREEMENT
// -- this one fires AFTER pointProbability was successfully computed, so the model DID evaluate
// this candidate; it was just distrusted for diverging too far from the market's own implied
// probability. Collapsing (3) into the same bucket as (1)/(2) would misdiagnose a real
// model-vs-market disagreement as missing historical data. A true genuine "evaluated, found no
// value" verdict comes from either INSUFFICIENT_CONSERVATIVE_EXPECTED_VALUE/
// INSUFFICIENT_CONSERVATIVE_EDGE (independent lane, real conservative probability computed, EV/
// edge just below threshold) or the hybrid lane's own NON_POSITIVE_EXPECTED_VALUE/NON_POSITIVE_EDGE
// verdict from applySportingProbabilityModel. Checked in this priority order because a
// not-evaluated or disagreement-blocked candidate always also carries the generic
// NON_POSITIVE_EXPECTED_VALUE tag alongside its real underlying reason.
const MODEL_NOT_EVALUATED_INSUFFICIENT_DATA_REASONS=new Set(['INDEPENDENT_SAMPLE_TOO_SMALL']);
const MODEL_NOT_EVALUATED_UNSUPPORTED_MARKET_REASONS=new Set(['INDEPENDENT_MARKET_MODEL_UNSUPPORTED']);
const MODEL_EVALUATED_MARKET_DISAGREEMENT_REASONS=new Set(['SPORTING_MARKET_DISAGREEMENT']);
const MODEL_EVALUATED_NON_POSITIVE_REASONS=new Set(['INSUFFICIENT_CONSERVATIVE_EXPECTED_VALUE','INSUFFICIENT_CONSERVATIVE_EDGE','NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE']);
function evEvaluationStatus(blockedReasons=[]){
  if(blockedReasons.some(reason=>MODEL_NOT_EVALUATED_INSUFFICIENT_DATA_REASONS.has(reason)))return'MODEL_NOT_EVALUATED_INSUFFICIENT_DATA';
  if(blockedReasons.some(reason=>MODEL_NOT_EVALUATED_UNSUPPORTED_MARKET_REASONS.has(reason)))return'MODEL_NOT_EVALUATED_UNSUPPORTED_MARKET';
  if(blockedReasons.some(reason=>MODEL_EVALUATED_MARKET_DISAGREEMENT_REASONS.has(reason)))return'MODEL_EVALUATED_MARKET_DISAGREEMENT';
  if(blockedReasons.some(reason=>MODEL_EVALUATED_NON_POSITIVE_REASONS.has(reason)))return'MODEL_EVALUATED_NON_POSITIVE_VALUE';
  return'MODEL_EVALUATED_POSITIVE_OR_NOT_EV_BLOCKED';
}
// 2026-09-05 (P0 owner ask, issue #837): "dar al modelo los datos historicos reales que le faltan"
// -- MODEL_NOT_EVALUATED_INSUFFICIENT_DATA (deriveLambdas requiring >=5 completed matches for both
// teams) is ambiguous on its own: intelligence-evidence-join.js's recentRowsForTeam already tries
// up to 8 real fallback API-Football queries per team and records every attempt (params, rows,
// completedRows, error) in event.sportingAnalysis.recentFetchAttempts -- but every one of those
// attempts silently swallows a real provider error (rate limit, daily quota exhaustion, HTTP
// failure) and returns an empty array, indistinguishable downstream from "this team genuinely has
// fewer than 5 completed matches available". Surfacing whether any real attempt actually errored
// (vs. every attempt succeeding with a clean, small result) tells apart a fixable provider/pacing
// bug from a genuine data-availability limit -- never fabricates or lowers the >=5 threshold.
function historicalFetchAttempts(event={}){
  const recent=event.sportingAnalysis?.recentFetchAttempts||{};
  return[...(Array.isArray(recent.home)?recent.home:[]),...(Array.isArray(recent.away)?recent.away:[]),...(Array.isArray(recent.homeSeason)?recent.homeSeason:[]),...(Array.isArray(recent.awaySeason)?recent.awaySeason:[])];
}
function decompositionAggregate(rows){
  return{
    sampleSize:rows.length,
    avgBetProProbabilityPct:averageOf(rows.map(row=>row.modelProbabilityPct)),
    avgBet365BreakEvenProbabilityPct:averageOf(rows.map(row=>row.breakEvenProbabilityPct)),
    avgEdgePct:averageOf(rows.map(row=>row.edgePct)),
    avgExpectedValuePct:averageOf(rows.map(row=>row.expectedValuePct)),
    positiveEvCount:rows.filter(row=>Number(row.expectedValuePct)>0).length,
    nonPositiveEvCount:rows.filter(row=>row.rejectedNonPositiveEv).length,
    modelNotEvaluatedInsufficientDataCount:rows.filter(row=>row.evEvaluationStatus==='MODEL_NOT_EVALUATED_INSUFFICIENT_DATA').length,
    modelNotEvaluatedInsufficientDataWithFetchErrorsCount:rows.filter(row=>row.evEvaluationStatus==='MODEL_NOT_EVALUATED_INSUFFICIENT_DATA'&&row.historicalFetchHadError).length,
    modelNotEvaluatedUnsupportedMarketCount:rows.filter(row=>row.evEvaluationStatus==='MODEL_NOT_EVALUATED_UNSUPPORTED_MARKET').length,
    modelEvaluatedMarketDisagreementCount:rows.filter(row=>row.evEvaluationStatus==='MODEL_EVALUATED_MARKET_DISAGREEMENT').length,
    modelEvaluatedNonPositiveCount:rows.filter(row=>row.evEvaluationStatus==='MODEL_EVALUATED_NON_POSITIVE_VALUE').length,
    valueLanes:[...new Set(rows.map(row=>row.valueLane).filter(Boolean))],
    distinctHistoricalFetchErrors:[...new Set(rows.flatMap(row=>row.historicalFetchErrors||[]))].slice(0,10)
  };
}
function buildExpectedValueDecomposition(processed=[]){
  const rows=processed.map(item=>{
    const event=item.event||{},opportunity=item.opportunity||{},odd=finite(opportunity.odd),modelProbabilityPct=finite(opportunity.modelProbabilityPct),breakEvenProbabilityPct=odd&&odd>1?round2(100/odd):null,expectedValuePct=finite(opportunity.expectedValue),blockedReasons=opportunity.blockedReasons||[],fetchErrors=[...new Set(historicalFetchAttempts(event).map(attempt=>attempt?.error).filter(Boolean))];
    const selection=String(event.selection||opportunity.selection||'').trim().toLowerCase()||null,line=finite(event.line??opportunity.line),period=String(event.period||'full_match').trim()||'full_match';
    return{
      family:event.family||opportunity.market||'sin_identidad_de_mercado_determinable',
      selection,line,period,
      league:event.competition||event.league||null,
      sport:event.sport||null,
      modelProbabilityPct,
      breakEvenProbabilityPct,
      edgePct:modelProbabilityPct!==null&&breakEvenProbabilityPct!==null?round2(modelProbabilityPct-breakEvenProbabilityPct):finite(opportunity.expectedEdge),
      expectedValuePct,
      valueLane:event.valueLane||event.consensusTrace?.valueLane||null,
      rejectedNonPositiveEv:blockedReasons.includes('NON_POSITIVE_EXPECTED_VALUE'),
      historicalFetchHadError:fetchErrors.length>0,
      historicalFetchErrors:fetchErrors,
      evEvaluationStatus:evEvaluationStatus(blockedReasons)
    };
  });
  const byFamily=new Map(),byLeague=new Map(),byMarketSelection=new Map();
  for(const row of rows){
    if(!byFamily.has(row.family))byFamily.set(row.family,[]);
    byFamily.get(row.family).push(row);
    if(row.league){if(!byLeague.has(row.league))byLeague.set(row.league,[]);byLeague.get(row.league).push(row);}
    const selectionKey=[row.family,row.selection||'unknown',row.line===null?'no_line':String(row.line),row.period].join('|');
    if(!byMarketSelection.has(selectionKey))byMarketSelection.set(selectionKey,[]);
    byMarketSelection.get(selectionKey).push(row);
  }
  return{
    byFamily:[...byFamily.entries()].map(([family,familyRows])=>({family,...decompositionAggregate(familyRows)})).sort((a,b)=>b.sampleSize-a.sampleSize),
    byLeague:[...byLeague.entries()].map(([league,leagueRows])=>({league,...decompositionAggregate(leagueRows)})).sort((a,b)=>b.sampleSize-a.sampleSize),
    byMarketSelection:[...byMarketSelection.values()].map(selectionRows=>({family:selectionRows[0].family,selection:selectionRows[0].selection,line:selectionRows[0].line,period:selectionRows[0].period,...decompositionAggregate(selectionRows)})).sort((a,b)=>b.positiveEvCount-a.positiveEvCount||b.sampleSize-a.sampleSize),
    selectionLevelAggregateNoCandidateIdentity:true
  };
}
async function orchestratePickPipeline(input={}){
  const events=asEvents(input),
    processed=events.map((rawEvent,index)=>{const event=applySportingProbabilityModel(rawEvent),gate=publishabilityGate(event,Date.now(),{enforceCommittee:realMetrics(event)}),normalized=normalizeOpportunity(event,index),opportunity=applyGate(normalized,gate),remoteReal=realMetrics(event),clv=remoteReal?null:calculateClv(event),kelly=remoteReal?null:calculateKelly(event);return{event,opportunity,clv,kelly,gate};}),
    ranked=rankOpportunities(processed.map(item=>item.opportunity)),
    byId=new Map(processed.map(item=>[item.opportunity.opportunityId,item])),
    {winners,alternativesByWinnerId}=selectBestPerFixture(ranked),
    picks=[...winners].sort(compareOpportunities).map(opportunity=>{const item=byId.get(opportunity.opportunityId);return buildCanonicalPick(item.event,opportunity,item.clv,item.kelly,item.gate,alternativesByWinnerId.get(opportunity.opportunityId)||[]);}),
    bestPick=picks[0]||null,
    consolidatedAlternatives=[...alternativesByWinnerId.values()].reduce((sum,list)=>sum+list.length,0);
  return{ok:true,mode:MODE,bestPick,picks,tweetPreview:composeTweetPreview(bestPick),telegramPreview:composeTelegramPreview(bestPick),metrics:metricsFrom(processed,picks,consolidatedAlternatives),discarded:processed.filter(item=>item.opportunity.blocked).map(item=>item.opportunity),dossiers:processed.map(item=>item.gate.dossier).filter(Boolean),expectedValueDecomposition:buildExpectedValueDecomposition(processed),safety:{...DEFAULT_SAFETY,autopublish:false,telegramPublish:false,independentBet365LanePrivateHumanReviewOnly:true},generatedAt:new Date().toISOString()};
}

module.exports={MODE,orchestratePickPipeline,buildCanonicalPick,composeTweetPreview,composeTelegramPreview,publishabilityGate,referenceQuote,isBet365,selectionLabel,periodLabel,dynamicLine,realMetrics,selectBestPerFixture,evaluatedAlternative,buildExpectedValueDecomposition};
