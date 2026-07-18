import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePrivateReviewQuality, reservePrivateReviewNotification } from '../../src/operations/private-review-delivery-policy.js';

function memoryKv(){
  const values=new Map();
  return {
    async get(key){ return values.get(key)??null; },
    async put(key,value){ values.set(key,value); },
    async delete(key){ values.delete(key); }
  };
}

test('blocks the generic Osters IF vs IK Brage 1X2 review pattern',async()=>{
  const record={recordId:'shadow-osters-brage',fixtureId:'osters-brage',market:'match_winner',selection:'draw',odds:3.5};
  const publication={
    fixtureId:'osters-brage',homeTeam:'Östers IF',awayTeam:'IK Brage',market:'match_winner',selection:'draw',odds:3.5,
    sportsThesis:'Östers IF vs IK Brage: la selección draw en resultado final se evalúa con 5 partidos recientes reales del local, 5 del visitante, 0 enfrentamientos directos y el consenso observable de mercado, con la cuota Bet365 verificada para esta selección exacta.',
    evidence:{historical:{recentSample:{homeMatches:5,awayMatches:5}},market:{impliedProbability:0.286}},
    committeeApproved:true,bet365Verified:true
  };
  const quality=evaluatePrivateReviewQuality(record,publication);
  assert.equal(quality.ok,false);
  assert.ok(quality.blockers.includes('TEMPLATE_SPORTS_THESIS_REJECTED'));
  assert.ok(quality.blockers.includes('CONCRETE_SPORTING_EVIDENCE_REQUIRED'));
  assert.ok(quality.blockers.includes('MODEL_PROBABILITY_REQUIRED'));
  assert.ok(quality.blockers.includes('POSITIVE_EDGE_REQUIRED'));
  assert.ok(quality.blockers.includes('COMPARED_ALTERNATIVES_REQUIRED'));
  assert.ok(quality.blockers.includes('ONE_X_TWO_FULL_COMPARISON_REQUIRED'));
  const reserved=await reservePrivateReviewNotification({LIVE_KV:memoryKv()},record,publication);
  assert.equal(reserved.ok,false);
  assert.equal(reserved.error,'PRIVATE_REVIEW_QUALITY_GATE_FAILED');
});

test('allows a materially evidenced candidate with real comparison and positive edge',()=>{
  const quality=evaluatePrivateReviewQuality({market:'totals'},{
    market:'totals',
    sportsThesis:'El ritmo reciente de ambos equipos, la producción ofensiva y el volumen de llegadas sostienen este mercado. El local promedia 1.8 goles y 5.4 tiros a puerta en casa; el visitante concede 1.6 goles fuera. La selección conserva margen frente a la línea ofrecida.',
    evidence:{sporting:{shots:24,shotsOnTarget:11,recentForm:'estable'},market:{modelProbability:0.62,edge:0.07}},
    discardedMarkets:[{market:'match_winner',reason:'Menor ventaja estimada'}]
  });
  assert.equal(quality.ok,true);
});
