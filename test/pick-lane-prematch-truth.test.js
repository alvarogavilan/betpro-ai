import assert from 'node:assert/strict';
import {refreshed,buildPickLaneOperationalTelegramMessage} from '../src/operations/pick-lane-operational-status.js';

const status=refreshed({
  version:'old',
  scheduler:{skipped:true,reason:'adaptive_cadence',source:'live_provider_isolation',status:'skipped',eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0},
  prematch:{attempted:true,eventsReceived:7,opportunitiesAccepted:4,opportunitiesRejected:940,candidates:1,reviewsRequested:1,verifiedReceipts:1,nearestBlocker:'NON_POSITIVE_EXPECTED_VALUE',lastRealRunAt:'2026-08-13T12:08:33.803Z',blockers:['NON_POSITIVE_EXPECTED_VALUE']},
  live:{attempted:false,blockers:[],providerErrors:[]},combination:{},overall:{}
});
assert.equal(status.latestAttempt.skipped,true);
assert.equal(status.latestAttempt.eventsReceived,0);
assert.equal(status.lastRealPrematch.eventsReceived,7);
assert.equal(status.lastRealPrematch.opportunitiesAccepted,4);
const message=buildPickLaneOperationalTelegramMessage(status,{token:'x',chatId:'y',privateDestination:true,tokenSource:'test',chatIdSource:'test'});
assert.match(message,/PREMATCH REAL: partidos 7/);
assert.match(message,/último intento omitido adaptive_cadence/);
assert.doesNotMatch(message,/Proveedor: eventos 0/);
console.log('pick-lane-prematch-truth ok');
