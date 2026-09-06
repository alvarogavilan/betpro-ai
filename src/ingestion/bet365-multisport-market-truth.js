'use strict';

const DEFAULT_SPORTS = Object.freeze([
  'football','basketball','tennis','baseball','ice_hockey','american_football','mma','boxing','golf','darts','rugby','cricket','volleyball','handball','table_tennis','esports'
]);

const GENERIC_MARKET_KEYS = Object.freeze(new Set([
  'moneyline','match_winner','spread','handicap','total','totals','over_under','draw_no_bet','double_chance',
  'team_total','player_points','player_goals','player_assists','player_shots','player_shots_on_target','player_cards',
  'first_period','second_period','third_period','first_half','second_half','set_betting','game_betting','race_to_n',
  'next_score','next_goal','next_point','next_10_minutes','result_at_time','winning_margin','method_of_victory'
]));

function clean(value){return String(value??'').trim();}
function norm(value){return clean(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'');}
function decimalOdd(row={}){const value=Number(row.decimalOdd??row.odds??row.price??row.odd);return Number.isFinite(value)&&value>1?value:null;}
function lineValue(row={},market={}){for(const value of [row.line,row.total,row.handicap,row.points,row.threshold,market.line,market.total,market.handicap]){if(value===undefined||value===null||value==='')continue;const n=Number(value);if(Number.isFinite(n))return n;}return null;}
function periodOf(market={}){
  const label=norm([market.period,market.segment,market.timeframe,market.name,market.market].filter(Boolean).join(' '));
  if(/first_half|1st_half|half_1/.test(label))return'first_half';
  if(/second_half|2nd_half|half_2/.test(label))return'second_half';
  if(/first_quarter|1st_quarter|quarter_1/.test(label))return'first_quarter';
  if(/second_quarter|2nd_quarter|quarter_2/.test(label))return'second_quarter';
  if(/third_quarter|3rd_quarter|quarter_3/.test(label))return'third_quarter';
  if(/fourth_quarter|4th_quarter|quarter_4/.test(label))return'fourth_quarter';
  if(/first_period|period_1/.test(label))return'first_period';
  if(/second_period|period_2/.test(label))return'second_period';
  if(/third_period|period_3/.test(label))return'third_period';
  if(/set_1|first_set|1st_set/.test(label))return'first_set';
  if(/set_2|second_set|2nd_set/.test(label))return'second_set';
  if(/set_3|third_set|3rd_set/.test(label))return'third_set';
  if(/game_\d+/.test(label))return label.match(/game_\d+/)[0];
  return'full_event';
}
function rowsForMarket(market={}){
  if(Array.isArray(market.odds))return market.odds;
  if(Array.isArray(market.selections))return market.selections;
  if(Array.isArray(market.outcomes))return market.outcomes;
  if(market.odds&&typeof market.odds==='object')return[market.odds];
  return[];
}
function marketFamily(market={}){
  const label=norm([market.name,market.market,market.group,market.category].filter(Boolean).join(' '));
  if(/shots_on_target/.test(label)&&/player/.test(label))return'player_shots_on_target';
  if(/shots_on_target/.test(label)&&/team/.test(label))return'team_shots_on_target';
  if(/shots/.test(label)&&/player/.test(label))return'player_shots';
  if(/shots/.test(label)&&/team/.test(label))return'team_shots';
  if(/card/.test(label)&&/player/.test(label))return'player_cards';
  if(/card/.test(label)&&/team/.test(label))return'team_cards';
  if(/corner/.test(label)&&/team/.test(label))return'team_corners';
  if(/corner/.test(label))return'total_corners';
  if(/next_10_minutes/.test(label)||(/next/.test(label)&&/10/.test(label)&&/minute/.test(label)))return'next_10_minutes';
  if(/result_at/.test(label)&&/(minute|time)/.test(label))return'result_at_time';
  if(/first_goal_method|method_of_first_goal/.test(label))return'first_goal_method';
  if(/first_to_/.test(label)&&/corner/.test(label))return'first_to_n_corners';
  if(/player/.test(label)&&/(point|goal|assist|rebound|ace|double_fault|strikeout|hit|home_run|touchdown|reception|yard)/.test(label))return label;
  if(/moneyline|match_winner|1x2/.test(label))return'match_winner';
  if(/handicap|spread/.test(label))return'handicap';
  if(/total|over_under|overunder/.test(label))return'total';
  return label||null;
}
function entityScope(row={},market={}){
  const team=clean(row.team??row.teamName??market.team??market.teamName);
  const player=clean(row.player??row.playerName??row.participant??market.player??market.playerName);
  if(player)return{scope:'player',player};
  if(team)return{scope:'team',team};
  return{scope:'event'};
}
function selectionOf(row={}){
  const raw=clean(row.selection??row.name??row.outcome??row.side??row.label??row.value);
  if(raw)return raw;
  for(const key of ['home','draw','away','over','under','yes','no']){const price=Number(row[key]);if(Number.isFinite(price)&&price>1)return key;}
  return null;
}
function expandRow(row={}){
  if(selectionOf(row))return[row];
  const out=[];
  for(const key of ['home','draw','away','over','under','yes','no']){const price=Number(row[key]);if(Number.isFinite(price)&&price>1)out.push({...row,selection:key,decimalOdd:price});}
  return out;
}
function normalizeMarketInventory(payload={},options={}){
  const sport=norm(options.sport??payload.sport??payload.sportKey??payload.sport_name)||'unknown';
  const eventId=clean(options.eventId??payload.eventId??payload.id);
  const bookmaker=clean(options.bookmaker||'Bet365');
  const timestamp=options.timestamp??payload.updatedAt??payload.timestamp??null;
  const quotes=[];
  const markets=Array.isArray(options.markets)?options.markets:(Array.isArray(payload?.bookmakers?.[bookmaker])?payload.bookmakers[bookmaker]:[]);
  for(const market of markets){
    const family=marketFamily(market); if(!family)continue;
    const period=periodOf(market);
    for(const raw of rowsForMarket(market))for(const row of expandRow(raw)){
      const odd=decimalOdd(row); if(!odd)continue;
      const selection=selectionOf(row); if(!selection)continue;
      const scope=entityScope(row,market),line=lineValue(row,market);
      quotes.push({sport,eventId,bookmaker,family,rawMarketName:clean(market.name??market.market??market.label),period,selection,decimalOdd:odd,timestamp,...scope,...(line===null?{}:{line})});
    }
  }
  return quotes;
}
function coverageSummary(quotes=[]){
  const sports=new Set(),families=new Set(),players=new Set(),teams=new Set(),periods=new Set();
  for(const q of quotes){if(q.sport)sports.add(q.sport);if(q.family)families.add(q.family);if(q.player)players.add(q.player);if(q.team)teams.add(q.team);if(q.period)periods.add(q.period);}
  return{quotes_seen:quotes.length,sports_seen:[...sports],families_seen:[...families],players_seen:players.size,teams_seen:teams.size,periods_seen:[...periods],generic_family_coverage:[...families].filter(f=>GENERIC_MARKET_KEYS.has(f)).length};
}

module.exports={DEFAULT_SPORTS,GENERIC_MARKET_KEYS,norm,periodOf,marketFamily,rowsForMarket,normalizeMarketInventory,coverageSummary};
