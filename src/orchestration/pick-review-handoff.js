function text(value){ return String(value ?? '').trim(); }
function finite(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function probability(value){ const parsed=finite(value); return parsed===null?null:Math.abs(parsed)>1?parsed/100:parsed; }
function object(value){ return value&&typeof value==='object'&&!Array.isArray(value)?value:null; }
function array(...values){ for(const value of values)if(Array.isArray(value))return value; return []; }
function hasEvidence(value){ return Boolean(object(value)&&Object.keys(value).length); }
function enabled(value){ return value===true||text(value).toLowerCase()==='true'; }
function nowIso(options={}){ return text(options.now)||new Date().toISOString(); }
function hasTelegramReceipt(value={}){ return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId)); }
function stableHash(value){ const input=JSON.stringify(value); let hash=2166136261; for(let index=0;index<input.length;index+=1){ hash^=input.charCodeAt(index); hash=Math.imul(hash,16777619); } return (hash>>>0).toString(16).padStart(8,'0'); }

function proposalFromCanonicalPick(pick={},options={}){
  const source=object(pick?.source?.opportunity)||{};
  const dossier=object(pick.dossier)||object(pick?.source?.matchDossier)||{};
  const committee=object(pick.committee)||object(dossier.committee)||{};
  const evidence=object(dossier.evidence)||{};
  const fixture=object(pick.fixture)||{};
  const odds=object(pick.odds)||{};
  const intelligence=object(pick.intelligence)||{};
  const grounded=object(pick?.explanation?.grounded)||{};
  const fixtureId=text(pick.eventId||dossier.eventId||source.eventId);
  const market=text(pick?.market?.name||source.market||dossier.market);
  const selection=text(source.selection||dossier.selection||pick?.market?.selection);
  const observedAt=text(odds.referenceBookmakerOddTimestamp||source.quoteTimestamp||pick.generatedAt||nowIso(options));
  const referenceOdd=finite(odds.referenceBookmakerOdd??odds.price);
  const sportsThesis=text(committee.thesis||source.sportingThesis||grounded.summary||grounded.thesis);
  const historical=object(evidence.historical)||object(source.historicalContext)||object(source.history);
  const sporting=object(evidence.sporting)||object(source.sportingAnalysis)||object(source.sportingContext);
  const marketEvidence=object(evidence.market)||object(source.marketAnalysis)||object(source.marketContext)||{};
  const currentTeamNews=object(evidence.news)||object(source.newsIntelligence)||object(source.newsContext)||{};
  const risks=array(committee.risks,grounded.risks,source.risks);
  const strengths=array(committee.strengths,grounded.strengths,source.strengths,pick.strengths);
  const modelProbability=probability(intelligence.modelProbability??intelligence.probability??pick.modelProbability??pick.probability??source.modelProbability??marketEvidence.modelProbability);
  const impliedProbability=referenceOdd!==null&&referenceOdd>1?1/referenceOdd:null;
  const suppliedEdge=probability(intelligence.edge??pick.edge??source.edge??marketEvidence.edge);
  const edge=modelProbability!==null&&impliedProbability!==null?modelProbability-impliedProbability:suppliedEdge;
  const suppliedExpectedValue=probability(intelligence.expectedValue??pick.expectedValue??source.expectedValue??marketEvidence.expectedValue);
  const expectedValue=modelProbability!==null&&referenceOdd!==null?modelProbability*referenceOdd-1:suppliedExpectedValue;
  const fairOdds=finite(intelligence.fairOdds??intelligence.fairOdd??pick.fairOdds??pick.fairOdd??source.fairOdds??marketEvidence.fairOdds)??(modelProbability!==null&&modelProbability>0?1/modelProbability:null);
  const minimumAcceptableOdd=finite(intelligence.minimumAcceptableOdd??intelligence.entryOddFloor??pick.minimumAcceptableOdd??pick.entryOddFloor??source.minimumAcceptableOdd??marketEvidence.minimumAcceptableOdd);
  const confidence=finite(intelligence.confidencePct??intelligence.confidence??pick.confidence??source.confidence);
  const risk=finite(intelligence.riskPct??intelligence.risk??pick.risk??source.risk);
  const riskLevel=text(intelligence.riskLevel||pick.riskLevel||source.riskLevel);
  const dataQuality=finite(intelligence.dataQualityPct??intelligence.dataQuality??pick.dataQuality??dossier.dataQuality??marketEvidence.dataQuality);
  const availableOdds=array(pick.availableOdds,source.availableOdds,marketEvidence.availableOdds);
  const consensusTrace=object(pick.consensusTrace)||object(source.consensusTrace)||object(marketEvidence.consensusTrace)||{};
  const marketComparison=object(pick.marketComparison)||object(source.marketComparison)||object(marketEvidence.marketComparison)||{};
  const marketSelectionReason=text(pick.marketSelectionReason||source.marketSelectionReason||marketEvidence.marketSelectionReason);
  const discardedMarkets=array(pick.discardedMarkets,pick?.marketIntelligence?.discardedMarkets,source.discardedMarkets,marketEvidence.discardedMarkets);
  const entryCondition=text(pick.entryCondition||source.entryCondition||dossier.entryCondition);
  const invalidationCondition=text(pick.invalidationCondition||source.invalidationCondition||dossier.invalidationCondition);
  const live=fixture.live===true||text(fixture.status).toLowerCase().includes('live');
  const blockers=[];
  if(!fixtureId)blockers.push('FIXTURE_ID_REQUIRED');
  if(!text(fixture.home)||!text(fixture.away))blockers.push('TEAMS_REQUIRED');
  if(!live&&(!text(fixture.kickoff)||Number.isNaN(Date.parse(fixture.kickoff))))blockers.push('KICKOFF_REQUIRED');
  if(!market||!selection)blockers.push('MARKET_SELECTION_REQUIRED');
  if(referenceOdd===null||referenceOdd<=1)blockers.push('VALID_BET365_ODD_REQUIRED');
  if(text(odds.referenceBookmaker).toLowerCase()!=='bet365'||odds.referenceBookmakerVerified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(committee.approved!==true||Array.isArray(committee.vetoes)&&committee.vetoes.length)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!hasEvidence(historical))blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  if(!hasEvidence(sporting))blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!hasEvidence(marketEvidence))blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(sportsThesis.length<80)blockers.push('SUBSTANTIVE_SPORTS_THESIS_REQUIRED');
  if(!risks.length)blockers.push('MATERIAL_RISKS_REQUIRED');
  if(!observedAt||Number.isNaN(Date.parse(observedAt)))blockers.push('OBSERVED_AT_REQUIRED');
  if(blockers.length)return{ok:false,blockers,proposal:null,evidenceHash:null};
  const quantitative={modelProbability,impliedProbability,edge,expectedValue,fairOdds,minimumAcceptableOdd,confidence,risk,riskLevel,dataQuality};
  const candidate={
    fixtureId,homeTeam:text(fixture.home),awayTeam:text(fixture.away),competition:text(pick.competition||dossier.competition),division:text(pick.division||dossier.division),kickoff:text(fixture.kickoff),
    market,selection,line:pick?.market?.line??source.line??dossier.line??'',odds:referenceOdd,bookmaker:'Bet365',observedAt:new Date(observedAt).toISOString(),bet365Verified:true,
    bestAvailableOdds:finite(odds.bestAvailableOdd),bestAvailableBookmaker:text(odds.bestAvailableBookmaker),availableOdds,consensusTrace,
    ...quantitative,sportsThesis,strengths,risks,marketComparison,marketSelectionReason,discardedMarkets,entryCondition,invalidationCondition,
    historicalEvidence:historical,sportingEvidence:sporting,marketEvidence,currentTeamNewsEvidence:currentTeamNews,
    live,status:text(fixture.status||'PRE_MATCH'),minute:finite(fixture.minute),score:text(fixture.scoreline||fixture.score)
  };
  const proposal={
    status:'PENDING_HUMAN_REVIEW',candidate,sportsThesis,strengths,risks,committee,
    evidence:{historical,sporting,market:marketEvidence,currentTeamNews},historicalEvidence:historical,sportingEvidence:sporting,marketEvidence,currentTeamNewsEvidence:currentTeamNews,
    ...quantitative,availableOdds,consensusTrace,marketComparison,marketSelectionReason,discardedMarkets,entryCondition,invalidationCondition,
    evidenceReference:text(source.intelligenceEvidence?.evidenceReference||source.evidenceReference||pick.id),
    safety:{humanReviewRequired:true,automaticApproval:false,publish:false,x:false,betting:false,payments:false}
  };
  return{ok:true,blockers:[],proposal,evidenceHash:stableHash({fixtureId,market,selection,observedAt,historical,sporting,marketEvidence,committee,quantitative,marketComparison,marketSelectionReason})};
}

