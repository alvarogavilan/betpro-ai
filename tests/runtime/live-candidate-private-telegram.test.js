import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrivateLiveNearMissMessage, nearMissNotificationFingerprint } from '../../src/runtime/live-candidate-private-telegram.js';

// CEO-facing LIVE near-miss contract: diagnostic observations must never look publishable,
// while manually reviewable candidates may expose approval controls only after a concrete,
// verified Bet365 market/price base exists. Approval remains human-only and the sender
// revalidates the same Bet365 line immediately before publication; it must not promise that a
// moving live quote is frozen at the price originally observed.
test('private near-miss stays non-approved and enables CEO manual decision only with a publishable Bet365 base',()=>{
  const base={fixtureId:'9001',homeTeam:'Betis',awayTeam:'Valencia',minute:41,scoreline:'0-0',market:null,selection:null,line:null,blocker:'LIVE_STATS_MISSING',blockerText:'Faltan estadísticas.',bookmakerCount:0,minimumBookmakersRequired:1,bet365:{verified:false,price:null,ageSeconds:null}};
  const later={...base,minute:42};
  assert.equal(nearMissNotificationFingerprint(base),nearMissNotificationFingerprint(later));
  assert.notEqual(nearMissNotificationFingerprint(base),nearMissNotificationFingerprint({...base,scoreline:'1-0'}));
  assert.notEqual(nearMissNotificationFingerprint(base),nearMissNotificationFingerprint({...base,blocker:'LIVE_MARKET_QUOTES_REQUIRED'}));

  const diagnostic=buildPrivateLiveNearMissMessage(base,false);
  assert.match(diagnostic,/NO APROBADO · NO APOSTAR/);
  assert.match(diagnostic,/LIVE_STATS_MISSING/);
  assert.match(diagnostic,/Todavía no hay identidad de mercado \+ Bet365 fresca suficiente/);
  assert.doesNotMatch(diagnostic,/APROBACIÓN MANUAL CEO/);

  const eligible={...base,market:'total_goals',selection:'over',line:2.5,blocker:'MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED',blockerText:'EV automático pendiente.',bookmakerCount:1,bet365:{verified:true,price:1.91,ageSeconds:20}};
  assert.notEqual(nearMissNotificationFingerprint(eligible),nearMissNotificationFingerprint({...eligible,bet365:{...eligible.bet365,price:1.83}}),'a changed Bet365 price must create a new CEO observation and new approval buttons');
  const manual=buildPrivateLiveNearMissMessage(eligible,true);
  assert.match(manual,/NO APROBADO · NO APOSTAR/);
  assert.match(manual,/TÚ TIENES LA ÚLTIMA PALABRA/);
  assert.match(manual,/misma línea Bet365/);
  assert.match(manual,/APROBACIÓN MANUAL CEO/);
  assert.match(manual,/Bet365: <b>1\.91<\/b>/);
  assert.match(manual,/Bet365 obligatoria: <b>1\/1<\/b>/);
});
