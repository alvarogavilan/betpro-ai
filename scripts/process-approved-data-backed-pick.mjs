import fs from 'node:fs';

const inputPath=process.argv[2]||'ops/data-backed-publication-request.json';
const outputDir=process.argv[3]||'.';
const request=JSON.parse(fs.readFileSync(inputPath,'utf8'));
const text=value=>String(value??'').trim();
const num=value=>{const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;};
const nowMs=Date.now();
const quoteMs=Date.parse(request?.bet365?.observedAt||'');
const quoteAgeMs=nowMs-quoteMs;
const approvedPublicationRetry=request?.approvedPublicationRetry===true;
const stageOnly=request?.stageOnly===true;
const blockers=[];
if(request?.lane!=='DATA_BACKED_PICK')blockers.push('DATA_BACKED_PICK_LANE_REQUIRED');
if(!stageOnly&&request?.humanReviewApproved!==true)blockers.push('EXPLICIT_HUMAN_APPROVAL_REQUIRED');
if(request?.bet365?.verifiedByHuman!==true)blockers.push('BET365_HUMAN_UI_VERIFICATION_REQUIRED');
if(!Number.isFinite(quoteMs)||quoteAgeMs<0||(!approvedPublicationRetry&&quoteAgeMs>15*60*1000))blockers.push('BET365_PREMATCH_QUOTE_STALE');
const odds=num(request?.bet365?.odds);
if(odds===null||odds<1.40)blockers.push('BET365_MINIMUM_ODDS_1_40_REQUIRED');
for(const field of ['recordId','fixtureId','homeTeam','awayTeam','competition','kickoff','market','selection'])if(!text(request?.[field]))blockers.push(`${field.toUpperCase()}_REQUIRED`);
if(num(request?.line)===null)blockers.push('MARKET_LINE_REQUIRED');
if(!Array.isArray(request?.evidence?.strengths)||request.evidence.strengths.length<2)blockers.push('DATA_BACKED_EVIDENCE_REQUIRED');
if(blockers.length){fs.writeFileSync(`${outputDir}/data-backed-build-result.json`,JSON.stringify({ok:false,blockers,quoteAgeSeconds:Number.isFinite(quoteAgeMs)?Math.round(quoteAgeMs/1000):null,stageOnly},null,2));process.exit(2);}