async function defaultDependencies(){
  const [{persistShadowPickRecord},{sendPendingReviewTelegram}]=await Promise.all([
    import('../operations/shadow-pick-ledger.js'),
    import('../operations/private-review-telegram-sender.js')
  ]);
  return{persistShadowPickRecord,sendPendingReviewTelegram};
}

async function handoffBestPickToPrivateReview({env={},bestPick=null,options={},dependencies=null}={}){
  const safety={humanReviewRequired:true,automaticApproval:false,publicTelegram:false,x:false,betting:false,payments:false};
  if(!enabled(env.BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED))return{ok:true,attempted:false,skipped:'private_review_automation_disabled',safety};
  if(!bestPick)return{ok:true,attempted:false,skipped:'no_best_pick',safety};
  const built=proposalFromCanonicalPick(bestPick,options);
  if(!built.ok)return{ok:false,attempted:true,stage:'validation',blockers:built.blockers,persisted:false,reviewRequested:false,safety};
  const loaded=dependencies||await defaultDependencies();
  const persisted=await loaded.persistShadowPickRecord(env,{proposal:built.proposal,evidenceHash:built.evidenceHash,now:nowIso(options)});
  const duplicate=Array.isArray(persisted?.blockers)&&persisted.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
  if(!persisted?.persisted&&!duplicate)return{ok:false,attempted:true,stage:'shadow_ledger',blockers:persisted?.blockers||['SHADOW_PICK_PERSIST_FAILED'],persisted:false,reviewRequested:false,safety};
  const record=persisted.record;
  const key=persisted.key;
  if(record?.state!=='SHADOW_PENDING_HUMAN_REVIEW')return{ok:true,attempted:true,persisted:!duplicate,idempotent:true,skipped:'shadow_record_already_processed',recordId:record?.recordId||null,reviewRequested:false,safety};
  const storedReceipt={messageId:record?.telegram?.reviewMessageId??null,chatId:record?.telegram?.reviewChatId??null};
  if(record?.telegram?.reviewRequested===true&&hasTelegramReceipt(storedReceipt))return{ok:true,attempted:true,persisted:!duplicate,idempotent:true,recordId:record.recordId,reviewRequested:true,...storedReceipt,safety};
  const sent=await loaded.sendPendingReviewTelegram(env,record,key);
  if(!sent?.ok)return{ok:false,attempted:true,stage:'private_telegram_review',persisted:true,recordId:record.recordId,reviewRequested:false,error:sent?.error||'TELEGRAM_REVIEW_SEND_FAILED',blockers:sent?.blockers||[],safety};
  const receipt={messageId:sent.messageId??null,chatId:sent.chatId??null};
  if(!hasTelegramReceipt(receipt))return{ok:false,attempted:true,stage:'private_telegram_review',persisted:true,recordId:record.recordId,reviewRequested:false,error:'PRIVATE_REVIEW_RECEIPT_REQUIRED',duplicate:sent.duplicate===true,blockers:['TELEGRAM_MESSAGE_ID_REQUIRED','TELEGRAM_CHAT_ID_REQUIRED'],safety};
  const at=nowIso(options),auditEvent=sent.duplicate===true?'PRIVATE_REVIEW_RECEIPT_RECONCILED':'PRIVATE_REVIEW_REQUESTED';
  const updated={...record,telegram:{...(record.telegram||{}),sent:false,reviewRequested:true,reviewRequestedAt:record?.telegram?.reviewRequestedAt||at,reviewMessageId:receipt.messageId,reviewChatId:receipt.chatId,reviewId:sent.reviewId??record?.telegram?.reviewId??null},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:auditEvent,at,messageId:receipt.messageId,chatId:receipt.chatId}]};
  if(env?.LIVE_KV?.put){
    await env.LIVE_KV.put(key,JSON.stringify(updated));
    await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state}));
  }
  return{ok:true,attempted:true,persisted:!duplicate,idempotent:sent.duplicate===true,duplicate:sent.duplicate===true,recordId:updated.recordId,reviewRequested:true,...receipt,safety};
}

module.exports={proposalFromCanonicalPick,handoffBestPickToPrivateReview,stableHash,probability,hasTelegramReceipt};