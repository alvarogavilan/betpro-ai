const PERIOD_ALIASES=Object.freeze({'1H':'first_half','1ST HALF':'first_half','FIRST HALF':'first_half','HALF TIME':'first_half','HT':'first_half','2H':'second_half','2ND HALF':'second_half','SECOND HALF':'second_half','FULL TIME':'full_match','MATCH':'full_match','90 MINUTES':'full_match','FT':'full_match','LIVE':'live'});
const FAMILY_RULES=Object.freeze([
  ['team_total_goals',/TEAM.*TOTAL.*GOALS|TOTAL.*GOALS.*(HOME|AWAY)/],['player_goals',/PLAYER.*GOALS|ANYTIME GOALSCORER|FIRST GOALSCORER|LAST GOALSCORER/],['player_shots_on_target',/PLAYER.*SHOTS.*ON TARGET/],['player_shots',/PLAYER.*SHOTS(?!.*ON TARGET)/],['player_cards',/PLAYER.*CARDS|PLAYER.*BOOKED/],['player_assists',/PLAYER.*ASSISTS/],['team_shots_on_target',/TEAM.*SHOTS.*ON TARGET|SHOTS.*ON TARGET.*(HOME|AWAY)/],['team_shots',/TEAM.*SHOTS|SHOTS.*(HOME|AWAY)/],['team_corners',/TEAM.*CORNERS|CORNERS.*(HOME|AWAY)/],['team_cards',/TEAM.*CARDS|CARDS.*(HOME|AWAY)/],['total_goals',/TOTAL.*GOALS|GOALS.*OVER|GOALS.*UNDER|OVER\/UNDER.*GOALS|^TOTALS?$|^OU$/],['btts',/BOTH TEAMS.*SCORE|BTTS/],['match_winner',/MATCH WINNER|MONEYLINE|^ML$|^1X2$/],['double_chance',/DOUBLE CHANCE/],['draw_no_bet',/DRAW NO BET|DNB/],['asian_handicap',/ASIAN.*HANDICAP|^AH$|SPREAD/],['european_handicap',/EUROPEAN.*HANDICAP|3 WAY HANDICAP/],['asian_corners',/ASIAN.*CORNERS|CORNERS.*HANDICAP/],['total_corners',/TOTAL.*CORNERS|CORNERS.*OVER|CORNERS.*UNDER/],['corner_winner',/MOST CORNERS|CORNER.*WINNER/],['asian_cards',/ASIAN.*CARDS|CARDS.*HANDICAP/],['total_cards',/TOTAL.*CARDS|CARDS.*OVER|CARDS.*UNDER/],['card_winner',/MOST CARDS|CARD.*WINNER/],['total_shots',/TOTAL.*SHOTS(?!.*ON TARGET)/],['shots_on_target',/SHOTS.*ON TARGET/],['offsides',/OFFSIDES/],['fouls',/FOULS/],['goalkeeper_saves',/GOALKEEPER.*SAVES|KEEPER.*SAVES/],['correct_score',/CORRECT SCORE/],['winning_margin',/WINNING MARGIN/],['clean_sheet',/CLEAN SHEET/],['win_to_nil',/WIN TO NIL/],['odd_even_goals',/ODD.*EVEN.*GOALS/],['first_team_to_score',/FIRST TEAM TO SCORE/],['last_team_to_score',/LAST TEAM TO SCORE/],['race_to_goals',/RACE TO .*GOALS/]
]);
function clean(value){return String(value??'').trim();}
function normalizedLabel(value){return clean(value).toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();}
const TEAM_NAME_SELECTION_FAMILIES=new Set(['match_winner','draw_no_bet','asian_handicap','european_handicap','first_team_to_score','last_team_to_score','corner_winner','card_winner']);
const TEAM_SCOPED_FAMILIES=new Set(['team_total_goals','team_shots_on_target','team_shots','team_corners','team_cards','clean_sheet','win_to_nil']);
function comparableTeamText(value){return clean(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'');}
function teamNameSelection(rawLabel,context={}){
  const label=comparableTeamText(rawLabel),homeTeam=comparableTeamText(context.homeTeam),awayTeam=comparableTeamText(context.awayTeam);
  if(homeTeam&&label.startsWith(homeTeam))return'home';
  if(awayTeam&&label.startsWith(awayTeam))return'away';
  return null;
}
function contextualSelection(rawLabel,family,context={}){
  const direct=(TEAM_NAME_SELECTION_FAMILIES.has(family)&&teamNameSelection(rawLabel,context))||null;
  if(direct)return direct;
  const label=normalizedLabel(rawLabel),home=normalizedLabel(context.homeTeam),away=normalizedLabel(context.awayTeam);
  if(family==='double_chance'){
    if(home&&label.includes(home)&&(/DRAW|TIE|X/.test(label)))return'home_or_draw';
    if(away&&label.includes(away)&&(/DRAW|TIE|X/.test(label)))return'away_or_draw';
    if(home&&away&&label.includes(home)&&label.includes(away))return'home_or_away';
  }
  if(['first_team_to_score','last_team_to_score'].includes(family)&&/NO GOAL|NONE|NEITHER/.test(label))return'none';
  return null;
}
function canonicalPeriod(...values){const label=normalizedLabel(values.filter(Boolean).join(' '));for(const[alias,period]of Object.entries(PERIOD_ALIASES))if(label.includes(alias))return period;if(/FIRST\s*45|MINUTES?\s*1\s*[-–]\s*45/.test(label))return'first_half';if(/SECOND\s*45|MINUTES?\s*46\s*[-–]\s*90/.test(label))return'second_half';return'full_match';}
function canonicalFamily(...values){const label=normalizedLabel(values.filter(Boolean).join(' '));for(const[family,pattern]of FAMILY_RULES)if(pattern.test(label))return family;return null;}
function teamScopedFamilyFromContext(marketLabel,context={}){
  const label=normalizedLabel(marketLabel),compact=comparableTeamText(marketLabel),home=comparableTeamText(context.homeTeam),away=comparableTeamText(context.awayTeam),mentionsTeam=Boolean((home&&compact.includes(home))||(away&&compact.includes(away)));
  if(!mentionsTeam)return null;
  if(/CLEAN SHEET/.test(label))return'clean_sheet';
  if(/WIN TO NIL/.test(label))return'win_to_nil';
  if(/SHOTS?.*ON TARGET|ON TARGET.*SHOTS?/.test(label)&&!/PLAYER/.test(label))return'team_shots_on_target';
  if(/SHOTS?/.test(label)&&!/PLAYER/.test(label))return'team_shots';
  if(/CORNERS?/.test(label)&&!/HANDICAP|MOST|PLAYER/.test(label))return'team_corners';
  if(/CARDS?|BOOKINGS?/.test(label)&&!/HANDICAP|MOST|PLAYER/.test(label))return'team_cards';
  if(/GOALS?/.test(label)&&!/PLAYER|FIRST TEAM TO SCORE|LAST TEAM TO SCORE|RACE TO|ODD.*EVEN/.test(label))return'team_total_goals';
  return null;
}
function canonicalSelection(value){
  const label=normalizedLabel(value),aliases={'1':'home',X:'draw','2':'away',HOME:'home',DRAW:'draw',AWAY:'away',YES:'yes',NO:'no',OVER:'over',UNDER:'under',ODD:'odd',EVEN:'even',NONE:'none',TIE:'draw'};
  if(aliases[label])return aliases[label];
  if(/^HOME\s*OR\s*DRAW$|^1X$/.test(label))return'home_or_draw';
  if(/^AWAY\s*OR\s*DRAW$|^X2$/.test(label))return'away_or_draw';
  if(/^HOME\s*OR\s*AWAY$|^12$/.test(label))return'home_or_away';
  if(/^HOME\b|^HOST\b|^LOCAL\b/.test(label))return'home';
  if(/^AWAY\b|^VISITOR\b|^VISITANTE\b/.test(label))return'away';
  if(/^OVER\b/.test(label))return'over';
  if(/^UNDER\b/.test(label))return'under';
  return clean(value).toLowerCase().replace(/\s+/g,'_')||null;
}
function keyedPriceRows(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))return[];
  const explicit=value.selection??value.name??value.outcome??value.side??value.label??value.runner??value.participant;
  const direct=value.decimalOdd??value.decimalOdds??value.price??value.odd??value.decimal??value.value;
  if(explicit!==undefined||direct!==undefined)return[value];
  return Object.entries(value).flatMap(([selection,raw])=>{
    if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
      const odd=raw.decimalOdd??raw.decimalOdds??raw.price??raw.odd??raw.decimal??raw.value;
      return Number.isFinite(Number(odd))&&Number(odd)>1?[{...raw,selection,decimalOdd:Number(odd)}]:[];
    }
    const odd=Number(raw);return Number.isFinite(odd)&&odd>1?[{selection,decimalOdd:odd}]:[];
  });
}
function rowsForMarket(market={}){if(Array.isArray(market.odds))return market.odds;if(Array.isArray(market.selections))return market.selections;if(Array.isArray(market.outcomes))return market.outcomes;if(Array.isArray(market.prices))return market.prices;if(Array.isArray(market.runners))return market.runners;if(market.odds&&typeof market.odds==='object')return keyedPriceRows(market.odds);if(market.prices&&typeof market.prices==='object')return keyedPriceRows(market.prices);if(market.selections&&typeof market.selections==='object')return keyedPriceRows(market.selections);if(market.outcomes&&typeof market.outcomes==='object')return keyedPriceRows(market.outcomes);return[];}
function expandRow(row={}){const explicit=row.selection??row.name??row.outcome??row.side??row.label??row.runner??row.participant;if(explicit!==undefined&&explicit!==null)return[row];const expanded=[];for(const [key,raw] of Object.entries(row)){if(['line','handicap','total','hdp','hd','points','point','spread','threshold','updatedAt','timestamp'].includes(key))continue;const odd=Number(raw);if(Number.isFinite(odd)&&odd>1)expanded.push({...row,selection:key,decimalOdd:odd});}return expanded;}
function decimalOddFrom(row={}){const raw=row.decimalOdd??row.decimalOdds??row.odds??row.price??row.odd??row.decimal??row.value;if(raw===null||raw===undefined||raw==='')return NaN;return Number(raw);}
function embeddedLine(...values){const label=values.map(clean).filter(Boolean).join(' '),signed=label.match(/(?:^|\s)([+-]?\d+(?:\.\d+)?)(?:\s|$)/);return signed?Number(signed[1]):null;}
function lineFrom(row={},market={}){const raw=row.line??row.handicap??row.total??row.hdp??row.hd??row.points??row.point??row.spread??row.threshold??market.line??market.handicap??market.total??market.hdp??market.hd??market.points??market.spread??market.threshold;if(raw!==undefined&&raw!==null&&raw!==''){const parsed=Number(raw);if(Number.isFinite(parsed))return parsed;}const parsed=embeddedLine(row.selection,row.name,row.outcome,row.side,row.label,row.runner,row.participant,market.name,market.market,market.label);return Number.isFinite(parsed)?parsed:null;}
function teamFrom(row={},market={},context={}){const explicit=clean(row.team??row.teamName??market.team??market.teamName),label=normalizedLabel([explicit,row.participant,row.side,row.selection,row.name,market.team,market.participant,market.name,market.market,market.label].filter(Boolean).join(' '));if(/\bHOME\b|\bHOST\b|\bLOCAL\b/.test(label))return'home';if(/\bAWAY\b|\bVISITOR\b|\bVISITANTE\b/.test(label))return'away';const compact=comparableTeamText([explicit,row.participant,row.selection,row.name,market.participant,market.name,market.market,market.label].filter(Boolean).join(' ')),home=comparableTeamText(context.homeTeam),away=comparableTeamText(context.awayTeam);if(home&&compact.includes(home))return'home';if(away&&compact.includes(away))return'away';return null;}
function playerFrom(row={},market={}){return clean(row.player??row.playerName??row.participant??market.player??market.playerName)||null;}
function normalizeBet365MarketRows(markets=[],options={}){const bookmaker=clean(options.bookmaker||'Bet365'),fallbackTimestamp=options.timestamp||null,context=options.context||{},quotes=[];for(const market of Array.isArray(markets)?markets:[]){const marketLabel=market?.name??market?.market??market?.label,family=teamScopedFamilyFromContext(marketLabel,context)||canonicalFamily(marketLabel,market?.group,market?.category);if(!family)continue;const period=canonicalPeriod(marketLabel,market?.period,market?.segment,market?.timeframe),timestamp=market?.updatedAt??market?.timestamp??fallbackTimestamp;for(const row of rowsForMarket(market))for(const expanded of expandRow(row)){const decimalOdd=decimalOddFrom(expanded),rawSelectionLabel=expanded.selection??expanded.name??expanded.outcome??expanded.side??expanded.label??expanded.runner??expanded.participant,selection=contextualSelection(rawSelectionLabel,family,context)||canonicalSelection(rawSelectionLabel);if(!selection||!Number.isFinite(decimalOdd)||decimalOdd<=1)continue;const quote={family,market:family,period,selection,decimalOdd,bookmaker,timestamp},line=lineFrom(expanded,market),team=TEAM_SCOPED_FAMILIES.has(family)?teamFrom(expanded,market,context):null,player=playerFrom(expanded,market);if(line!==null)quote.line=line;if(team)quote.team=team;if(player)quote.player=player;quotes.push(quote);}}return quotes;}

module.exports={PERIOD_ALIASES,FAMILY_RULES,TEAM_NAME_SELECTION_FAMILIES,TEAM_SCOPED_FAMILIES,canonicalPeriod,canonicalFamily,teamScopedFamilyFromContext,canonicalSelection,teamNameSelection,contextualSelection,keyedPriceRows,normalizeBet365MarketRows,rowsForMarket,expandRow,decimalOddFrom,lineFrom,embeddedLine,teamFrom,playerFrom};
