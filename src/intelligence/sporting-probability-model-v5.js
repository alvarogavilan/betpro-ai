const base=require('./sporting-probability-model-v4.js');

// 2026-09-13 (explicit CEO order: "no quiero tres casas, con el mercado de bet365 me basta. Y
// construye lo que tengas que construir"): investigation confirmed the REAL live production path
// (feed-pipeline.js -> pick-pipeline-orchestrator.js -> this module chain) already prices every
// family from Bet365 alone (MIN_VALID_BOOKMAKERS=1, feed-pipeline.js) -- the 3-bookmaker
// requirement only ever existed in a diagnostic/manual-audit module never wired into the cron
// chain (comprehensive-prematch-market-analysis-base/-v2/-v3.js, fixed separately). What was
// genuinely missing: four governed market families (asian_corners, corner_winner, asian_cards,
// card_winner) had ZERO real independent probability model anywhere, so they could never reach a
// deliverable pick regardless of bookmaker count -- every quote for them just sat pending forever.
//
// Built from the exact same real, already-ingested, already-proven inputs total_corners/
// team_corners/total_cards/team_cards already use (deriveCornerLambdas/deriveCardLambdas, real
// API-Football corner-kick/card statistical tendencies, >=5-real-match gate) -- no new data
// source, no new API calls, nothing fabricated:
//   - corner_winner/card_winner: a genuine 3-way (home/draw/away) market on which side has more
//     corners/cards. Reuses europeanHandicapProfile(grid,0,selection) unchanged -- a 0-line
//     European handicap on a corner/card scoreboard IS exactly a "who has more" 3-way market,
//     computed over a real bivariate Poisson grid built from each side's own real corner/card
//     mean (pairScoreGrid), not from goals.
//   - asian_corners/asian_cards: total_corners/total_cards generalized to a real Asian (quarter)
//     line, reusing the exact same quarter-line stake-split decomposition already proven for
//     asian_handicap (asianHandicapComponents) -- a whole-number sub-component can push (the
//     total lands exactly on it), a half-line sub-component never can, matching how a real
//     sportsbook settles a quarter-line total.
// Every one of these still goes through the same applyIndependentModel() gates as every other
// independent family: >=5 real matches per side, MIN_INDEPENDENT_EV/EDGE, disagreement cap, and
// the same conservative calibration reserve -- nothing here bypasses a single existing safeguard.

function clean(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value||0)*factor)/factor;}
function factorial(value){let result=1;for(let i=2;i<=value;i++)result*=i;return result;}
function poisson(lambda,k){return Math.exp(-lambda)*(lambda**k)/factorial(k);}

// Generous per-side cap for a corner/card 3-way grid -- real per-team corner counts essentially
// never exceed ~15 and card counts almost never exceed ~8 in a real match, so 30 leaves the
// Poisson tail beyond it astronomically small while staying cheap (31x31 cells).
const MAX_PAIR_COUNT=30;
// Generous total-count cap for an Asian corners/cards total line (mirrors MAX_CORNERS/MAX_CARDS
// in the base/v2 modules, widened slightly since a quarter line can sit just above a real total).
const MAX_ASIAN_TOTAL_COUNT=60;

function pairScoreGrid(homeLambda,awayLambda){
  const rows=[];
  for(let home=0;home<=MAX_PAIR_COUNT;home++)for(let away=0;away<=MAX_PAIR_COUNT;away++)rows.push({home,away,p:poisson(homeLambda,home)*poisson(awayLambda,away)});
  const mass=rows.reduce((sum,row)=>sum+row.p,0)||1;
  return rows.map(row=>({...row,p:row.p/mass}));
}
function winnerProfile(grid,selection){return base.europeanHandicapProfile(grid,0,clean(selection).toLowerCase());}

function asianTotalProfile(lambda,rawLine,selection,maxCount=MAX_ASIAN_TOTAL_COUNT){
  const pick=clean(selection).toLowerCase();if(pick!=='over'&&pick!=='under')return null;
  const line=finite(rawLine);if(line===null)return null;
  let win=0,push=0,loss=0;
  for(const{line:subLine,weight}of base.asianHandicapComponents(line)){
    for(let count=0;count<=maxCount;count++){
      const p=poisson(lambda,count);
      if(pick==='over'){if(count>subLine)win+=p*weight;else if(count===subLine)push+=p*weight;else loss+=p*weight;}
      else{if(count<subLine)win+=p*weight;else if(count===subLine)push+=p*weight;else loss+=p*weight;}
    }
  }
  const mass=win+push+loss;if(mass<=0)return null;
  return{win:win/mass,push:push/mass,loss:loss/mass};
}

