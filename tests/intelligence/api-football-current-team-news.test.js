import test from 'node:test';
import assert from 'node:assert/strict';
import { enrichPickWithApiFootballCurrentTeamNews } from '../../src/intelligence/api-football-current-team-news.js';
import { buildShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';
import { proposalFromCanonicalPick } from '../../src/orchestration/pick-review-handoff.js';

const NOW='2026-07-27T12:00:00.000Z';
const FIXTURE_ID='990001';
const env={BETPRO_API_FOOTBALL_KEY:'test-key'};

function lineup(teamId,name,coachName){
  return{
    team:{id:teamId,name},formation:'4-3-3',coach:{id:teamId+100,name:coachName},
    startXI:Array.from({length:11},(_,index)=>({player:{id:teamId*100+index,name:`${name} Starter ${index+1}`,number:index+1,pos:'M'}})),
    substitutes:Array.from({length:7},(_,index)=>({player:{id:teamId*1000+index,name:`${name} Sub ${index+1}`,number:index+12,pos:'M'}}))
  };
}
function bestPick(){
  return{
    id:'pick-1',eventId:FIXTURE_ID,generatedAt:NOW,competition:'La Liga',
    fixture:{home:'Real Sociedad',away:'Villarreal',kickoff:'2026-07-27T20:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'match_winner',selection:'home'},
    odds:{price:2.45,referenceBookmaker:'Bet365',referenceBookmakerOdd:2.45,referenceBookmakerVerified:true,referenceBookmakerOddTimestamp:NOW},
    intelligence:{modelProbability:0.48,edge:0.0718,expectedValue:0.176,fairOdds:2.08,confidence:78,risk:22,dataQuality:88},
    dossier:{eventId:FIXTURE_ID,competition:'La Liga',committee:{approved:true,vetoes:[],thesis:'La ventaja local, la forma reciente y el consenso de mercado sostienen una probabilidad superior a la implícita, con suficiente profundidad y estabilidad para revisión humana.',risks:['La forma reciente y el historial directo pueden no reflejar cambios de alineación, lesiones tardías o decisiones tácticas próximas al inicio.']},evidence:{historical:{verified:true},sporting:{verified:true},market:{verified:true}}},
    source:{opportunity:{eventId:FIXTURE_ID,selection:'home',market:'match_winner',historicalContext:{verified:true},sportingAnalysis:{verified:true},marketAnalysis:{verified:true}}}
  };
}
function response(payload){return{ok:true,status:200,json:async()=>payload};}

async function successfulFetch(url){
  const parsed=new URL(String(url));
  if(parsed.pathname==='/fixtures/lineups')return response({errors:[],response:[lineup(1,'Real Sociedad','Imanol'),lineup(2,'Villarreal','Marcelino')]});
  if(parsed.pathname==='/injuries')return response({errors:[],response:[{player:{id:8,name:'Player A',type:'Knee Injury',reason:'Out'},team:{id:1,name:'Real Sociedad'},fixture:{id:Number(FIXTURE_ID)}}]});
  throw new Error(`unexpected ${url}`);
}

test('attaches source-grounded current team news and clears unchanged Shadow Ledger news gate',async()=>{
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,bestPick(),{fetchImpl:successfulFetch,now:NOW});
  assert.equal(enriched.ok,true);
  assert.equal(enriched.evidence.verified,true);
  assert.equal(enriched.evidence.lineups.status,'VERIFIED');
  assert.equal(enriched.evidence.absences.count,1);
  assert.equal(enriched.evidence.suspensions.count,0);
  assert.equal(enriched.evidence.rotations.status,'VERIFIED');
  assert.equal(enriched.evidence.coachContext.status,'VERIFIED');
  assert.deepEqual(enriched.evidence.unresolvedCriticalRisks,[]);
  const built=proposalFromCanonicalPick(enriched.pick,{now:NOW});
  assert.equal(built.ok,true,JSON.stringify(built.blockers));
  const shadow=buildShadowPickRecord({proposal:built.proposal,evidenceHash:built.evidenceHash,now:NOW});
  assert.equal(shadow.ok,true,JSON.stringify(shadow.blockers));
  assert.equal(shadow.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
});

test('fails closed when both complete official lineups are not available',async()=>{
  const fetchImpl=async url=>{
    const parsed=new URL(String(url));
    if(parsed.pathname==='/fixtures/lineups')return response({errors:[],response:[lineup(1,'Real Sociedad','Imanol')]});
    if(parsed.pathname==='/injuries')return response({errors:[],response:[]});
    throw new Error(`unexpected ${url}`);
  };
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,bestPick(),{fetchImpl,now:NOW});
  assert.equal(enriched.ok,false);
  assert.deepEqual(enriched.blockers,['CURRENT_TEAM_NEWS_LINEUPS_UNAVAILABLE']);
  const built=proposalFromCanonicalPick(enriched.pick,{now:NOW});
  assert.equal(built.ok,true);
  const shadow=buildShadowPickRecord({proposal:built.proposal,evidenceHash:built.evidenceHash,now:NOW});
  assert.equal(shadow.ok,false);
  assert.ok(shadow.blockers.includes('CURRENT_TEAM_NEWS_NOT_VERIFIED')||shadow.blockers.includes('CURRENT_TEAM_NEWS_EVIDENCE_REQUIRED'));
});

test('fails closed when API-Football reports an upstream error',async()=>{
  const fetchImpl=async()=>response({errors:{rateLimit:'Too many requests'},response:[]});
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,bestPick(),{fetchImpl,now:NOW});
  assert.equal(enriched.ok,false);
  assert.deepEqual(enriched.blockers,['CURRENT_TEAM_NEWS_SOURCE_FAILED']);
  assert.match(enriched.error,/rateLimit|Too many requests/i);
});

