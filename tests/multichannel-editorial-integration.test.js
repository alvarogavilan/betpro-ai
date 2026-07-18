import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPickForChannel } from '../src/publication/multichannel-pick-renderer.js';

const pick={
  recordId:'editorial-1',homeTeam:'Betis',awayTeam:'Valencia',competition:'LaLiga',division:'Primera División',live:true,minute:67,score:'1-1',market:'totals',selection:'over',line:'2.5',odds:1.92,bookmaker:'Bet365',confidence:79,
  modelProbability:0.59,edge:0.069,marketMispricingReason:'El precio todavía no refleja por completo la aceleración ofensiva observada tras el descanso.',
  sportsThesis:'El ritmo ofensivo ha aumentado de forma sostenida, ambos equipos llegan con frecuencia al área y el empate mantiene incentivos competitivos claros para buscar un tercer gol.',
  strengths:['volumen ofensivo creciente','incentivo competitivo bilateral'],
  entryCondition:'la cuota se mantiene en 1.90 o superior y el ritmo no cae antes de la aprobación',
  invalidationCondition:'aparece una expulsión, Bet365 retira el mercado o el partido entra en una fase de control sin llegadas',
  risks:['Una expulsión puede alterar por completo la estructura del partido.'],
  evidence:{historical:{sampleSize:12,overRate:0.67},sporting:{shots:19,shotsOnTarget:8},market:{bookmakers:9,edge:0.069},liveStatistics:{shots:19,shotsOnTarget:8,dangerousAttacks:71,corners:9}},
  bet365Verified:true,committeeApproved:true,humanReviewApproved:true
};

test('private review exposes differentiated professional editorial sections',()=>{
  const result=renderPickForChannel({...pick,humanReviewApproved:false},'private_review');
  assert.equal(result.ok,true);
  for(const section of ['LECTURA DIFERENCIAL','TESIS PROFESIONAL','DÓNDE ESTÁ EL VALOR','MOMENTO DE ENTRADA','RIESGO SIN MAQUILLAJE','CONCLUSIÓN BETPRO AI'])assert.match(result.content,new RegExp(section));
  assert.match(result.content,/Partido de LaLiga · Primera División/);
  assert.match(result.content,/más de la línea 2.5/);
  assert.doesNotMatch(result.content,/No estamos ante una elección por intuición|\baway\b|\bhome\b/i);
  assert.doesNotMatch(result.content,/apuesta segura|garantizado|fija/i);
});

test('premium, free, X, web and push adapt one narrative without changing the canonical pick',()=>{
  for(const channel of ['telegram_free','telegram_premium','x','web','push']){
    const result=renderPickForChannel(pick,channel);
    assert.equal(result.ok,true,channel);
    assert.equal(result.canonical.market,'totals');
    assert.equal(result.canonical.selection,'over');
    assert.equal(result.canonical.line,'2.5');
    assert.equal(result.canonical.odds,1.92);
    assert.equal(result.safety.publish,false);
  }
  const premium=renderPickForChannel(pick,'telegram_premium').content;
  assert.match(premium,/LECTURA/); assert.match(premium,/VALOR/); assert.match(premium,/RIESGO/); assert.match(premium,/CONCLUSIÓN/);
  const free=renderPickForChannel(pick,'telegram_free').content;
  assert.match(free,/No vendemos certezas/);
  const web=renderPickForChannel(pick,'web').content;
  assert.equal(web.version,2); assert.match(web.editorial.value,/probabilidad/); assert.equal(web.governance.externalEffectsExecuted,false);
  const x=renderPickForChannel(pick,'x').content;
  assert.ok(x.length<=280); assert.match(x,/Bet365 1\.92/);
});

test('public editorial remains blocked before explicit human approval',()=>{
  const blocked=renderPickForChannel({...pick,humanReviewApproved:false},'telegram_premium');
  assert.equal(blocked.ok,false);
  assert.equal(blocked.error,'HUMAN_REVIEW_APPROVAL_REQUIRED');
});