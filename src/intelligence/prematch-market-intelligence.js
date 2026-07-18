const RESULT_MARKETS=new Set(['match_winner','h2h','result','1x2']);
const FAMILY_BY_MARKET={match_winner:'result',h2h:'result',result:'result','1x2':'result',double_chance:'result',draw_no_bet:'result',asian_handicap:'handicap',spreads:'handicap',totals:'goals',over_under:'goals',total_goals:'goals',btts:'goals',both_teams_to_score:'goals',team_totals:'goals',corners:'corners',cards:'cards',player_props:'players',shots:'shots'};
const GENERIC_TEXT=/se evalúa con|evidencia disponible supera el mínimo|historical sample available|selection-specific|non-empty form evidence|market context and bet365 price evidence available|no unresolved contradictory news|material risks are explicitly documented/i;

function text(value){return String(value??'').trim();}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:null;}
function array(value){return Array.isArray(value)?value:[];}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function marketName(candidate={}){const market=object(candidate.market);return text(candidate.marketName||candidate.marketKey||market?.name||candidate.market||candidate.dossier?.market).toLowerCase();}
function oddsValue(candidate={}){const odds=object(candidate.odds);return finite(candidate.price??candidate.oddsValue??candidate.referenceBookmakerOdd??odds?.referenceBookmakerOdd??odds?.price??(typeof candidate.odds==='number'?candidate.odds:null));}
function verified(candidate={}){const odds=object(candidate.odds);return candidate.bet365Verified===true||(text(odds?.referenceBookmaker).toLowerCase()==='bet365'&&odds?.referenceBookmakerVerified===true);}
function evidence(candidate={}){const dossier=object(candidate.dossier)||object(candidate.source?.matchDossier)||{};const evidence=object(dossier.evidence)||object(candidate.evidence)||{};return {historical:candidate.historicalContext??candidate.historicalEvidence??evidence.historical??null,sporting:candidate.sportingAnalysis??candidate.sportingEvidence??evidence.sporting??null,market:candidate.marketAnalysis??candidate.marketEvidence??evidence.market??null,news:candidate.currentTeamNewsEvidence??evidence.currentTeamNews??null};}
function meaningful(value){if(!value)return false;if(typeof value==='string')return text(value).length>=35&&!GENERIC_TEXT.test(value);if(Array.isArray(value))return value.some(meaningful);if(typeof value==='object')return Object.keys(value).length>=2&&Object.values(value).some(item=>item!==null&&item!==undefined&&item!=='');return false;}
function family(candidate={}){return FAMILY_BY_MARKET[marketName(candidate)]||'other';}
function modelProbability(candidate={}){return finite(candidate.modelProbability??candidate.probability??candidate.estimatedProbability??candidate.marketAnalysis?.modelProbability??candidate.dossier?.probability);}
function scoreCandidate(candidate={}){
  if(!verified(candidate))return -Infinity;
  const odds=oddsValue(candidate);if(!odds||odds<=1)return -Infinity;
  const e=evidence(candidate);const completeness=[e.historical,e.sporting,e.market].filter(meaningful).length;
  if(completeness<3)return -Infinity;
  const probability=modelProbability(candidate);const implied=1/odds;const edge=probability!==null?probability-implied:null;
  const confidence=finite(candidate.confidence??candidate.score??candidate.opportunityScore)??50;
  const stability=finite(candidate.stability??candidate.evidenceStability)??50;
  const evidenceQuality=finite(candidate.evidenceQuality)??(completeness/3*75+(meaningful(e.news)?10:0));
  const edgePoints=edge===null?0:Math.max(-25,Math.min(25,edge*200));
  return Math.round(Math.max(0,Math.min(100,confidence*.32+stability*.22+evidenceQuality*.30+edgePoints)));
}
function collectPrematchCandidates(readiness={}){
  const pools=[readiness.marketCandidates,readiness.candidates,readiness.opportunities,readiness.bestPick?.marketCandidates,readiness.bestPick?.alternatives,readiness.bestPick?[readiness.bestPick]:[]];
  const seen=new Set(),result=[];
  for(const candidate of pools.flatMap(array)){
    if(!object(candidate))continue;
    const key=`${text(candidate.eventId||candidate.fixtureId||candidate.id)}:${marketName(candidate)}:${text(candidate.selection||candidate.pick||candidate.market?.selection)}:${oddsValue(candidate)}`;
    if(seen.has(key))continue;seen.add(key);result.push(candidate);
  }
  return result;
}
function discardReason(candidate,score){
  if(!verified(candidate))return 'Cuota exacta de Bet365 no verificada.';
  if(score===-Infinity)return 'Evidencia específica del mercado insuficiente.';
  return 'Menor combinación de ventaja estimada, estabilidad y calidad de evidencia que la selección principal.';
}
export function rankPrematchMarkets(readiness={}){
  const candidates=collectPrematchCandidates(readiness);
  const ranked=candidates.map(candidate=>({candidate,market:marketName(candidate),family:family(candidate),score:scoreCandidate(candidate)})).sort((a,b)=>b.score-a.score);
  const eligible=ranked.filter(item=>Number.isFinite(item.score));
  const selected=eligible[0]||null;
  const families=[...new Set(eligible.map(item=>item.family))];
  return {selected,candidatesConsidered:candidates.length,eligibleCandidates:eligible.length,familiesConsidered:families,coverageWarning:families.length<2?'PREMATCH_MULTI_MARKET_COVERAGE_INSUFFICIENT':null,alternatives:ranked.filter(item=>item!==selected).slice(0,5).map(item=>({market:item.market,family:item.family,score:Number.isFinite(item.score)?item.score:null,reason:discardReason(item.candidate,item.score)}))};
}
function selectionLabel(candidate={}){const raw=text(candidate.selection||candidate.pick||candidate.market?.selection).toLowerCase();const home=text(candidate.homeTeam||candidate.fixture?.home||candidate.dossier?.homeTeam);const away=text(candidate.awayTeam||candidate.fixture?.away||candidate.dossier?.awayTeam);return ({home:`victoria de ${home||'el equipo local'}`,away:`victoria de ${away||'el equipo visitante'}`,draw:'empate',yes:'sí',no:'no',over:'más de la línea',under:'menos de la línea'})[raw]||raw.replaceAll('_',' ');}
function evidenceSentence(kind,value){
  if(typeof value==='string'&&meaningful(value))return text(value);
  const v=object(value)||{};const parts=[];
  if(v.sampleSize)parts.push(`una muestra de ${v.sampleSize} partidos`);
  const recent=object(v.recentSample)||{};if(recent.homeMatches||recent.awayMatches)parts.push(`${recent.homeMatches||0} encuentros recientes del local y ${recent.awayMatches||0} del visitante`);
  const h2h=object(v.headToHead)||{};if(h2h.matches)parts.push(`${h2h.matches} enfrentamientos directos`);
  if(v.bookmakers)parts.push(`precios contrastados en ${v.bookmakers} operadores`);
  if(v.modelProbability!==undefined)parts.push(`probabilidad estimada del ${Math.round(Number(v.modelProbability)*100)}%`);
  if(v.summary&&meaningful(v.summary))parts.push(text(v.summary));
  const prefix={historical:'El histórico se apoya en',sporting:'La lectura deportiva incorpora',market:'La valoración de mercado utiliza'}[kind];
  return parts.length?`${prefix} ${parts.join(', ')}.`:'';
}
export function buildProfessionalPrematchNarrative(candidate={},ranking={}){
  const e=evidence(candidate);const home=text(candidate.homeTeam||candidate.fixture?.home||candidate.dossier?.homeTeam);const away=text(candidate.awayTeam||candidate.fixture?.away||candidate.dossier?.awayTeam);const market=marketName(candidate).replaceAll('_',' ');const odds=oddsValue(candidate);const probability=modelProbability(candidate);const implied=odds?1/odds:null;const edge=probability!==null&&implied!==null?probability-implied:null;
  const paragraphs=[];
  paragraphs.push(`El análisis de ${home} contra ${away} no parte de elegir un ganador por defecto. Se compararon ${ranking.eligibleCandidates||1} opciones verificadas y la mejor valoración corresponde a ${selectionLabel(candidate)} en el mercado ${market}, a cuota ${odds}.`);
  const historical=evidenceSentence('historical',e.historical);if(historical)paragraphs.push(`${historical} Esta información sirve para medir si el escenario se repite con suficiente frecuencia y no para convertir una tendencia aislada en una certeza.`);
  const sporting=evidenceSentence('sporting',e.sporting);if(sporting)paragraphs.push(`${sporting} Su relevancia está en explicar por qué el desarrollo esperado del partido favorece precisamente esta selección y no cualquier apuesta sobre el encuentro.`);
  const marketEvidence=evidenceSentence('market',e.market);if(marketEvidence)paragraphs.push(`${marketEvidence}${edge!==null?` La cuota implica aproximadamente un ${Math.round(implied*100)}% de probabilidad, frente al ${Math.round(probability*100)}% estimado; la diferencia de ${Math.round(edge*100)} puntos porcentuales constituye la ventaja que se somete a revisión.`:' La cuota solo se considera valiosa porque está respaldada por la evidencia deportiva e histórica anterior.'}`);
  if(ranking.alternatives?.length)paragraphs.push(`Se descartaron otras opciones porque ofrecían una combinación inferior de ventaja, estabilidad o evidencia específica. ${ranking.alternatives.slice(0,3).map(item=>`${item.market.replaceAll('_',' ')}: ${item.reason}`).join(' ')}`);
  return paragraphs.join('\n\n');
}
export function preparePrematchPick(readiness={}){
  const ranking=rankPrematchMarkets(readiness);const fallback=object(readiness.bestPick);const pick=ranking.selected?.candidate||fallback;
  if(!pick)return {pick:null,ranking};
  const existing=text(pick.sportsThesis||pick.sportingThesis||pick.committee?.thesis||pick.explanation?.grounded?.summary);
  const narrative=buildProfessionalPrematchNarrative(pick,ranking);
  return {pick:{...pick,sportsThesis:existing&&!GENERIC_TEXT.test(existing)&&existing.length>=220?existing:narrative,marketIntelligence:{strategy:'BEST_VERIFIED_PREMATCH_MARKET',...ranking,selected:ranking.selected?{market:ranking.selected.market,family:ranking.selected.family,score:ranking.selected.score}:null}},ranking};
}
export {GENERIC_TEXT,RESULT_MARKETS,collectPrematchCandidates,scoreCandidate};
