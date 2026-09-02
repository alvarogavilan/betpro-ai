import { memoryStore } from '../services/memory-service.js';
import { readFixtureDetail } from './private-football-warehouse.js';
import { getRefereeFixtureIds } from './private-football-directory.js';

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
  const details=await Promise.all(fixtureIds.map(fixtureId=>readFixtureDetail(env,fixtureId)));
  const withEvents=details.filter(detail=>Array.isArray(detail?.events)&&detail.events.length>0);
  if(withEvents.length<MIN_MATCHES_FOR_CONTEXT){
    return{model:MODEL,available:false,refereeName:name,reason:'NOT_ENOUGH_DATA',matchesIndexed:fixtureIds.length,matchesWithRealEvents:withEvents.length,minimumRequired:MIN_MATCHES_FOR_CONTEXT};
  }
  let yellowCards=0,redCards=0,penaltiesAwarded=0;
  for(const detail of withEvents){
    const tally=refereeCardTally(detail.events);
    yellowCards+=tally.yellowCards;redCards+=tally.redCards;penaltiesAwarded+=tally.penaltiesAwarded;
  }
  const matches=withEvents.length;
  return{
    model:MODEL,available:true,refereeName:name,
    matchesIndexed:fixtureIds.length,
    matchesWithRealEvents:matches,
    totals:{yellowCards,redCards,penaltiesAwarded},
    perMatch:{yellowCards:round2(yellowCards/matches),redCards:round2(redCards/matches),penaltiesAwarded:round2(penaltiesAwarded/matches)},
    source:'real ingested api-football fixture events',
    warning:matches<fixtureIds.length?`Only ${matches} of ${fixtureIds.length} indexed real matches for this referee have ingested event data so far; the remainder have not been detailed by the warehouse backfill yet.`:null
  };
}

export{MODEL,MIN_MATCHES_FOR_CONTEXT,MAX_FIXTURES_SCANNED};
export default{getPrivateRefereeContext,refereeCardTally};