// The base module's applyIndependentModel() labels lambdas.modelKind==='corners' correctly
// (homeExpectedCorners/awayExpectedCorners) but mislabels 'cards' as goals -- v2.js's
// decorateCardsResult already fixes this for total_cards but isn't exported; duplicated here
// (same fields, same fix) rather than adding a new export to an existing, tested file.
function decorateCardsLabel(result={},lambdas={}){
  const model=result?.consensusTrace?.independentModel||result?.marketAnalysis?.sportingModel;
  if(!model||model.ready===false)return result;
  const cardModel={...model,modelKind:'cards',homeExpectedCards:round(lambdas.homeLambda,3),awayExpectedCards:round(lambdas.awayLambda,3),totalExpectedCards:round(lambdas.homeLambda+lambdas.awayLambda,3)};
  delete cardModel.homeExpectedGoals;delete cardModel.awayExpectedGoals;
  return{...result,marketAnalysis:{...(result.marketAnalysis||{}),sportingModel:cardModel},consensusTrace:{...(result.consensusTrace||{}),independentModel:cardModel},metricsSource:{...(result.metricsSource||{}),modelProbabilityPct:'independent_real_card_tendency_poisson_conservative_lower_bound',fairOdd:'independent_real_card_tendency_poisson_conservative_lower_bound'}};
}
function appendThesis(result={},sentence=''){return{...result,sportingThesis:`${clean(result.sportingThesis||result.thesis)} ${sentence}`.trim()};}

function applyAsianTotalModel(event={},family){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct);
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const isCards=family==='asian_cards',lambdas=isCards?base.deriveCardLambdas(event):base.deriveCornerLambdas(event);
  if(!lambdas)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:isCards?'cards':'corners',homeMatches:0,awayMatches:0,h2hMatches:0});
  const lambda=lambdas.homeLambda+lambdas.awayLambda,profile=asianTotalProfile(lambda,event.line,event.selection);
  if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',lambdas);
  let result=base.applyIndependentModel(event,lambdas,[],odd,marketProbabilityRaw,profile);
  if(isCards)result=decorateCardsLabel(result,lambdas);
  return appendThesis(result,`Línea asiática de ${isCards?'tarjetas':'córners'}: línea real ${clean(event.line)}, probabilidad conservadora ${result?.consensusTrace?.independentModel?.conservativeProbabilityPct??'—'}% para ${clean(event.selection)}.`);
}
function applyWinnerModel(event={},family){
  const odd=base.bet365Odd(event),marketProbabilityRaw=finite(event.modelProbabilityPct);
  if(marketProbabilityRaw===null||odd===null||event?.intelligenceEvidence?.joined!==true)return event;
  const isCards=family==='card_winner',lambdas=isCards?base.deriveCardLambdas(event):base.deriveCornerLambdas(event);
  if(!lambdas)return base.blockedIndependent(event,'INDEPENDENT_SAMPLE_TOO_SMALL',{modelKind:isCards?'cards':'corners',homeMatches:0,awayMatches:0,h2hMatches:0});
  const grid=pairScoreGrid(lambdas.homeLambda,lambdas.awayLambda),profile=winnerProfile(grid,event.selection);
  if(!profile)return base.blockedIndependent(event,'INDEPENDENT_MARKET_MODEL_UNSUPPORTED',lambdas);
  let result=base.applyIndependentModel(event,lambdas,grid,odd,marketProbabilityRaw,profile);
  if(isCards)result=decorateCardsLabel(result,lambdas);
  return appendThesis(result,`Ganador de ${isCards?'tarjetas':'córners'}: probabilidad conservadora ${result?.consensusTrace?.independentModel?.conservativeProbabilityPct??'—'}% para ${clean(event.selection)}.`);
}

function applySportingProbabilityModel(event={}){
  const family=base.canonicalFamily(event.family||event.market),period=clean(event.period||'full_match').toLowerCase();
  if(period==='full_match'&&base.independentLane(event)){
    if(family==='asian_corners'||family==='asian_cards')return applyAsianTotalModel(event,family);
    if(family==='corner_winner'||family==='card_winner')return applyWinnerModel(event,family);
  }
  return base.applySportingProbabilityModel(event);
}

module.exports={...base,MAX_PAIR_COUNT,MAX_ASIAN_TOTAL_COUNT,pairScoreGrid,winnerProfile,asianTotalProfile,applyAsianTotalModel,applyWinnerModel,applySportingProbabilityModel};
