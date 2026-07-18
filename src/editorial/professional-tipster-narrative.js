function text(value){return String(value??'').trim();}
function number(value){if(value===null||value===undefined||text(value)==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function sentence(value){const v=text(value).replace(/\s+/g,' ');return v&&!/[.!?]$/.test(v)?`${v}.`:v;}
function join(parts){return parts.map(sentence).filter(Boolean).join(' ');}
function pct(value){const n=number(value);return n===null?null:`${(n<=1?n*100:n).toFixed(1)}%`;}
function selectionLabel(value,home,away){
  const key=text(value).toLowerCase();
  const labels={home:`victoria de ${home||'el equipo local'}`,away:`victoria de ${away||'el equipo visitante'}`,draw:'empate',yes:'sí',no:'no',over:'más de la línea',under:'menos de la línea'};
  return labels[key]||text(value).replaceAll('_',' ');
}
function marketLabel(value){
  const key=text(value).toLowerCase();
  const labels={match_winner:'resultado final',h2h:'resultado final',draw_no_bet:'empate no válido',double_chance:'doble oportunidad',asian_handicap:'hándicap asiático',spreads:'hándicap',totals:'total de goles',over_under:'total de goles',btts:'ambos equipos marcan',both_teams_to_score:'ambos equipos marcan',team_totals:'goles del equipo',corners:'córners',cards:'tarjetas',shots:'tiros',player_props:'mercado de jugador',next_goal:'próximo gol',team_to_score:'equipo que marcará',total_goals_live:'total de goles en directo',btts_live:'ambos equipos marcan en directo',corners_live:'córners en directo',cards_live:'tarjetas en directo',shots_live:'tiros en directo',asian_handicap_live:'hándicap asiático en directo'};
  return labels[key]||text(value).replaceAll('_',' ');
}
function comparisonMetricLine(item={}){
  const values=[];
  const odds=number(item.odds??item.bet365Odds),model=number(item.modelProbability),fair=number(item.fairOdds),edge=number(item.edge),ev=number(item.expectedValue);
  if(odds!==null)values.push(`cuota ${odds}`);
  if(model!==null)values.push(`probabilidad propia ${pct(model)}`);
  if(fair!==null)values.push(`cuota justa ${fair}`);
  if(edge!==null)values.push(`edge ${pct(edge)}`);
  if(ev!==null)values.push(`EV ${pct(ev)}`);
  return values.join(', ');
}
function marketComparison(input={}){
  const comparison=input.marketComparison&&typeof input.marketComparison==='object'?input.marketComparison:{};
  const ranked=Array.isArray(comparison.ranked)?comparison.ranked:[];
  const discarded=Array.isArray(comparison.discarded)?comparison.discarded:[];
  const actual=number(comparison.actualFamilies)??new Set([...ranked,...discarded].map(item=>text(item?.market)).filter(Boolean)).size;
  const required=number(comparison.requiredFamilies)??3;
  const winner=ranked[0]||{};
  const winnerMetrics=comparisonMetricLine(winner);
  const alternatives=discarded.slice(0,4).map(item=>{
    const label=marketLabel(item?.market);
    const metrics=comparisonMetricLine(item);
    const reason=text(item?.reason).replaceAll('_',' ').toLowerCase();
    return label?`${label}${metrics?` (${metrics})`:''}${reason?`: descartado por ${reason}`:''}`:'';
  }).filter(Boolean);
  const selectionReason=text(input.marketSelectionReason);
  const summary=join([
    actual>=required?`Se compararon ${actual} familias de mercado con un mínimo exigido de ${required}`:'',
    winner.market&&winnerMetrics?`El mercado ganador fue ${marketLabel(winner.market)} (${winnerMetrics})`:selectionReason,
    selectionReason,
    alternatives.length?`Se descartaron ${alternatives.join('; ')}`:''
  ]);
  const groundedWinner=Boolean(winner.market&&winnerMetrics&&number(winner.edge)!==null&&number(winner.expectedValue)!==null);
  const groundedAlternatives=discarded.filter(item=>text(item?.market)&&text(item?.reason)&&number(item?.odds??item?.bet365Odds)!==null&&number(item?.modelProbability)!==null).length;
  return {comparison,ranked,discarded,actual,required,summary,groundedWinner,groundedAlternatives};
}
export function buildProfessionalTipsterNarrative(input={}){
  const home=text(input.homeTeam),away=text(input.awayTeam),market=marketLabel(input.market),selection=selectionLabel(input.selection,home,away),line=text(input.line),odds=number(input.odds);
  const strengths=Array.isArray(input.strengths)?input.strengths.map(text).filter(Boolean):[],risks=Array.isArray(input.risks)?input.risks.map(text).filter(Boolean):[];
  const implied=odds&&odds>1?1/odds:null,model=number(input.modelProbability??input.probability),edge=model!==null&&implied!==null?model-implied:number(input.edge),selected=[selection,line].filter(Boolean).join(' ');
  const competition=[text(input.competition),text(input.division)].filter(Boolean).join(' · ');
  const liveState=input.live===true?`Minuto ${number(input.minute)}${text(input.score)?`, marcador ${text(input.score)}`:''}`:'';
  const comparison=marketComparison(input);
  const opening=join([
    competition?`Partido de ${competition}`:'',
    liveState,
    `Apuesta propuesta: ${selected||'selección pendiente de concretar'} en el mercado de ${market||'apuestas'}`,
    odds?`Bet365 ofrece una cuota de ${odds}`:'',
    edge!==null&&edge>0?`La estimación propia supera en ${pct(edge)} la probabilidad implícita del precio`:'La propuesta solo debe mantenerse si la estimación propia supera claramente al precio de mercado'
  ]);
  const thesis=join([
    text(input.sportsThesis),
    strengths.length?`Los hechos que sostienen la selección son ${strengths.join(', ')}`:'',
    text(input.marketMispricingReason)
  ]);
  const value=join([
    implied!==null?`La cuota equivale a una probabilidad implícita del ${pct(implied)}`:'',
    model!==null?`El modelo estima una probabilidad del ${pct(model)}`:'',
    edge!==null?`La diferencia entre ambas es de ${pct(edge)}`:'',
    model!==null&&odds!==null?`El valor esperado estimado es del ${pct((model*odds)-1)}`:''
  ]);
  const alternatives=input.live===true?'':comparison.summary;
  const timing=input.live===true?join([`La entrada corresponde al minuto ${number(input.minute)} y al marcador ${text(input.score)}`,input.entryCondition?`Entrar únicamente si ${text(input.entryCondition)}`:'',input.invalidationCondition?`No entrar o abandonar la tesis si ${text(input.invalidationCondition)}`:'']):join([input.kickoff?`La valoración corresponde al escenario previo al inicio previsto para ${input.kickoff}`:'',input.invalidationCondition?`La posición debe descartarse si ${text(input.invalidationCondition)}`:'']);
  const risk=join([risks.length?`Las condiciones que pueden debilitar la tesis son ${risks.join('; ')}`:'La principal amenaza es un cambio del ritmo, marcador o estructura táctica observado','La selección no debe aprobarse cuando las estadísticas live o el precio hayan dejado de coincidir con el escenario analizado']);
  const conclusion=input.live===true?join([`${selected||'La selección propuesta'} solo es válida mientras conserve una ventaja estadística y de precio verificable`,'La cuota Bet365 es obligatoria y la aprobación final continúa siendo humana']):join([`${selected||'La selección propuesta'} solo es válida por la comparación cuantitativa documentada frente a las alternativas descartadas`,'La cuota Bet365 es obligatoria y la aprobación final continúa siendo humana']);
  return {opening,thesis,value,alternatives,timing,risk,conclusion,full:[opening,thesis,value,alternatives,timing,risk,conclusion].filter(Boolean).join('\n\n')};
}
export function validateProfessionalNarrative(input={}){
  const narrative=buildProfessionalTipsterNarrative(input),blockers=[];
  const thesis=text(input.sportsThesis),entry=text(input.entryCondition),invalidation=text(input.invalidationCondition);
  const probability=number(input.modelProbability??input.probability),confidence=number(input.confidence),minute=number(input.minute);
  if(!thesis||thesis.length<120)blockers.push('SPORTING_THESIS_REQUIRED');
  if(!input.evidence?.historical)blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  if(!input.evidence?.sporting)blockers.push('SPORTING_EVIDENCE_REQUIRED');
  if(!input.evidence?.market)blockers.push('MARKET_EVIDENCE_REQUIRED');
  if(probability===null)blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(confidence===null)blockers.push('CONFIDENCE_PERCENTAGE_REQUIRED');
  if(input.live===true){
    if(!input.evidence?.liveStatistics)blockers.push('LIVE_STATISTICS_REQUIRED');
    if(minute===null||minute<1)blockers.push('LIVE_MINUTE_REQUIRED');
    if(!text(input.score))blockers.push('LIVE_SCORE_REQUIRED');
    if(entry.length<35)blockers.push('LIVE_ENTRY_CONDITION_REQUIRED');
    if(invalidation.length<35)blockers.push('LIVE_INVALIDATION_CONDITION_REQUIRED');
  }else{
    const comparison=marketComparison(input);
    if(comparison.actual<comparison.required||comparison.ranked.length<1||comparison.discarded.length<2)blockers.push('PREMATCH_MARKET_COMPARISON_REQUIRED');
    if(!comparison.groundedWinner)blockers.push('PREMATCH_WINNING_MARKET_METRICS_REQUIRED');
    if(comparison.groundedAlternatives<2)blockers.push('PREMATCH_DISCARDED_MARKET_METRICS_REQUIRED');
    if(text(input.marketSelectionReason).length<60)blockers.push('MARKET_SELECTION_JUSTIFICATION_REQUIRED');
  }
  if(input.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(input.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  return {ok:blockers.length===0,blockers,narrative};
}
export default {buildProfessionalTipsterNarrative,validateProfessionalNarrative};