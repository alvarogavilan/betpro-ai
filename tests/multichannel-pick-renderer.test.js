import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPickBundle, renderPickForChannel, validateCanonicalPick } from '../src/publication/multichannel-pick-renderer.js';

const livePick={
  recordId:'fixture-99:totals:over_2_5',homeTeam:'Betis',awayTeam:'Valencia',competition:'LaLiga',live:true,status:'LIVE',minute:67,score:'1-1',market:'totals',selection:'over',line:'2.5',odds:1.92,bookmaker:'Bet365',confidence:79,riskLevel:'MEDIO',
  sportsThesis:'El ritmo ofensivo ha aumentado de forma sostenida, ambos equipos están llegando con frecuencia al área y el empate mantiene incentivos competitivos claros para buscar un tercer gol.',
  entryCondition:'La cuota continúa en 1.90 o superior y no se produce una pausa prolongada ni una sustitución defensiva antes de confirmar la entrada.',
  invalidationCondition:'El ritmo cae durante varios minutos, aparece una expulsión que congela el partido o Bet365 retira el mercado.',
  risks:['Una expulsión puede alterar por completo el ritmo.','El mercado puede suspenderse antes de la revisión humana.'],
  evidence:{historical:{sampleSize:12,overRate:0.67},sporting:{attacks:'high',momentum:'balanced'},market:{bookmakers:9,edge:0.07},liveStatistics:{shots:19,shotsOnTarget:8,dangerousAttacks:71,corners:9}},
  bet365Verified:true,committeeApproved:true,humanReviewApproved:true,observedAt:'2026-07-18T09:45:00.000Z'
};

test('requires Bet365, evidence, committee and live-specific facts',()=>{
  const result=validateCanonicalPick({...livePick,bet365Verified:false,evidence:{...livePick.evidence,liveStatistics:null},entryCondition:''});
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('BET365_VERIFICATION_REQUIRED'));
  assert.ok(result.blockers.includes('LIVE_STATISTICS_REQUIRED'));
  assert.ok(result.blockers.includes('LIVE_ENTRY_CONDITION_REQUIRED'));
});

test('renders consistent canonical market and odds across every channel without publishing',()=>{
  const bundle=renderPickBundle(livePick);
  for(const [channel,result] of Object.entries(bundle)){
    assert.equal(result.ok,true,channel);
    assert.equal(result.canonical.market,'totals');
    assert.equal(result.canonical.selection,'over');
    assert.equal(result.canonical.line,'2.5');
    assert.equal(result.canonical.odds,1.92);
    assert.equal(result.canonical.bookmaker,'Bet365');
    assert.equal(result.safety.externalEffectsExecuted,false);
    assert.equal(result.safety.publish,false);
  }
});

test('private review includes live evidence, entry and invalidation conditions',()=>{
  const result=renderPickForChannel({...livePick,humanReviewApproved:false},'private_review');
  assert.equal(result.ok,true);
  assert.match(result.content,/REVISIÓN LIVE/);
  assert.match(result.content,/ESTADÍSTICAS LIVE/);
  assert.match(result.content,/ENTRAR SOLO SI/);
  assert.match(result.content,/NO ENTRAR \/ INVALIDAR SI/);
  assert.match(result.content,/Total de goles/);
  assert.doesNotMatch(result.content,/API-Football|Odds-API/);
});

test('X rendering is bounded and still identifies live state and Bet365 quote',()=>{
  const result=renderPickForChannel(livePick,'x');
  assert.equal(result.ok,true);
  assert.ok(result.content.length<=280);
  assert.match(result.content,/LIVE 67'/);
  assert.match(result.content,/Bet365 1\.92/);
});

test('web rendering is structured and keeps human review required',()=>{
  const result=renderPickForChannel(livePick,'web');
  assert.equal(result.ok,true);
  assert.equal(result.content.market.name,'Total de goles');
  assert.equal(result.content.market.verified,true);
  assert.equal(result.content.governance.humanReviewRequired,true);
  assert.equal(result.content.governance.externalEffectsExecuted,false);
});

test('unknown channels are rejected',()=>{
  const result=renderPickForChannel(livePick,'instagram');
  assert.equal(result.ok,false);
  assert.equal(result.error,'UNSUPPORTED_CHANNEL');
});
