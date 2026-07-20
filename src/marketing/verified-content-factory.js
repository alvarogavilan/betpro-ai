function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}

const PROHIBITED=/beneficio garantizado|ganancia segura|sin riesgo|apuesta segura|100%|dinero f[aá]cil/i;

function safeDraft(id,channel,pillar,body,sourceReferences=[]){
  const blockers=[];
  if(!text(body))blockers.push('CONTENT_BODY_REQUIRED');
  if(PROHIBITED.test(text(body)))blockers.push('PROHIBITED_MARKETING_CLAIM');
  if(!list(sourceReferences).length)blockers.push('SOURCE_REFERENCE_REQUIRED');
  return {id,channel,pillar,body:text(body),sourceReferences:list(sourceReferences),ready:blockers.length===0,blockers,externalEffectsExecuted:false};
}

export function buildEducationalDraft({topic='cómo analizamos una cuota',reference='docs/'}={}){
  return safeDraft('education-method','X','EDUCATION',`No buscamos acertar por intuición. En BetPro AI cada propuesta exige datos, una tesis deportiva, contraste de mercado, cuota Bet365 y vetos reales antes de llegar a revisión humana. Hoy explicamos ${text(topic)}.`,[reference]);
}

export function buildTransparencyDraft({coverage={},reference='knowledge-coverage'}={}){
  const verified=Number(coverage.verifiedEntities)||0;
  const pending=Number(coverage.unverifiedEntities)||0;
  return safeDraft('transparency-library','TELEGRAM_FREE','TRANSPARENCY',`Biblioteca BetPro AI: ${verified} entidades verificadas y ${pending} pendientes de validación. Solo contamos como conocimiento operativo lo que tiene fuente, derechos y trazabilidad.`,[reference]);
}

export function buildVerifiedPickDraft(record={}){
  const publication=record.publication||{};
  const mode=publication.live===true?'LIVE':'PREPARTIDO';
  const blockers=[];
  if(!['SHADOW_APPROVED','LIVE_AUTO_TELEGRAM_SENT'].includes(text(record.state)))blockers.push('APPROVED_SHADOW_RECORD_REQUIRED');
  if(publication.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(publication.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if(!text(record.recordId))blockers.push('SHADOW_LEDGER_REFERENCE_REQUIRED');
  const body=`${mode} | ${text(publication.homeTeam)} vs ${text(publication.awayTeam)}\n${text(publication.market)}: ${text(publication.selection)} @ ${publication.odds ?? record.odds} Bet365\nTesis: ${text(publication.sportsThesis)}\nRiesgo: ${text(publication.riskLevel)||'no ocultado'}\nRegistro: ${text(record.recordId)}`;
  const draft=safeDraft(`pick-${text(record.recordId)}`,'TELEGRAM_FREE',publication.live===true?'BIG_LIVE_ALERT':'PREMATCH_THESIS',body,[text(record.recordId)]);
  return {...draft,ready:draft.ready&&blockers.length===0,blockers:[...blockers,...draft.blockers]};
}

export function buildDailyContentQueue({coverage={},approvedRecords=[]}={}){
  const drafts=[buildEducationalDraft({}),buildTransparencyDraft({coverage}),...list(approvedRecords).map(buildVerifiedPickDraft)];
  return {model:'betpro-verified-content-factory-v1',drafts,ready:drafts.filter(item=>item.ready),blocked:drafts.filter(item=>!item.ready),externalEffectsExecuted:false,automaticPublishingEnabled:false};
}

export default {buildEducationalDraft,buildTransparencyDraft,buildVerifiedPickDraft,buildDailyContentQueue};
