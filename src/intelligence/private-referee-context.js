import { memoryStore } from '../services/memory-service.js';
import { readFixtureDetail } from './private-football-warehouse.js';
import { getRefereeFixtureIds, getPrivateDirectoryEntity } from './private-football-directory.js';

const MODEL='private-referee-context-v1';
// Below this many real matches WITH actual ingested event data, a per-game average would be
// noise dressed up as a tendency -- report NOT_ENOUGH_DATA instead of a fabricated-feeling
// number computed from (say) one match.
const MIN_MATCHES_FOR_CONTEXT=3;
// Bounds how many of a referee's indexed real fixtures get scanned per lookup (most-recent
// first, since private-football-directory.js's appendRefereeFixture() prepends). A referee with
// a long real history is still summarized from a large, real, recent sample -- never from
// literally every match ever, which would make this lookup unbounded.
const MAX_FIXTURES_SCANNED=300;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function round2(value){return Math.round(Number(value||0)*100)/100;}
// Matches private-football-warehouse.js's own canonical team-id format exactly (api-football:team:<id>)
// so an event's raw event.team.id can be compared directly against a fixture's stored
// homeTeamId/awayTeamId without a false mismatch from format alone.
function canonicalTeamId(value){const raw=text(value);if(!raw)return'';return raw.startsWith('api-football:team:')?raw:`api-football:team:${raw}`;}

// Real, documented API-Football v3 event `type`/`detail` strings (see the DETAIL_FIELDS comment
// in private-football-warehouse-backfill.js for how this repo classifies its confidence in the
// /fixtures/events response shape overall -- there is no other in-repo call site to
// cross-reference the exact detail strings against yet, so this is taken from API-Football's own
// published documentation). A "Second Yellow card" is counted as BOTH the yellow card actually
// shown and the red-card dismissal it causes -- both are real and simultaneously true, never
// only one or the other. "penalty" matches both "Penalty" (scored) and "Missed Penalty" since
// both represent a real penalty awarded by this referee.
export function refereeCardTally(events=[]){
  let yellowCards=0,redCards=0,penaltiesAwarded=0;
  for(const event of list(events)){
    const type=text(event?.type).toLowerCase(),detail=text(event?.detail).toLowerCase();
    if(type==='card'){
      if(detail.includes('yellow'))yellowCards+=1;
      if(detail.includes('red')||detail.includes('second yellow'))redCards+=1;
    }
    if(detail.includes('penalty'))penaltiesAwarded+=1;
  }
  return{yellowCards,redCards,penaltiesAwarded};
}

// Additive, never-replacing sibling of refereeCardTally() above: the same real event data, split
// by which side actually received each card/penalty using the event's own real `team.id` (API-
// Football reports this on every card/penalty event) compared against this exact fixture's real
// homeTeamId/awayTeamId. An event whose team.id matches neither side (should not happen for a
// well-formed fixture, but never assumed) is counted in neither bucket and reported via
// unmatchedEvents rather than silently dropped or guessed into a side. refereeCardTally()'s own
// return shape and every existing caller of it are completely untouched by this function existing.
export function refereeCardTallyBySide(events=[],homeTeamId,awayTeamId){
  const homeId=canonicalTeamId(homeTeamId),awayId=canonicalTeamId(awayTeamId);
  const home={yellowCards:0,redCards:0,penaltiesAwarded:0},away={yellowCards:0,redCards:0,penaltiesAwarded:0};
  let unmatchedEvents=0;
  for(const event of list(events)){
    const type=text(event?.type).toLowerCase(),detail=text(event?.detail).toLowerCase();
    const isCard=type==='card',isPenalty=detail.includes('penalty');
    if(!isCard&&!isPenalty)continue;
    const eventTeamId=canonicalTeamId(event?.team?.id);
    const bucket=eventTeamId&&eventTeamId===homeId?home:eventTeamId&&eventTeamId===awayId?away:null;
    if(!bucket){unmatchedEvents+=1;continue;}
    if(isCard){if(detail.includes('yellow'))bucket.yellowCards+=1;if(detail.includes('red')||detail.includes('second yellow'))bucket.redCards+=1;}
    if(isPenalty)bucket.penaltiesAwarded+=1;
  }
  return{home,away,unmatchedEvents};
}

