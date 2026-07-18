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

function lowQualityOneXTwo({recordId,fixtureId,homeTeam,awayTeam,selection,odds,thesis}){
  return {
    recordId,fixtureId,state:'SHADOW_PENDING_HUMAN_REVIEW',market:'match_winner',selection,odds,
    publication:{
      fixtureId,homeTeam,awayTeam,market:'match_winner',selection,odds,
      bet365Verified:true,committeeApproved:true,
      sportsThesis:thesis,
      evidence:{historical:{sampleSize:10},sporting:{recentForm:'available'},market:{impliedProbability:1/odds}},
      committee:{votes:[{department:'sporting',reason:'Selection-specific sporting thesis supported by non-empty form evidence.'}]}
    }
  };
}

const badDraw=lowQualityOneXTwo({
  recordId:'pick-bad-draw',fixtureId:'fixture-1',homeTeam:'Östers IF',awayTeam:'IK Brage',selection:'draw',odds:3.5,
  thesis:'Östers IF vs IK Brage: la selección draw se evalúa con 5 partidos del local, 5 del visitante y 0 enfrentamientos directos.'
});

const badHomeWin=lowQualityOneXTwo({
  recordId:'pick-bad-home',fixtureId:'fixture-ponte-preta',homeTeam:'Ponte Preta',awayTeam:'Goiás',selection:'home',odds:5.5,
  thesis:'Ponte Preta vs Goiás: la selección home se evalúa con 5 partidos del local, 5 del visitante y 0 enfrentamientos directos.'
});

for(const candidate of [badDraw,badHomeWin]){
  test(`emergency stop blocks real review notification ${candidate.recordId}`,async()=>{
    const result=await reservePrivateReviewNotification({LIVE_KV:memoryKv()},candidate,candidate.publication);
    assert.equal(result.ok,false);
    assert.equal(result.error,'REVIEW_NOTIFICATIONS_EMERGENCY_DISABLED');
    assert.ok(result.blockers.includes('EMERGENCY_REVIEW_NOTIFICATIONS_DISABLED'));
    assert.ok(result.blockers.includes('PREMATCH_1X2_REVIEW_DISABLED'));
  });
}

test('quality evaluator accepts a concrete non-1X2 candidate but emergency stop still blocks delivery',async()=>{
  const publication={
    fixtureId:'fixture-2',homeTeam:'Local',awayTeam:'Visitante',market:'totals',selection:'over',line:2.5,odds:1.91,
    bet365Verified:true,committeeApproved:true,
    sportsThesis:'El ritmo reciente de ambos equipos, el volumen combinado de tiros y la producción de ocasiones sostienen el más de 2,5. La selección se invalida si el ritmo inicial cae claramente por debajo de la media observada.',
    evidence:{
      historical:{sampleSize:24},
      sporting:{shots:27,shotsOnTarget:11,corners:9},
      market:{impliedProbability:0.5236,modelProbability:0.59,edge:0.0664}
    },
    discardedMarkets:[
      {market:'btts',reason:'El precio no compensa la dependencia de que ambos equipos conviertan sus ocasiones.'},
      {market:'corners',reason:'La línea disponible exige un ritmo de córners superior al observado de forma consistente.'}
    ],
    committee:{votes:[{department:'sporting',reason:'El volumen de tiros y tiros a puerta respalda específicamente la selección.'}]}
  };
  const record={recordId:'pick-good',state:'SHADOW_PENDING_HUMAN_REVIEW',market:'totals',selection:'over',odds:1.91};
  const quality=evaluatePrivateReviewQuality(record,publication);
  assert.equal(quality.ok,true);
  const reserved=await reservePrivateReviewNotification({LIVE_KV:memoryKv()},record,publication);
  assert.equal(reserved.ok,false);
  assert.equal(reserved.error,'REVIEW_NOTIFICATIONS_EMERGENCY_DISABLED');
});
