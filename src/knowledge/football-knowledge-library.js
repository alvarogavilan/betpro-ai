const REQUIRED_MATCH_STATS = Object.freeze([
  'goalsHome','goalsAway','cornersHome','cornersAway','yellowCardsHome','yellowCardsAway'
]);

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function finite(value){ return Number.isFinite(Number(value)); }
function number(value){ return finite(value) ? Number(value) : 0; }
function iso(value){ const parsed=Date.parse(value||''); return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null; }
function normaliseId(value){ return text(value).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''); }
function safeArray(value){ return Array.isArray(value) ? value : []; }

function validateSource(source={}){
  const blockers=[];
  if(!text(source.provider)) blockers.push('SOURCE_PROVIDER_REQUIRED');
  if(!text(source.reference)) blockers.push('SOURCE_REFERENCE_REQUIRED');
  if(!iso(source.observedAt)) blockers.push('SOURCE_TIMESTAMP_REQUIRED');
  if(source.licensed!==true) blockers.push('SOURCE_LICENCE_NOT_CONFIRMED');
  return { valid:blockers.length===0, blockers, source:{ provider:text(source.provider)||null, reference:text(source.reference)||null, observedAt:iso(source.observedAt), licensed:source.licensed===true } };
}

function validateMatch(match={}){
  const blockers=[];
  if(!text(match.fixtureId)) blockers.push('FIXTURE_ID_REQUIRED');
  if(!text(match.homeTeamId)||!text(match.awayTeamId)) blockers.push('TEAM_IDS_REQUIRED');
  if(!iso(match.kickoffAt)) blockers.push('KICKOFF_REQUIRED');
  const missingStats=REQUIRED_MATCH_STATS.filter(field=>!finite(match.stats?.[field]));
  if(missingStats.length) blockers.push('MATCH_STATS_INCOMPLETE');
  const source=validateSource(match.source);
  blockers.push(...source.blockers);
  return { valid:blockers.length===0, blockers, missingStats, source:source.source };
}

function aggregateMatches(matches=[], teamAId, teamBId){
  const a=normaliseId(teamAId); const b=normaliseId(teamBId);
  const relevant=safeArray(matches).filter(match=>{
    const home=normaliseId(match.homeTeamId); const away=normaliseId(match.awayTeamId);
    return (home===a&&away===b)||(home===b&&away===a);
  });
  const summary={ meetings:0,teamAWins:0,teamBWins:0,draws:0,goalsA:0,goalsB:0,cornersA:0,cornersB:0,yellowCardsA:0,yellowCardsB:0,redCardsA:0,redCardsB:0,shotsA:0,shotsB:0,shotsOnTargetA:0,shotsOnTargetB:0 };
  const accepted=[]; const rejected=[];
  for(const match of relevant){
    const validation=validateMatch(match);
    if(!validation.valid){ rejected.push({ fixtureId:text(match.fixtureId)||null,blockers:validation.blockers,missingStats:validation.missingStats }); continue; }
    const homeIsA=normaliseId(match.homeTeamId)===a;
    const goalsA=number(homeIsA?match.stats.goalsHome:match.stats.goalsAway);
    const goalsB=number(homeIsA?match.stats.goalsAway:match.stats.goalsHome);
    summary.meetings+=1;
    if(goalsA>goalsB) summary.teamAWins+=1; else if(goalsB>goalsA) summary.teamBWins+=1; else summary.draws+=1;
    for(const [key,homeField,awayField] of [
      ['goals','goalsHome','goalsAway'],['corners','cornersHome','cornersAway'],['yellowCards','yellowCardsHome','yellowCardsAway'],['redCards','redCardsHome','redCardsAway'],['shots','shotsHome','shotsAway'],['shotsOnTarget','shotsOnTargetHome','shotsOnTargetAway']
    ]){
      summary[`${key}A`]+=number(homeIsA?match.stats[homeField]:match.stats[awayField]);
      summary[`${key}B`]+=number(homeIsA?match.stats[awayField]:match.stats[homeField]);
    }
    accepted.push({ fixtureId:text(match.fixtureId),kickoffAt:iso(match.kickoffAt),source:validation.source });
  }
  const averages={};
  for(const key of ['goalsA','goalsB','cornersA','cornersB','yellowCardsA','yellowCardsB','redCardsA','redCardsB','shotsA','shotsB','shotsOnTargetA','shotsOnTargetB']) averages[key]=summary.meetings?summary[key]/summary.meetings:0;
  const blockers=[];
  if(summary.meetings===0) blockers.push('NO_VERIFIED_HEAD_TO_HEAD_EVIDENCE');
  if(rejected.length) blockers.push('REJECTED_UNVERIFIED_MATCH_RECORDS');
  return { ready:blockers.length===0,teamAId:a,teamBId:b,summary,averages,accepted,rejected,blockers,humanReviewRequired:true };
}

