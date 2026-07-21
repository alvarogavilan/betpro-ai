const API_BASE='https://v3.football.api-sports.io';
function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function array(value){return Array.isArray(value)?value:[];}
function played(team={}){return finite(team?.last_5?.played??team?.last5?.played??team?.form?.matches??team?.recentMatches??team?.matches)??0;}
function formEvidence(team={},comparisonValue=null){return{matches:played(team),form:text(team?.league?.form||team?.form?.sequence||team?.formString)||null,goalsFor:finite(team?.last_5?.goals?.for?.total??team?.last5?.goalsFor),goalsAgainst:finite(team?.last_5?.goals?.against?.total??team?.last5?.goalsAgainst),comparison:comparisonValue??null};}
function normalizePredictionEvidence(payload={},event={}){
  const rows=Array.isArray(payload?.response)?payload.response:Array.isArray(payload)?payload:[];
  const row=rows[0]||{};
  const home=object(row?.teams?.home),away=object(row?.teams?.away),homePlayed=played(home),awayPlayed=played(away),h2h=array(row?.h2h),comparison=object(row?.comparison),percent=object(row?.predictions?.percent),blockers=[];
  const recentCount=homePlayed+awayPlayed;
  if(recentCount<=0&&h2h.length<=0)blockers.push('LIVE_HISTORICAL_SAMPLE_REQUIRED');
  if(homePlayed<=0||awayPlayed<=0)blockers.push('LIVE_BOTH_TEAM_FORM_REQUIRED');
  const historical={sampleSize:recentCount+h2h.length,recentMatches:{length:recentCount,home:homePlayed,away:awayPlayed},headToHead:{matches:h2h.length},source:'api-football-predictions',fixtureId:event?.fixtureId??null};
  const sporting={homeForm:formEvidence(home,comparison?.form?.home),awayForm:formEvidence(away,comparison?.form?.away),comparison,prediction:{winner:text(row?.predictions?.winner?.name)||null,comment:text(row?.predictions?.winner?.comment)||null,advice:text(row?.predictions?.advice)||null,underOver:text(row?.predictions?.under_over)||null,percent:{home:text(percent.home)||null,draw:text(percent.draw)||null,away:text(percent.away)||null}},source:'api-football-predictions'};
  return{complete:blockers.length===0,blockers,historical,sporting,rawSummary:{responseRows:rows.length,homePlayed,awayPlayed,headToHeadMatches:h2h.length}};
}
async function fetchApiFootballLivePredictionEvidence(env={},event={},options={}){
  const fixtureId=event?.fixtureId||event?.fixture?.id,apiKey=text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY),fetchImpl=options.fetchImpl||globalThis.fetch,diagnostics={attempted:false,fixtureId:fixtureId??null,rateLimited:false,error:null};
  if(!fixtureId)return{ok:false,evidence:normalizePredictionEvidence({},event),diagnostics:{...diagnostics,error:'LIVE_FIXTURE_ID_REQUIRED'}};
  if(!apiKey)return{ok:false,evidence:normalizePredictionEvidence({},event),diagnostics:{...diagnostics,error:'API_FOOTBALL_KEY_REQUIRED'}};
  diagnostics.attempted=true;
  const response=await fetchImpl(`${API_BASE}/predictions?fixture=${encodeURIComponent(fixtureId)}`,{headers:{'x-apisports-key':apiKey}});
  let payload={};try{payload=await response.json();}catch{}
  const errors=payload?.errors&&Object.keys(payload.errors).length?JSON.stringify(payload.errors):null;
  if(!response?.ok||errors){diagnostics.rateLimited=Number(response?.status)===429||/too many requests|rate.?limit|requests per minute/i.test(errors||'');diagnostics.error=diagnostics.rateLimited?'API_FOOTBALL_RATE_LIMITED':`API_FOOTBALL_PREDICTIONS_HTTP_${Number(response?.status||0)||'UNKNOWN'}`;return{ok:false,evidence:normalizePredictionEvidence({},event),diagnostics};}
  const evidence=normalizePredictionEvidence(payload,event);
  return{ok:evidence.complete,evidence,diagnostics};
}
export{API_BASE,played,formEvidence,normalizePredictionEvidence,fetchApiFootballLivePredictionEvidence};
export default{fetchApiFootballLivePredictionEvidence};
