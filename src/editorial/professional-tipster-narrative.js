function text(value){return String(value??'').trim();}
function number(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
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
  const labels={match_winner:'resultado final',h2h:'resultado final',draw_no_bet:'empate no válido',double_chance:'doble oportunidad',asian_handicap:'hándicap asiático',spreads:'hándicap',totals:'total de goles',over_under:'total de goles',btts:'ambos equipos marcan',both_teams_to_score:'ambos equipos marcan',team_totals:'goles del equipo',corners:'córners',cards:'tarjetas',shots:'tiros',player_props:'mercado de jugador'};
  return labels[key]||text(value).replaceAll('_',' ');
}
export function buildProfessionalTipsterNarrative(input={}){
  const home=text(input.homeTeam),away=text(input.awayTeam),market=marketLabel(input.market),selection=selectionLabel(input.selection,home,away),line=text(input.line),odds=number(input.odds);
  const strengths=Array.isArray(input.strengths)?input.strengths.map(text).filter(Boolean):[],risks=Array.isArray(input.risks)?input.risks.map(text).filter(Boolean):[];
  const implied=odds&&odds>1?1/odds:null,model=number(input.modelProbability??input.probability),edge=model!==null&&implied!==null?model-implied:number(input.edge),selected=[selection,line].filter(Boolean).join(' ');
  const competition=[text(input.competition),text(input.division)].filter(Boolean).join(' · ');
  const opening=join([
    competition?`Partido de ${competition}`:'',
    `La oportunidad está en ${selected||'la selección propuesta'} dentro del mercado de ${market||'apuestas'}`,
    odds?`Bet365 ofrece una cuota de ${odds}`:'',
    edge!==null&&edge>0?`La estimación propia supera en ${pct(edge)} la probabilidad implícita del precio`:'La propuesta solo debe mantenerse si la estimación propia supera claramente al precio de mercado'
  ]);
  const thesis=join([
    text(input.sportsThesis),
    strengths.length?`Los factores que sostienen la selección son ${strengths.join(', ')}`:'',
    text(input.marketMispricingReason)
  ]);
  const value=join([
    implied!==null?`La cuota equivale a una probabilidad implícita del ${pct(implied)}`:'',
    model!==null?`El modelo estima una probabilidad del ${pct(model)}`:'',
    edge!==null?`La diferencia entre ambas es de ${pct(edge)}`:'',
    model!==null&&odds!==null?`El valor esperado estimado es del ${pct((model*odds)-1)}`:''
  ]);
  const timing=input.live===true?join(['El valor existe en este momento concreto',input.entryCondition?`La entrada solo mantiene sentido si ${text(input.entryCondition)}`:'',input.invalidationCondition?`La tesis queda invalidada si ${text(input.invalidationCondition)}`:'']):join([input.kickoff?`La valoración corresponde al escenario previo al inicio previsto para ${input.kickoff}`:'',input.invalidationCondition?`La posición debe descartarse si ${text(input.invalidationCondition)}`:'']);
  const risk=join([risks.length?`Los principales riesgos son ${risks.join('; ')}`:'La principal amenaza es la varianza inherente al mercado','La selección no debe aprobarse si la evidencia histórica, deportiva o de mercado es insuficiente']);
  const conclusion=join([`${selected||'La selección propuesta'} es la mejor alternativa únicamente si mantiene una ventaja estadística y de precio verificable frente al resto de mercados analizados`,'La cuota Bet365 es obligatoria y la aprobación final continúa siendo humana']);
  return {opening,thesis,value,timing,risk,conclusion,full:[opening,thesis,value,timing,risk,conclusion].filter(Boolean).join('\n\n')};
}
export function validateProfessionalNarrative(input={}){const narrative=buildProfessionalTipsterNarrative(input),blockers=[];if(!text(input.sportsThesis)||text(input.sportsThesis).length<120)blockers.push('SPORTING_THESIS_REQUIRED');if(!input.evidence?.historical)blockers.push('HISTORICAL_EVIDENCE_REQUIRED');if(!input.evidence?.sporting)blockers.push('SPORTING_EVIDENCE_REQUIRED');if(!input.evidence?.market)blockers.push('MARKET_EVIDENCE_REQUIRED');if(number(input.modelProbability??input.probability)===null)blockers.push('MODEL_PROBABILITY_REQUIRED');if(input.live===true&&!input.evidence?.liveStatistics)blockers.push('LIVE_STATISTICS_REQUIRED');if(input.live===true&&!text(input.entryCondition))blockers.push('LIVE_ENTRY_CONDITION_REQUIRED');if(input.live===true&&!text(input.invalidationCondition))blockers.push('LIVE_INVALIDATION_CONDITION_REQUIRED');if(input.bet365Verified!==true)blockers.push('BET365_VERIFICATION_REQUIRED');if(input.committeeApproved!==true)blockers.push('COMMITTEE_APPROVAL_REQUIRED');return {ok:blockers.length===0,blockers,narrative};}
export default {buildProfessionalTipsterNarrative,validateProfessionalNarrative};