const LIVE_MARKET_CATALOG = Object.freeze([
  { family:'goals', market:'next_goal', period:'live', lines:['home','away','none'] },
  { family:'goals', market:'team_to_score', period:'live', lines:['home','away'] },
  { family:'goals', market:'total_goals', period:'full_match', lines:[0.5,1.5,2.5,3.5,4.5,5.5] },
  { family:'goals', market:'total_goals', period:'first_half', lines:[0.5,1.5,2.5] },
  { family:'goals', market:'total_goals', period:'second_half', lines:[0.5,1.5,2.5,3.5] },
  { family:'goals', market:'team_total_goals', period:'full_match', lines:[0.5,1.5,2.5,3.5] },
  { family:'goals', market:'team_total_goals', period:'first_half', lines:[0.5,1.5,2.5] },
  { family:'goals', market:'team_total_goals', period:'second_half', lines:[0.5,1.5,2.5] },
  { family:'goals', market:'btts', period:'full_match', lines:['yes','no'] },
  { family:'goals', market:'btts', period:'first_half', lines:['yes','no'] },
  { family:'goals', market:'btts', period:'second_half', lines:['yes','no'] },
  { family:'result', market:'match_winner', period:'full_match', lines:['home','draw','away'] },
  { family:'result', market:'double_chance', period:'full_match', lines:['1x','12','x2'] },
  { family:'result', market:'draw_no_bet', period:'full_match', lines:['home','away'] },
  { family:'handicap', market:'asian_handicap', period:'full_match', lines:[-2.5,-2,-1.5,-1,-0.75,-0.5,-0.25,0,0.25,0.5,0.75,1,1.5,2,2.5] },
  { family:'handicap', market:'asian_handicap', period:'first_half', lines:[-1.5,-1,-0.75,-0.5,-0.25,0,0.25,0.5,0.75,1,1.5] },
  { family:'handicap', market:'asian_handicap', period:'second_half', lines:[-1.5,-1,-0.75,-0.5,-0.25,0,0.25,0.5,0.75,1,1.5] },
  { family:'corners', market:'total_corners', period:'full_match', lines:[4.5,5.5,6.5,7.5,8.5,9.5,10.5,11.5,12.5,13.5] },
  { family:'corners', market:'total_corners', period:'first_half', lines:[1.5,2.5,3.5,4.5,5.5,6.5] },
  { family:'corners', market:'total_corners', period:'second_half', lines:[1.5,2.5,3.5,4.5,5.5,6.5,7.5] },
  { family:'corners', market:'team_corners', period:'full_match', lines:[1.5,2.5,3.5,4.5,5.5,6.5,7.5] },
  { family:'corners', market:'team_corners', period:'first_half', lines:[0.5,1.5,2.5,3.5,4.5] },
  { family:'corners', market:'team_corners', period:'second_half', lines:[0.5,1.5,2.5,3.5,4.5,5.5] },
  { family:'corners', market:'corner_handicap', period:'full_match', lines:[-3.5,-2.5,-1.5,-0.5,0.5,1.5,2.5,3.5] },
  { family:'cards', market:'total_cards', period:'full_match', lines:[2.5,3.5,4.5,5.5,6.5,7.5] },
  { family:'cards', market:'total_cards', period:'first_half', lines:[0.5,1.5,2.5,3.5] },
  { family:'cards', market:'total_cards', period:'second_half', lines:[0.5,1.5,2.5,3.5,4.5] },
  { family:'cards', market:'team_cards', period:'full_match', lines:[0.5,1.5,2.5,3.5,4.5] },
  { family:'shots', market:'total_shots', period:'full_match', lines:[10.5,12.5,14.5,16.5,18.5,20.5,22.5,24.5] },
  { family:'shots', market:'shots_on_target', period:'full_match', lines:[3.5,4.5,5.5,6.5,7.5,8.5,9.5] },
  { family:'players', market:'player_shots', period:'full_match', lines:[0.5,1.5,2.5,3.5] },
  { family:'players', market:'player_shots_on_target', period:'full_match', lines:[0.5,1.5,2.5] },
  { family:'players', market:'player_fouls', period:'full_match', lines:[0.5,1.5,2.5,3.5] },
  { family:'players', market:'player_cards', period:'full_match', lines:['yes','no'] },
  { family:'players', market:'player_to_score', period:'live', lines:['yes','no'] }
]);

function catalogueSummary(){
  const families=[...new Set(LIVE_MARKET_CATALOG.map(item=>item.family))];
  const periods=[...new Set(LIVE_MARKET_CATALOG.map(item=>item.period))];
  const selections=LIVE_MARKET_CATALOG.reduce((sum,item)=>sum+item.lines.length,0);
  return { definitions:LIVE_MARKET_CATALOG.length,families,periods,selections,quoteRequired:true,bet365Required:true };
}

module.exports={ LIVE_MARKET_CATALOG,catalogueSummary };
