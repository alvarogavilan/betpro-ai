import { memoryStore } from '../services/memory-service.js';
import { readInternalTeamContext } from './private-football-warehouse.js';

const MODEL='private-player-streak-context-v1';
// Read-only mirror of private-football-warehouse.js's own key() format (PREFIX +
// encodeURIComponent-joined parts) -- duplicated here rather than importing an internal helper,
// same "small, independently-testable read path" choice already made elsewhere in this codebase
// (see private-referee-context.js / intelligence-evidence-join.js's stadium+referee lookups).
const WAREHOUSE_PREFIX='private-football-warehouse:v1:';
const DEFAULT_WINDOW=5;
// How many of a player's team's most-recent real fixtures get checked for that player's own
// ingested per-match stats. Not every team fixture will have real fixture-detail.players data
// yet (only fixtures the detail lane has actually processed), and not every fixture the team
// played will have featured this exact player (rotation, injury, bench) -- this bounds the real
// search depth so a long-tenured player's streak lookup stays cheap, real KV reads only.
const MAX_TEAM_FIXTURES_SCANNED=60;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function numeric(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function round2(value){return Math.round(Number(value||0)*100)/100;}
function canonicalPlayerId(value){const raw=text(value);if(!raw)return'';return raw.startsWith('api-football:player:')?raw:`api-football:player:${raw}`;}
function canonicalFixtureId(value){const raw=text(value);if(!raw)return'';return raw.startsWith('api-football:fixture:')?raw:`api-football:fixture:${raw}`;}
function playerKey(rawPlayerId){return `${WAREHOUSE_PREFIX}${encodeURIComponent('player')}:${encodeURIComponent(canonicalPlayerId(rawPlayerId))}`;}
function fixtureDetailKey(rawFixtureId){return `${WAREHOUSE_PREFIX}${encodeURIComponent('fixture-detail')}:${encodeURIComponent(canonicalFixtureId(rawFixtureId))}`;}
async function readJson(store,key,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}

// Real API-Football v3 /fixtures/players response shape (confirmed by this repo's own
// private-football-warehouse-backfill.test.js mock, matching the real per-fixture endpoint the
// detail-lane bug-fix PR wires up): each team block carries {team, players:[{player,statistics}]}
// where statistics[0] is the real per-match stat line for that player in that fixture.
export function findPlayerEntryInFixtureDetail(detail,rawPlayerId){
  const targetId=canonicalPlayerId(rawPlayerId);
  if(!targetId)return null;
  for(const teamBlock of list(detail?.players)){
    for(const entry of list(teamBlock?.players)){
      if(canonicalPlayerId(entry?.player?.id)===targetId)return entry;
    }
  }
  return null;
}
export function statFromPlayerEntry(entry={}){
  const stats=object(list(entry?.statistics)[0]),games=object(stats.games),shots=object(stats.shots),goals=object(stats.goals),cards=object(stats.cards),tackles=object(stats.tackles),fouls=object(stats.fouls);
  return{minutes:numeric(games.minutes),rating:numeric(games.rating),goals:numeric(goals.total),assists:numeric(goals.assists),shotsTotal:numeric(shots.total),shotsOn:numeric(shots.on),tacklesTotal:numeric(tackles.total),tacklesBlocks:numeric(tackles.blocks),tacklesInterceptions:numeric(tackles.interceptions),foulsCommitted:numeric(fouls.committed),foulsDrawn:numeric(fouls.drawn),yellowCards:numeric(cards.yellow),redCards:numeric(cards.red)};
}
function average(values=[]){const nums=values.filter(value=>Number.isFinite(value));return nums.length?round2(nums.reduce((sum,value)=>sum+value,0)/nums.length):null;}

// Real, per-player recent-form aggregation -- purely from fixture-player statistics already
// ingested by the (fixed) per-fixture detail lane (fixture-detail.players), joined against the
// player's own team-history (both already exist; zero new API calls, zero new storage/indexing).
// Safe degradation, never padded to a fake window size: `matchesFound` always reports the real
// count of matches with usable data, and `sampleWarning` names exactly how thin the sample is
// when it falls short of the requested window.
export async function getPlayerStreakContext(env,rawPlayerId,{matches=DEFAULT_WINDOW,maxFixturesScanned=MAX_TEAM_FIXTURES_SCANNED}={}){
  const canonicalId=canonicalPlayerId(rawPlayerId);
  if(!canonicalId)return{model:MODEL,available:false,reason:'PLAYER_ID_REQUIRED'};
  const store=memoryStore(env);
  if(!store)return{model:MODEL,available:false,playerId:canonicalId,reason:'PLAYER_STREAK_KV_MISSING'};
  const playerRecord=await readJson(store,playerKey(canonicalId),null);
  if(!playerRecord?.teamId)return{model:MODEL,available:false,playerId:canonicalId,reason:'PLAYER_NOT_YET_INDEXED'};
  const teamContext=await readInternalTeamContext(env,playerRecord.teamId,{season:playerRecord.season||'current'});
  const scanLimit=Math.max(1,Math.min(500,Number(maxFixturesScanned)||MAX_TEAM_FIXTURES_SCANNED));
  const fixtures=list(teamContext?.history?.items).slice().sort((a,b)=>(Date.parse(b?.date||'')||0)-(Date.parse(a?.date||'')||0)).slice(0,scanLimit);
  if(!fixtures.length)return{model:MODEL,available:false,playerId:canonicalId,playerName:playerRecord.name||null,reason:'NOT_ENOUGH_DATA',fixturesScanned:0,matchesFound:0};
  const requestedWindow=Math.max(1,Number(matches)||DEFAULT_WINDOW);
  const found=[];
  for(const fixture of fixtures){
    if(found.length>=requestedWindow)break;
    const detail=await readJson(store,fixtureDetailKey(fixture.canonicalId),null);
    const entry=findPlayerEntryInFixtureDetail(detail,canonicalId);
    if(!entry)continue;
    found.push({fixtureId:fixture.canonicalId,date:fixture.date||null,opponent:fixture.homeTeamId===playerRecord.teamId?fixture.awayTeam:fixture.homeTeam,...statFromPlayerEntry(entry)});
  }
  if(!found.length)return{model:MODEL,available:false,playerId:canonicalId,playerName:playerRecord.name||null,reason:'NOT_ENOUGH_DATA',fixturesScanned:fixtures.length,matchesFound:0};
  return{
    model:MODEL,available:true,playerId:canonicalId,playerName:playerRecord.name||null,teamId:playerRecord.teamId,
    requestedWindow,matchesFound:found.length,fixturesScanned:fixtures.length,
    sampleWarning:found.length<requestedWindow?`Only ${found.length} of the requested ${requestedWindow} real recent matches with ingested player data were found (scanned ${fixtures.length} of this team's real recorded fixtures).`:null,
    averages:{minutes:average(found.map(match=>match.minutes)),goals:average(found.map(match=>match.goals)),assists:average(found.map(match=>match.assists)),shotsTotal:average(found.map(match=>match.shotsTotal)),shotsOn:average(found.map(match=>match.shotsOn)),tacklesTotal:average(found.map(match=>match.tacklesTotal)),foulsCommitted:average(found.map(match=>match.foulsCommitted)),foulsDrawn:average(found.map(match=>match.foulsDrawn)),rating:average(found.map(match=>match.rating))},
    totals:{goals:found.reduce((sum,match)=>sum+(match.goals||0),0),assists:found.reduce((sum,match)=>sum+(match.assists||0),0),yellowCards:found.reduce((sum,match)=>sum+(match.yellowCards||0),0),redCards:found.reduce((sum,match)=>sum+(match.redCards||0),0),tacklesTotal:found.reduce((sum,match)=>sum+(match.tacklesTotal||0),0),foulsCommitted:found.reduce((sum,match)=>sum+(match.foulsCommitted||0),0),foulsDrawn:found.reduce((sum,match)=>sum+(match.foulsDrawn||0),0)},
    matches:found,
    source:'real ingested api-football fixture player statistics'
  };
}

export{MODEL,DEFAULT_WINDOW,MAX_TEAM_FIXTURES_SCANNED,canonicalPlayerId,playerKey,fixtureDetailKey};
export default{getPlayerStreakContext,findPlayerEntryInFixtureDetail,statFromPlayerEntry};
