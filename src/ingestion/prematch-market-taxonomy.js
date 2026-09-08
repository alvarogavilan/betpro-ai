const ANALYZED_PREMATCH_MARKET_FAMILIES=Object.freeze(new Set([
  'match_winner','double_chance','draw_no_bet','asian_handicap','european_handicap',
  'total_goals','total_goals_over_2_5','both_teams_to_score','btts','team_total_goals',
  'first_team_to_score','last_team_to_score','race_to_goals','odd_even_goals','clean_sheet','win_to_nil',
  'total_corners','asian_corners','corner_winner','team_corners',
  'total_cards','asian_cards','card_winner','team_cards',
  'total_shots','shots_on_target','team_shots','team_shots_on_target',
  'offsides','fouls','goalkeeper_saves','correct_score','winning_margin',
  'player_goals','player_shots','player_shots_on_target','player_cards','player_assists'
]));
const AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES=Object.freeze(new Set([
  'match_winner','double_chance','draw_no_bet','asian_handicap','european_handicap',
  'total_goals','total_goals_over_2_5','both_teams_to_score','btts','team_total_goals',
  'first_team_to_score','last_team_to_score','odd_even_goals','clean_sheet','win_to_nil',
  'total_corners','asian_corners','corner_winner','team_corners',
  'total_cards','asian_cards','card_winner','team_cards',
  'total_shots','shots_on_target','team_shots','team_shots_on_target'
]));
const AUTO_ELIGIBLE_PERIODS=Object.freeze(new Set(['full_match','first_half']));
const LINE_REQUIRED_FAMILIES=Object.freeze(new Set([
  'asian_handicap','european_handicap','total_goals','total_goals_over_2_5','team_total_goals',
  'total_corners','asian_corners','team_corners','total_cards','asian_cards','team_cards',
  'total_shots','shots_on_target','team_shots','team_shots_on_target','offsides','fouls','goalkeeper_saves',
  'player_shots','player_shots_on_target','player_cards'
]));
const TWO_WAY_HANDICAP_FAMILIES=Object.freeze(new Set(['asian_handicap','asian_corners','asian_cards']));
const TEAM_REQUIRED_FAMILIES=Object.freeze(new Set(['team_total_goals','team_corners','team_cards','team_shots','team_shots_on_target','clean_sheet','win_to_nil']));
const PLAYER_REQUIRED_FAMILIES=Object.freeze(new Set(['player_goals','player_shots','player_shots_on_target','player_cards','player_assists','goalkeeper_saves']));