function buildTeamProfile(input={}){
  const teamId=normaliseId(input.teamId||input.name);
  const matches=safeArray(input.matches);
  const players=safeArray(input.players).map(player=>({
    playerId:normaliseId(player.playerId||player.name),name:text(player.name)||null,position:text(player.position)||null,appearances:number(player.appearances),starts:number(player.starts),minutes:number(player.minutes),goals:number(player.goals),assists:number(player.assists),shots:number(player.shots),shotsOnTarget:number(player.shotsOnTarget),yellowCards:number(player.yellowCards),redCards:number(player.redCards),injuryStatus:text(player.injuryStatus)||null,source:validateSource(player.source)
  }));
  const rejectedPlayers=players.filter(player=>!player.source.valid);
  const validPlayers=players.filter(player=>player.source.valid).map(player=>({...player,source:player.source.source}));
  const teamMatches=[]; const rejectedMatches=[];
  for(const match of matches){
    if(![normaliseId(match.homeTeamId),normaliseId(match.awayTeamId)].includes(teamId)) continue;
    const validation=validateMatch(match);
    if(validation.valid) teamMatches.push(match); else rejectedMatches.push({fixtureId:text(match.fixtureId)||null,blockers:validation.blockers});
  }
  const totals={ matches:teamMatches.length,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,cornersFor:0,cornersAgainst:0,yellowCards:0,redCards:0,shots:0,shotsOnTarget:0 };
  for(const match of teamMatches){
    const home=normaliseId(match.homeTeamId)===teamId;
    const gf=number(home?match.stats.goalsHome:match.stats.goalsAway); const ga=number(home?match.stats.goalsAway:match.stats.goalsHome);
    if(gf>ga) totals.wins+=1; else if(gf===ga) totals.draws+=1; else totals.losses+=1;
    totals.goalsFor+=gf; totals.goalsAgainst+=ga;
    totals.cornersFor+=number(home?match.stats.cornersHome:match.stats.cornersAway); totals.cornersAgainst+=number(home?match.stats.cornersAway:match.stats.cornersHome);
    totals.yellowCards+=number(home?match.stats.yellowCardsHome:match.stats.yellowCardsAway); totals.redCards+=number(home?match.stats.redCardsHome:match.stats.redCardsAway);
    totals.shots+=number(home?match.stats.shotsHome:match.stats.shotsAway); totals.shotsOnTarget+=number(home?match.stats.shotsOnTargetHome:match.stats.shotsOnTargetAway);
  }
  const blockers=[];
  if(!teamId) blockers.push('TEAM_ID_REQUIRED');
  if(!teamMatches.length) blockers.push('NO_VERIFIED_TEAM_MATCHES');
  if(rejectedMatches.length) blockers.push('REJECTED_UNVERIFIED_MATCH_RECORDS');
  if(rejectedPlayers.length) blockers.push('REJECTED_UNVERIFIED_PLAYER_RECORDS');
  return { ready:blockers.length===0,team:{teamId,name:text(input.name)||null,country:text(input.country)||null,competitionIds:safeArray(input.competitionIds).map(normaliseId)},totals,averages:{ goalsFor:totals.matches?totals.goalsFor/totals.matches:0,goalsAgainst:totals.matches?totals.goalsAgainst/totals.matches:0,cornersFor:totals.matches?totals.cornersFor/totals.matches:0,cornersAgainst:totals.matches?totals.cornersAgainst/totals.matches:0,yellowCards:totals.matches?totals.yellowCards/totals.matches:0,shots:totals.matches?totals.shots/totals.matches:0,shotsOnTarget:totals.matches?totals.shotsOnTarget/totals.matches:0 },players:validPlayers,rejected:{matches:rejectedMatches,players:rejectedPlayers.map(player=>({playerId:player.playerId,blockers:player.source.blockers}))},blockers,humanReviewRequired:true };
}

module.exports={ REQUIRED_MATCH_STATS,validateSource,validateMatch,aggregateMatches,buildTeamProfile };