// Production evidence: eventsReceived:4, opportunitiesAccepted:2, picksReadyForReview:1,
// bestPickPresent:true, but verifiedPrivateReceiptEver:false. BETPRO_FEED_PROVIDER is
// "the-odds-api" in production, so pick.eventId is a The Odds API event id (an opaque hash),
// never a real API-Football fixture id. The API-Football evidence-join step (feed-pipeline.js
// -> intelligence-evidence-join.js) already resolves and attaches the REAL matched fixture id
// on the raw event as historicalContext.fixtureId / sportingAnalysis.fixtureId /
// intelligenceEvidence.fixtureId, which match-dossier.js's buildMatchDossier() then carries
// through to dossier.evidence.historical.fixtureId and dossier.evidenceJoin.fixtureId.
function realisticTheOddsApiPick(){
  const REAL_FIXTURE_ID='990001',ODDS_PROVIDER_EVENT_ID='7f3a9c21b6e84d0aa5f1c8b2e9d47013';
  return{
    id:'pick-1',eventId:ODDS_PROVIDER_EVENT_ID,generatedAt:NOW,competition:'La Liga',
    fixture:{home:'Real Sociedad',away:'Villarreal',kickoff:'2026-07-27T20:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'match_winner',selection:'home'},
    odds:{price:2.45,referenceBookmaker:'Bet365',referenceBookmakerOdd:2.45,referenceBookmakerVerified:true,referenceBookmakerOddTimestamp:NOW},
    intelligence:{modelProbability:0.48,edge:0.0718,expectedValue:0.176,fairOdds:2.08,confidence:78,risk:22,dataQuality:88},
    dossier:{
      eventId:ODDS_PROVIDER_EVENT_ID,competition:'La Liga',
      committee:{approved:true,vetoes:[],thesis:'La ventaja local, la forma reciente y el consenso de mercado sostienen una probabilidad superior a la implícita, con suficiente profundidad y estabilidad para revisión humana.',risks:['La forma reciente y el historial directo pueden no reflejar cambios de alineación, lesiones tardías o decisiones tácticas próximas al inicio.']},
      evidence:{historical:{verified:true,fixtureId:REAL_FIXTURE_ID,source:'api-football'},sporting:{verified:true,fixtureId:REAL_FIXTURE_ID},market:{verified:true}},
      evidenceJoin:{model:'intelligence-evidence-join-v4',source:'api-football',fixtureId:REAL_FIXTURE_ID,joined:true}
    },
    source:{opportunity:{eventId:ODDS_PROVIDER_EVENT_ID,selection:'home',market:'match_winner',historicalContext:{verified:true,fixtureId:REAL_FIXTURE_ID},sportingAnalysis:{verified:true,fixtureId:REAL_FIXTURE_ID},intelligenceEvidence:{fixtureId:REAL_FIXTURE_ID}}}
  };
}

test('resolves the real API-Football fixture id instead of the odds-provider event id',async()=>{
  const REAL_FIXTURE_ID='990001';
  const fetchImpl=async url=>{
    const parsed=new URL(String(url));
    const queriedFixture=parsed.searchParams.get('fixture');
    if(queriedFixture!==REAL_FIXTURE_ID)return response({errors:[],response:[]});
    if(parsed.pathname==='/fixtures/lineups')return response({errors:[],response:[lineup(1,'Real Sociedad','Imanol'),lineup(2,'Villarreal','Marcelino')]});
    if(parsed.pathname==='/injuries')return response({errors:[],response:[]});
    throw new Error(`unexpected ${url}`);
  };
  const enriched=await enrichPickWithApiFootballCurrentTeamNews(env,realisticTheOddsApiPick(),{fetchImpl,now:NOW});
  assert.equal(enriched.ok,true,JSON.stringify(enriched.blockers));
  assert.equal(enriched.evidence.sources[0].fixtureId,REAL_FIXTURE_ID);
});
