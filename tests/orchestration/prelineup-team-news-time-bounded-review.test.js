import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichPickWithApiFootballCurrentTeamNews, validExistingEvidence } from '../../src/intelligence/api-football-current-team-news.js';
import { buildShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

const NOW='2026-08-15T06:00:00.000Z';
const KICKOFF='2026-08-15T12:00:00.000Z';
const FIXTURE_ID='123456';
const env={BETPRO_API_FOOTBALL_KEY:'test-key'};

function pick(){
  return{
    eventId:'odds-event',
    fixture:{home:'Home FC',away:'Away FC',kickoff:KICKOFF,status:'PRE_MATCH'},
    dossier:{evidenceJoin:{fixtureId:FIXTURE_ID,kickoff:KICKOFF},evidence:{historical:{verified:true},sporting:{verified:true},market:{verified:true}}},
    source:{opportunity:{eventId:'odds-event',intelligenceEvidence:{fixtureId:FIXTURE_ID}}}
  };
}
function response(rows){return{ok:true,status:200,json:async()=>({errors:[],response:rows})};}
async function requestRows({url,fetchImpl}){const res=await fetchImpl(url);const payload=await res.json();return payload.response||[];}

async function noOfficialLineupsButVerifiedAbsences(url){
  const parsed=new URL(String(url));
  if(parsed.pathname==='/fixtures/lineups')return response([]);
  if(parsed.pathname==='/injuries')return response([]);
  throw new Error(`unexpected ${url}`);
}

test('outside lineup window, verified injuries/suspensions produce time-bounded evidence that clears Shadow Ledger',async()=>{
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,pick(),{now:NOW,fetchImpl:noOfficialLineupsButVerifiedAbsences,requestRows});
  assert.equal(enriched.ok,true,JSON.stringify(enriched.blockers));
  assert.equal(enriched.evidence.verified,true);
  assert.equal(enriched.evidence.verificationScope,'ABSENCES_AND_SUSPENSIONS_PRE_LINEUP_WINDOW');
  assert.equal(enriched.evidence.lineups.status,'NOT_APPLICABLE');
  assert.equal(enriched.evidence.rotations.status,'NOT_APPLICABLE');
  assert.equal(enriched.evidence.coachContext.status,'NOT_APPLICABLE');
  assert.equal(enriched.evidence.absences.status,'VERIFIED');
  assert.equal(enriched.evidence.suspensions.status,'VERIFIED');
  assert.equal(enriched.evidence.lineupRecheckAt,'2026-08-15T10:30:00.000Z');

  const proposal={
    status:'PENDING_HUMAN_REVIEW',
    risks:['Las alineaciones y lesiones tardías deben vigilarse antes del inicio.'],
    currentTeamNewsEvidence:enriched.evidence,
    safety:{humanReviewRequired:true},
    candidate:{fixtureId:FIXTURE_ID,market:'match_winner',selection:'home',observedAt:NOW,odds:2.1}
  };
  const shadow=buildShadowPickRecord({proposal,evidenceHash:'hash',now:NOW});
  assert.equal(shadow.ok,true,JSON.stringify(shadow.blockers));
  assert.equal(shadow.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
});

test('pre-lineup evidence expires exactly when the official lineup window opens',async()=>{
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,pick(),{now:NOW,fetchImpl:noOfficialLineupsButVerifiedAbsences,requestRows});
  assert.equal(validExistingEvidence(enriched.evidence,Date.parse('2026-08-15T10:29:59.000Z')),true);
  assert.equal(validExistingEvidence(enriched.evidence,Date.parse('2026-08-15T10:30:00.000Z')),false);
});

test('inside lineup window, missing official lineups remain a hard blocker',async()=>{
  const nearKickoff='2026-08-15T11:00:00.000Z';
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,pick(),{now:nearKickoff,fetchImpl:noOfficialLineupsButVerifiedAbsences,requestRows});
  assert.equal(enriched.ok,false);
  assert.equal(enriched.evidence.verified,false);
  assert.equal(enriched.evidence.lineups.status,'UNAVAILABLE');
  assert.ok(enriched.blockers.includes('CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE'));
});
