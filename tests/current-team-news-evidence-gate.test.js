import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShadowPickRecord } from '../src/operations/shadow-pick-ledger.js';

function input(overrides={}){
  return {
    observedAt:'2026-07-18T01:00:00.000Z',
    proposal:{
      status:'PENDING_HUMAN_REVIEW',
      candidate:{fixtureId:'fixture-news-1',homeTeam:'Local',awayTeam:'Visitante',market:'match_winner',selection:'home',odds:2.2,bet365Verified:true},
      sportsThesis:'Tesis basada en información deportiva actual.',
      risks:['Una lesión tardía o un cambio de alineación podría alterar el escenario.'],
      committee:{approved:true},
      safety:{humanReviewRequired:true},
      ...overrides
    }
  };
}

test('blocks generic lineup and injury caveats without verified current news evidence',()=>{
  const result=buildShadowPickRecord(input());
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('CURRENT_TEAM_NEWS_EVIDENCE_REQUIRED'));
});

test('blocks incomplete current news dossiers',()=>{
  const result=buildShadowPickRecord(input({currentTeamNewsEvidence:{verified:true,verifiedAt:'2026-07-18T00:55:00.000Z',sources:['official-club'],lineups:{status:'VERIFIED'}}}));
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('CURRENT_TEAM_NEWS_ABSENCES_UNRESOLVED'));
});

test('accepts critical risks only after every current news area is verified or not applicable',()=>{
  const currentTeamNewsEvidence={
    verified:true,
    verifiedAt:'2026-07-18T00:55:00.000Z',
    sources:['official-club','league-match-centre'],
    lineups:{status:'VERIFIED',summary:'Alineaciones probables revisadas.'},
    absences:{status:'VERIFIED',summary:'Bajas confirmadas incorporadas.'},
    suspensions:{status:'VERIFIED',summary:'Sanciones revisadas.'},
    rotations:{status:'VERIFIED',summary:'Rotaciones previstas incorporadas.'},
    coachContext:{status:'VERIFIED',summary:'Declaraciones y contexto táctico revisados.'},
    unresolvedCriticalRisks:[]
  };
  const result=buildShadowPickRecord(input({currentTeamNewsEvidence}));
  assert.equal(result.ok,true);
  assert.equal(result.record.schemaVersion,5);
  assert.deepEqual(result.record.publication.evidence.currentTeamNews,currentTeamNewsEvidence);
});

test('does not require a news dossier for non-specific quantified risks',()=>{
  const result=buildShadowPickRecord(input({risks:['Varianza propia de una cuota alta.']}));
  assert.equal(result.ok,true);
});
