import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrivateLiveNearMissMessage, nearMissNotificationFingerprint } from '../../src/runtime/live-candidate-private-telegram.js';

test('private near-miss Telegram stays diagnostic-only and dedupes by material state, not minute',()=>{
  const base={fixtureId:'9001',homeTeam:'Betis',awayTeam:'Valencia',minute:41,scoreline:'0-0',market:null,selection:null,line:null,blocker:'LIVE_STATS_MISSING',blockerText:'Faltan estadísticas.',bookmakerCount:0,minimumBookmakersRequired:1,bet365:{verified:false,price:null,ageSeconds:null}};
  const later={...base,minute:42};
  assert.equal(nearMissNotificationFingerprint(base),nearMissNotificationFingerprint(later));
  assert.notEqual(nearMissNotificationFingerprint(base),nearMissNotificationFingerprint({...base,scoreline:'1-0'}));
  assert.notEqual(nearMissNotificationFingerprint(base),nearMissNotificationFingerprint({...base,blocker:'LIVE_MARKET_QUOTES_REQUIRED'}));
  const message=buildPrivateLiveNearMissMessage(base);
  assert.match(message,/NO APROBADO · NO APOSTAR/);
  assert.match(message,/LIVE_STATS_MISSING/);
  assert.match(message,/Diagnóstico privado CEO/);
  assert.match(message,/PENDING_HUMAN_REVIEW/);
  assert.doesNotMatch(message,/APROBACIÓN MANUAL CEO/);
  assert.doesNotMatch(message,/PICK LIVE APROBADO/);
});