// Real, per-referee card tendencies aggregated ONLY from fixture events this warehouse has
// already ingested for real (never a new API-Football call from this function, never a
// fabricated/estimated average). Safe degradation: a referee not yet indexed, or one with fewer
// than MIN_MATCHES_FOR_CONTEXT real matches carrying ingested events, returns
// available:false with an honest reason instead of a number.
export async function getPrivateRefereeContext(env,refereeName,{maxFixtures=MAX_FIXTURES_SCANNED}={}){
  const name=text(refereeName);
  if(!name)return{model:MODEL,available:false,reason:'REFEREE_NAME_REQUIRED'};
  const store=memoryStore(env);
  if(!store)return{model:MODEL,available:false,refereeName:name,reason:'REFEREE_CONTEXT_KV_MISSING'};
  const fixtureIds=await getRefereeFixtureIds(env,name,maxFixtures);
  if(!fixtureIds.length)return{model:MODEL,available:false,refereeName:name,reason:'REFEREE_NOT_YET_INDEXED',matchesIndexed:0,matchesWithRealEvents:0};
  // fixtureEntities is a real, already-indexed lookup of each fixture's own homeTeamId/awayTeamId
  // (private-football-directory.js's indexFixtureRows() upserts this for every real ingested
  // fixture, the exact same indexing pass that builds the referee-fixtures list read above) --
  // never a new provider call, purely a second read of data this warehouse already stored.
  const[details,fixtureEntities]=await Promise.all([
    Promise.all(fixtureIds.map(fixtureId=>readFixtureDetail(env,fixtureId))),
    Promise.all(fixtureIds.map(fixtureId=>getPrivateDirectoryEntity(env,'fixture',fixtureId)))
  ]);
  const withEvents=[];
  for(let index=0;index<fixtureIds.length;index+=1){
    const detail=details[index];
    if(Array.isArray(detail?.events)&&detail.events.length>0)withEvents.push({detail,fixtureEntity:fixtureEntities[index]});
  }
  if(withEvents.length<MIN_MATCHES_FOR_CONTEXT){
    return{model:MODEL,available:false,refereeName:name,reason:'NOT_ENOUGH_DATA',matchesIndexed:fixtureIds.length,matchesWithRealEvents:withEvents.length,minimumRequired:MIN_MATCHES_FOR_CONTEXT};
  }
  let yellowCards=0,redCards=0,penaltiesAwarded=0;
  const homeTotals={yellowCards:0,redCards:0,penaltiesAwarded:0},awayTotals={yellowCards:0,redCards:0,penaltiesAwarded:0};
  let splitMatches=0;
  for(const{detail,fixtureEntity}of withEvents){
    const tally=refereeCardTally(detail.events);
    yellowCards+=tally.yellowCards;redCards+=tally.redCards;penaltiesAwarded+=tally.penaltiesAwarded;
    const homeTeamId=fixtureEntity?.homeTeamId,awayTeamId=fixtureEntity?.awayTeamId;
    if(homeTeamId&&awayTeamId){
      const side=refereeCardTallyBySide(detail.events,homeTeamId,awayTeamId);
      homeTotals.yellowCards+=side.home.yellowCards;homeTotals.redCards+=side.home.redCards;homeTotals.penaltiesAwarded+=side.home.penaltiesAwarded;
      awayTotals.yellowCards+=side.away.yellowCards;awayTotals.redCards+=side.away.redCards;awayTotals.penaltiesAwarded+=side.away.penaltiesAwarded;
      splitMatches+=1;
    }
  }
  const matches=withEvents.length;
  // Same MIN_MATCHES_FOR_CONTEXT discipline applies independently to the home/away split: a
  // referee can have plenty of matches WITH events but few (or none) whose fixture identity was
  // also indexed with resolvable homeTeamId/awayTeamId -- in that case the split stays honestly
  // unavailable even though the plain totals/perMatch above are already populated.
  const homeAwaySplitAvailable=splitMatches>=MIN_MATCHES_FOR_CONTEXT;
  return{
    model:MODEL,available:true,refereeName:name,
    matchesIndexed:fixtureIds.length,
    matchesWithRealEvents:matches,
    totals:{yellowCards,redCards,penaltiesAwarded},
    perMatch:{yellowCards:round2(yellowCards/matches),redCards:round2(redCards/matches),penaltiesAwarded:round2(penaltiesAwarded/matches)},
    homeAwaySplit:{
      available:homeAwaySplitAvailable,
      matchesWithResolvedHomeAway:splitMatches,
      minimumRequired:MIN_MATCHES_FOR_CONTEXT,
      reason:homeAwaySplitAvailable?null:'NOT_ENOUGH_DATA_WITH_RESOLVED_HOME_AWAY_IDENTITY',
      totals:homeAwaySplitAvailable?{home:homeTotals,away:awayTotals}:null,
      homeCardsPerMatch:homeAwaySplitAvailable?{yellowCards:round2(homeTotals.yellowCards/splitMatches),redCards:round2(homeTotals.redCards/splitMatches),penaltiesAwarded:round2(homeTotals.penaltiesAwarded/splitMatches)}:null,
      awayCardsPerMatch:homeAwaySplitAvailable?{yellowCards:round2(awayTotals.yellowCards/splitMatches),redCards:round2(awayTotals.redCards/splitMatches),penaltiesAwarded:round2(awayTotals.penaltiesAwarded/splitMatches)}:null
    },
    source:'real ingested api-football fixture events',
    warning:matches<fixtureIds.length?`Only ${matches} of ${fixtureIds.length} indexed real matches for this referee have ingested event data so far; the remainder have not been detailed by the warehouse backfill yet.`:null
  };
}

export{MODEL,MIN_MATCHES_FOR_CONTEXT,MAX_FIXTURES_SCANNED};
export default{getPrivateRefereeContext,refereeCardTally,refereeCardTallyBySide};
