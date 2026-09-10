const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick}=require('../../src/orchestration/pick-review-handoff.js');

async function shadowLedger(){return import('../../src/operations/shadow-pick-ledger.js');}

function verifiedNews(){
  return{
    verified:true,
    verifiedAt:'2026-07-26T20:20:00.000Z',
    sources:['official-club','league-match-centre'],
    lineups:{status:'VERIFIED',summary:'Lineups checked.'},
    absences:{status:'VERIFIED',summary:'Absences checked.'},
    suspensions:{status:'VERIFIED',summary:'Suspensions checked.'},
    rotations:{status:'VERIFIED',summary:'Rotations checked.'},
    coachContext:{status:'VERIFIED',summary:'Coach context checked.'},
    unresolvedCriticalRisks:[]
  };
}

function canonicalPick(currentTeamNews){
  return{
    id:'pick-news-1',
    eventId:'fixture-news-1',
    generatedAt:'2026-07-26T20:21:00.000Z',
    fixture:{home:'Local',away:'Visitante',kickoff:'2026-07-27T00:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'total_corners',selection:'over',line:9.5},
    odds:{referenceBookmaker:'Bet365',referenceBookmakerVerified:true,referenceBookmakerOdd:2.2,referenceBookmakerOddTimestamp:'2026-07-26T20:21:00.000Z'},
    intelligence:{modelProbability:0.52,edge:0.065,expectedValue:0.144,fairOdds:1.92,minimumAcceptableOdd:2.05,confidence:78,dataQuality:86},
    dossier:{
      evidence:{historical:{verified:true},sporting:{verified:true},market:{verified:true},currentTeamNews},
      committee:{approved:true,vetoes:[],thesis:'La superioridad deportiva, el contexto competitivo y la información actual verificada sostienen una tesis suficientemente detallada para revisión humana.',risks:['Una lesión tardía o un cambio de alineación podría alterar el escenario.'],strengths:['Consenso de mercado y evidencia completa.']}
    },
    source:{opportunity:{selection:'over',line:9.5,risks:['Una lesión tardía o un cambio de alineación podría alterar el escenario.']}}
  };
}

test('preserves canonical currentTeamNews and passes the unchanged Shadow Ledger gate',async()=>{
  const news=verifiedNews();
  const built=proposalFromCanonicalPick(canonicalPick(news));
  assert.equal(built.ok,true,JSON.stringify(built.blockers));
  assert.deepEqual(built.proposal.currentTeamNewsEvidence,news);
  assert.deepEqual(built.proposal.candidate.currentTeamNewsEvidence,news);
  assert.deepEqual(built.proposal.evidence.currentTeamNews,news);
  const {buildShadowPickRecord}=await shadowLedger();
  const shadow=buildShadowPickRecord({proposal:built.proposal,evidenceHash:built.evidenceHash,now:'2026-07-26T20:22:00.000Z'});
  assert.equal(shadow.ok,true,JSON.stringify(shadow.blockers));
  assert.deepEqual(shadow.record.publication.evidence.currentTeamNews,news);
});

test('does not fabricate missing news and the strict Shadow Ledger gate still blocks it',async()=>{
  const built=proposalFromCanonicalPick(canonicalPick(undefined));
  assert.equal(built.ok,true,JSON.stringify(built.blockers));
  assert.deepEqual(built.proposal.currentTeamNewsEvidence,{});
  const {buildShadowPickRecord}=await shadowLedger();
  const shadow=buildShadowPickRecord({proposal:built.proposal,evidenceHash:built.evidenceHash,now:'2026-07-26T20:22:00.000Z'});
  assert.equal(shadow.ok,false);
  assert.ok(shadow.blockers.includes('CURRENT_TEAM_NEWS_NOT_VERIFIED'));
  assert.ok(shadow.blockers.includes('CURRENT_TEAM_NEWS_TIMESTAMP_REQUIRED'));
  assert.ok(shadow.blockers.includes('CURRENT_TEAM_NEWS_SOURCES_REQUIRED'));
  assert.ok(shadow.blockers.includes('CURRENT_TEAM_NEWS_LINEUPS_UNRESOLVED'));
});
