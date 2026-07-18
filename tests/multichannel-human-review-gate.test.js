import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPickForChannel } from '../src/publication/multichannel-pick-renderer.js';

const candidate={
  recordId:'fixture-99:totals:over_2_5',homeTeam:'Betis',awayTeam:'Valencia',competition:'LaLiga',live:true,status:'LIVE',minute:67,score:'1-1',market:'totals',selection:'over',line:'2.5',odds:1.92,bookmaker:'Bet365',confidence:79,riskLevel:'MEDIO',
  sportsThesis:'El ritmo ofensivo ha aumentado de forma sostenida, ambos equipos están llegando con frecuencia al área y el empate mantiene incentivos competitivos claros para buscar un tercer gol.',
  entryCondition:'La cuota continúa en 1.90 o superior y no se produce una pausa prolongada ni una sustitución defensiva antes de confirmar la entrada.',
  invalidationCondition:'El ritmo cae durante varios minutos, aparece una expulsión que congela el partido o Bet365 retira el mercado.',
  risks:['Una expulsión puede alterar por completo el ritmo.'],
  evidence:{historical:{sampleSize:12},sporting:{momentum:'balanced'},market:{bookmakers:9},liveStatistics:{shots:19,shotsOnTarget:8}},
  bet365Verified:true,committeeApproved:true,humanReviewApproved:false
};

test('private review can be rendered before human approval',()=>{
  const result=renderPickForChannel(candidate,'private_review');
  assert.equal(result.ok,true);
  assert.match(result.content,/REVISIÓN LIVE/);
});

test('all public channel renderings require explicit human approval',()=>{
  for(const channel of ['telegram_free','telegram_premium','x','web','push']){
    const result=renderPickForChannel(candidate,channel);
    assert.equal(result.ok,false,channel);
    assert.equal(result.error,'HUMAN_REVIEW_APPROVAL_REQUIRED');
    assert.equal(result.safety.externalEffectsExecuted,false);
  }
});

test('approved candidate can be rendered for public channels without executing effects',()=>{
  for(const channel of ['telegram_free','telegram_premium','x','web','push']){
    const result=renderPickForChannel({...candidate,humanReviewApproved:true},channel);
    assert.equal(result.ok,true,channel);
    assert.equal(result.safety.publish,false);
    assert.equal(result.safety.externalEffectsExecuted,false);
  }
});
