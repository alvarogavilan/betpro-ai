const MIN_FIRST_HALF_TEAM_SAMPLE=5;
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function completed(row={}){return['FT','AET','PEN'].includes(String(row?.fixture?.status?.short||'').trim().toUpperCase());}
function firstHalfResultForTeam(row={},teamId){
  if(!completed(row))return null;
  const homeId=Number(row?.teams?.home?.id),awayId=Number(row?.teams?.away?.id),homeGoals=finite(row?.score?.halftime?.home),awayGoals=finite(row?.score?.halftime?.away);
  if(homeGoals===null||awayGoals===null)return null;
  const id=Number(teamId),isHome=id===homeId,isAway=id===awayId;if(!isHome&&!isAway)return null;
  return{scored:isHome?homeGoals:awayGoals,conceded:isHome?awayGoals:homeGoals,venue:isHome?'home':'away'};
}
function summarizeFirstHalfTeamForm(rows=[],teamId,relevantVenue='home'){
  const all=list(rows).map(row=>firstHalfResultForTeam(row,teamId)).filter(Boolean);
  const venue=all.filter(item=>item.venue===relevantVenue);
  const selected=venue.length>=MIN_FIRST_HALF_TEAM_SAMPLE?venue:all;
  const source=venue.length>=MIN_FIRST_HALF_TEAM_SAMPLE?'venue_split':'overall';
  if(selected.length<MIN_FIRST_HALF_TEAM_SAMPLE)return{available:false,reason:'NOT_ENOUGH_REAL_HALFTIME_SCORES',minimumSample:MIN_FIRST_HALF_TEAM_SAMPLE,matchesWithHalftimeScore:all.length,venueMatchesWithHalftimeScore:venue.length,relevantVenue};
  const goalsFor=selected.reduce((sum,item)=>sum+item.scored,0),goalsAgainst=selected.reduce((sum,item)=>sum+item.conceded,0),over05=selected.filter(item=>item.scored+item.conceded>0.5).length,over15=selected.filter(item=>item.scored+item.conceded>1.5).length,btts=selected.filter(item=>item.scored>0&&item.conceded>0).length;
  return{available:true,source:'real api-football score.halftime rows already fetched for team form; zero new API calls',sampleSource:source,relevantVenue,matches:selected.length,matchesWithHalftimeScore:all.length,venueMatchesWithHalftimeScore:venue.length,averageGoalsFor:goalsFor/selected.length,averageGoalsAgainst:goalsAgainst/selected.length,averageTotalGoals:(goalsFor+goalsAgainst)/selected.length,over05Pct:over05/selected.length*100,over15Pct:over15/selected.length*100,bttsPct:btts/selected.length*100};
}
module.exports={MIN_FIRST_HALF_TEAM_SAMPLE,finite,completed,firstHalfResultForTeam,summarizeFirstHalfTeamForm};