function clean(value){return String(value??'').trim();}
function enumLabel(value){return clean(value).toLowerCase().replace(/[\/_-]+/g,' ').replace(/[^a-z0-9.+ ]+/g,' ').replace(/\s+/g,' ').trim();}
function enumKey(value){return enumLabel(value).replace(/\s+/g,'_');}
const FAMILY_ALIASES=Object.freeze({
  '1x2':'match_winner','moneyline':'match_winner','money_line':'match_winner','match_result':'match_winner','full_time_result':'match_winner',
  'total_goals_over_2.5':'total_goals','total_goals_over_2_5':'total_goals','over_under_goals':'total_goals','goals_over_under':'total_goals','totals':'total_goals','ou':'total_goals',
  'both_teams_to_score':'btts','both_teams_score':'btts','both_teams_to_score_btts':'btts',
  'team_totals':'team_total_goals','team_total':'team_total_goals',
  'asian_spread':'asian_handicap','spread':'asian_handicap','spreads':'asian_handicap','ah':'asian_handicap',
  '3_way_handicap':'european_handicap','three_way_handicap':'european_handicap',
  'corners_total':'total_corners','corner_total':'total_corners','total_corner':'total_corners',
  'cards_total':'total_cards','card_total':'total_cards','total_card':'total_cards',
  'shots_total':'total_shots','total_shot':'total_shots','shots_on_goal':'shots_on_target',
  'keeper_saves':'goalkeeper_saves','goalkeeper_save':'goalkeeper_saves'
});
function canonicalMarketFamily(value){
  const key=enumKey(value);
  if(!key)return'';
  return FAMILY_ALIASES[key]||key;
}
function canonicalPeriod(value){
  const key=enumKey(value);
  if(!key)return'full_match';
  if(['full_match','full_time','match','90_minutes','90_min','ft','prematch','pre_match'].includes(key))return'full_match';
  if(['first_half','1st_half','1h','half_time','halftime','ht','first_45','minutes_1_45'].includes(key))return'first_half';
  if(['second_half','2nd_half','2h','second_45','minutes_46_90'].includes(key))return'second_half';
  if(['live','in_play','inplay'].includes(key))return'live';
  return key;
}
function finiteLine(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function canonicalMarketLine(family,line,selection){
  if(!LINE_REQUIRED_FAMILIES.has(family)&&!TWO_WAY_HANDICAP_FAMILIES.has(family))return null;
  const parsed=finiteLine(line);if(parsed===null)return null;
  const normalized=TWO_WAY_HANDICAP_FAMILIES.has(family)&&clean(selection).toLowerCase()==='away'?-parsed:parsed;
  return Object.is(normalized,-0)?0:normalized;
}
function marketDimensions(quote={}){
  const family=canonicalMarketFamily(quote.family||quote.market);
  const team=TEAM_REQUIRED_FAMILIES.has(family)?clean(quote.team).toLowerCase()||null:null;
  const player=PLAYER_REQUIRED_FAMILIES.has(family)?clean(quote.player).toLowerCase()||null:null;
  return{family,period:canonicalPeriod(quote.period),line:canonicalMarketLine(family,quote.line,quote.selection),team,player};
}
function marketIdentity(value={}){const dimensions=typeof value==='string'?marketDimensions({market:value}):marketDimensions(value);return[dimensions.family,dimensions.period,dimensions.line===null?'':dimensions.line,dimensions.team||'',dimensions.player||''].join('|');}
function requiredSelectionsForMarket(value={}){
  const {family}=typeof value==='string'?marketDimensions({market:value}):marketDimensions(value);
  if(['match_winner','european_handicap','corner_winner','card_winner'].includes(family))return['home','draw','away'];
  if(family==='double_chance')return['home_or_draw','away_or_draw','home_or_away'];
  if(['draw_no_bet','asian_handicap','asian_corners','asian_cards'].includes(family))return['home','away'];
  if(['btts','clean_sheet','win_to_nil','player_goals','player_assists'].includes(family))return['yes','no'];
  if(['first_team_to_score','last_team_to_score'].includes(family))return['home','away','none'];
  if(family==='odd_even_goals')return['odd','even'];
  if(LINE_REQUIRED_FAMILIES.has(family)||['total_corners','total_cards','team_total_goals','team_corners','team_cards'].includes(family))return['over','under'];
  return null;
}
function analyzedMarketQuote(quote={}){return ANALYZED_PREMATCH_MARKET_FAMILIES.has(canonicalMarketFamily(quote.family||quote.market));}
function autoEligibleMarketQuote(quote={}){const dimensions=marketDimensions(quote),required=requiredSelectionsForMarket(quote);if(!AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES.has(dimensions.family)||!AUTO_ELIGIBLE_PERIODS.has(dimensions.period)||!required)return false;if(LINE_REQUIRED_FAMILIES.has(dimensions.family)&&dimensions.line===null)return false;if(TEAM_REQUIRED_FAMILIES.has(dimensions.family)&&!dimensions.team)return false;if(PLAYER_REQUIRED_FAMILIES.has(dimensions.family))return false;return true;}
function sameMarketIdentity(left={},right={}){return marketIdentity(left)===marketIdentity(right);}
function displayMarketIdentity(value={}){const dimensions=marketDimensions(value),parts=[dimensions.family,dimensions.period];if(dimensions.line!==null)parts.push(`line_${dimensions.line}`);if(dimensions.team)parts.push(`team_${dimensions.team}`);if(dimensions.player)parts.push(`player_${dimensions.player}`);return parts.join(':');}

module.exports={ANALYZED_PREMATCH_MARKET_FAMILIES,AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES,AUTO_ELIGIBLE_PERIODS,LINE_REQUIRED_FAMILIES,TWO_WAY_HANDICAP_FAMILIES,TEAM_REQUIRED_FAMILIES,PLAYER_REQUIRED_FAMILIES,canonicalMarketFamily,canonicalPeriod,finiteLine,canonicalMarketLine,marketDimensions,marketIdentity,requiredSelectionsForMarket,analyzedMarketQuote,autoEligibleMarketQuote,sameMarketIdentity,displayMarketIdentity};