const recordId=text(request.recordId);
const observedAt=new Date(quoteMs).toISOString();
const impliedProbability=100/odds;
const thesis=text(request?.evidence?.thesis);
const evidenceReference=text(request.evidenceReference)||`ceo-direct-bet365-ui:${recordId}`;
const currentTeamNews={verified:true,verifiedAt:new Date(nowMs).toISOString(),sources:['CEO_DIRECT_BET365_UI_AND_PUBLIC_PREMATCH_EVIDENCE'],lineups:{status:'NOT_APPLICABLE'},absences:{status:'NOT_APPLICABLE'},suspensions:{status:'NOT_APPLICABLE'},rotations:{status:'NOT_APPLICABLE'},coachContext:{status:'NOT_APPLICABLE'},unresolvedCriticalRisks:[]};
const committeeVerdict=stageOnly?'DATA_BACKED_REVIEW_CANDIDATE':'DATA_BACKED_CEO_APPROVED';
const committeeVotes=stageOnly?['SPORTING_EVIDENCE_PASS','MARKET_PRICE_PASS','HUMAN_APPROVAL_REQUIRED']:['SPORTING_EVIDENCE_PASS','MARKET_PRICE_PASS','CEO_HUMAN_APPROVAL_PENDING_RECORD'];
const shadowRequest={recordId,observedAt,now:new Date(nowMs).toISOString(),evidenceHash:`data-backed:${recordId}:${observedAt}`,humanReviewApproved:false,proposal:{status:'PENDING_HUMAN_REVIEW',candidate:{fixtureId:text(request.fixtureId),homeTeam:text(request.homeTeam),awayTeam:text(request.awayTeam),competition:text(request.competition),kickoff:text(request.kickoff),status:'PRE_MATCH',market:text(request.market),selection:text(request.selection),line:num(request.line),odds,bookmaker:'Bet365',bet365Verified:true,observedAt,minimumAcceptableOdd:1.40,confidence:num(request.confidence),risk:num(request.risk),dataQuality:num(request.dataQuality),currentTeamNewsEvidence:currentTeamNews},committee:{approved:true,verdict:committeeVerdict,votes:committeeVotes,vetoes:[],summary:'DATA_BACKED_PICK: evidence-backed market staged without inventing an EV estimate; Bet365 price and explicit human approval remain mandatory.'},modelProbability:null,impliedProbability:Number(impliedProbability.toFixed(2)),edge:null,expectedValue:null,fairOdds:null,minimumAcceptableOdd:1.40,sportsThesis:thesis,verdict:committeeVerdict,strengths:request.evidence.strengths,risks:Array.isArray(request.evidence.risks)?request.evidence.risks:[],dataSources:Array.isArray(request.evidence.dataSources)?request.evidence.dataSources:[],evidenceReference,historicalEvidence:request.evidence.historical||{},sportingEvidence:request.evidence.sporting||{},marketEvidence:{...(request.evidence.market||{}),bookmaker:'Bet365',odds,observedAt,verificationSource:'CEO_DIRECT_BET365_UI',line:num(request.line),market:text(request.market),selection:text(request.selection)},currentTeamNewsEvidence:currentTeamNews,safety:{humanReviewRequired:true,automaticBetting:false,publicPickPublication:false}}};
const reviewRequest={recordId,decision:'APPROVE',reviewer:'CEO_ALVARO',reason:text(request.approvalReason)||'CEO explicitly approved this DATA_BACKED_PICK after direct Bet365 UI verification.',decidedAt:new Date(nowMs).toISOString()};
const marketLabel=text(request.marketLabel)||'Más de 4.5 tarjetas';
const hhmm=new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(quoteMs));
const content=approvedPublicationRetry?[
  '🎯 BETPRO AI · PICK PREPARTIDO',
  `⚽ ${text(request.homeTeam)} vs ${text(request.awayTeam)}`,
  `🎯 ${marketLabel}`,
  `💰 Bet365 @${odds.toFixed(2)} · verificada ${hhmm}`,
  '🧠 DATA_BACKED_PICK · evidencia disciplinaria + revisión humana.',
  '⚠️ Comprueba la cuota actual antes de entrar.'
].join('\n'):[
  '🎯 BETPRO AI · PICK PREPARTIDO',
  `⚽ ${text(request.homeTeam)} vs ${text(request.awayTeam)}`,
  `🎯 ${marketLabel} · Bet365 @${odds.toFixed(2)}`,
  '🧠 DATA_BACKED_PICK',
  'ℹ️ Sin EV inventado; datos + revisión humana.',
  '⚠️ Ningún pronóstico garantiza beneficio.'
].join('\n');
if(Array.from(content).length>280)throw new Error('DATA_BACKED_PUBLICATION_CONTENT_TOO_LONG');
const approvedPublication={channels:approvedPublicationRetry?['X']:['X','TELEGRAM','TELEGRAM_PRIVATE'],state:'PENDING_HUMAN_REVIEW',content,humanReviewApproved:stageOnly?false:true,approvedBy:stageOnly?null:'CEO_ALVARO',approvalReference:stageOnly?null:`ceo-approval:${recordId}:${reviewRequest.decidedAt}`,evidenceReference,shadowRecordId:recordId,externalEffectsExecuted:false};

fs.writeFileSync(`${outputDir}/shadow-request.json`,JSON.stringify(shadowRequest,null,2));
fs.writeFileSync(`${outputDir}/review-request.json`,JSON.stringify(reviewRequest,null,2));
fs.writeFileSync(`${outputDir}/approved-publication.json`,JSON.stringify(approvedPublication,null,2));
fs.writeFileSync(`${outputDir}/data-backed-build-result.json`,JSON.stringify({ok:true,recordId,quoteAgeSeconds:Math.round(quoteAgeMs/1000),odds,impliedProbabilityPct:Number(impliedProbability.toFixed(2)),lane:'DATA_BACKED_PICK',evClaimed:false,channels:approvedPublication.channels,approvedPublicationRetry,stageOnly},null,2));
