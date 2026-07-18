export const EDITORIAL_LEARNING_DOMAINS=Object.freeze([
  'football_tactics','football_statistics','betting_markets','probability_and_value','live_match_state','risk_and_uncertainty','sports_journalism','persuasive_writing_ethics','telegram_copy','x_copy','web_editorial','push_copy','audience_psychology','responsible_gambling'
]);

export const EDITORIAL_SOURCE_TYPES=Object.freeze([
  'licensed_book_notes','public_domain_book','official_sports_documentation','official_platform_guidance','peer_reviewed_research','lawful_course_notes','internal_postmortem','approved_customer_feedback','verified_high_quality_example'
]);

export function validateLearningEntry(entry={}){
  const blockers=[];
  if(!entry.id)blockers.push('ENTRY_ID_REQUIRED');
  if(!EDITORIAL_LEARNING_DOMAINS.includes(entry.domain))blockers.push('VALID_DOMAIN_REQUIRED');
  if(!EDITORIAL_SOURCE_TYPES.includes(entry.sourceType))blockers.push('VALID_SOURCE_TYPE_REQUIRED');
  if(!entry.title)blockers.push('TITLE_REQUIRED');
  if(!entry.provenance?.reference)blockers.push('PROVENANCE_REQUIRED');
  if(!entry.principle||String(entry.principle).trim().length<40)blockers.push('SUBSTANTIVE_PRINCIPLE_REQUIRED');
  if(!Array.isArray(entry.appliesTo)||entry.appliesTo.length===0)blockers.push('APPLICABILITY_REQUIRED');
  if(!Array.isArray(entry.prohibitedUses)||entry.prohibitedUses.length===0)blockers.push('PROHIBITED_USES_REQUIRED');
  if(!Array.isArray(entry.validationTests)||entry.validationTests.length===0)blockers.push('VALIDATION_TESTS_REQUIRED');
  return {ok:blockers.length===0,blockers};
}

export function learningEntry(entry={}){
  const validation=validateLearningEntry(entry);
  if(!validation.ok)return {ok:false,blockers:validation.blockers};
  return {ok:true,entry:{
    id:String(entry.id),domain:entry.domain,sourceType:entry.sourceType,title:String(entry.title),
    provenance:{reference:String(entry.provenance.reference),author:entry.provenance.author||null,year:entry.provenance.year||null,license:entry.provenance.license||null},
    principle:String(entry.principle).trim(),appliesTo:[...new Set(entry.appliesTo)],
    prohibitedUses:[...new Set(entry.prohibitedUses)],validationTests:[...new Set(entry.validationTests)],
    confidence:Math.max(0,Math.min(1,Number(entry.confidence)||0.5)),status:entry.status||'CANDIDATE',version:Number(entry.version)||1
  }};
}

export const CORE_EDITORIAL_PRINCIPLES=Object.freeze([
  {id:'evidence-before-persuasion',domain:'sports_journalism',rule:'Abrir con la lectura concreta y demostrarla con hechos antes de intentar persuadir.'},
  {id:'market-specific-proof',domain:'betting_markets',rule:'La evidencia debe justificar el mercado exacto; la forma general del equipo no prueba córners, tarjetas, tiros o props.'},
  {id:'price-is-part-of-pick',domain:'probability_and_value',rule:'Explicar siempre qué probabilidad descuenta la cuota y por qué el precio puede compensar el riesgo.'},
  {id:'live-is-conditional',domain:'live_match_state',rule:'Un pick live solo existe mientras minuto, marcador, patrón y cuota permanezcan dentro de la ventana revisada.'},
  {id:'risk-equal-prominence',domain:'risk_and_uncertainty',rule:'El riesgo y la invalidación deben aparecer con la misma claridad que la oportunidad.'},
  {id:'channel-native-copy',domain:'audience_psychology',rule:'Cada canal adapta longitud, ritmo y profundidad sin cambiar mercado, selección, cuota ni tesis.'},
  {id:'no-false-authority',domain:'persuasive_writing_ethics',rule:'No usar certeza, urgencia artificial, lenguaje garantizado ni referencias culturales para ocultar evidencia débil.'},
  {id:'no-copyright-copying',domain:'persuasive_writing_ethics',rule:'Aprender principios y técnicas con trazabilidad; no almacenar ni reproducir libros o cursos protegidos sin licencia.'}
]);

export default {EDITORIAL_LEARNING_DOMAINS,EDITORIAL_SOURCE_TYPES,CORE_EDITORIAL_PRINCIPLES,validateLearningEntry,learningEntry};