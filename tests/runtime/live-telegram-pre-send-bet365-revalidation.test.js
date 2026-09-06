import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exactPrivatePickReadiness } from '../../src/runtime/live-candidate-private-telegram.js';

function candidate(overrides={}){
  return {
    visible:true,
    fixtureId:'fixture-1',
    homeTeam:'JEF United Chiba',
    awayTeam:'Gamba Osaka',
    market:'total_goals_live',
    selection:'over',
    line:2.5,
    period:'live',
    bet365:{verified:true,price:2.20,ageSeconds:10,timestamp:new Date().toISOString()},
    modelProbability:0.555,
    edge:0.10,
    expectedValue:0.221,
    stats:{coverageSufficient:true},
    historicalEvidence:{available:true},
    sportsEvidence:{thesis:'Verified real LIVE sporting evidence is present for the exact market.'},
    revalidation:{aligned:true},
    ...overrides
  };
}

test('CEO Telegram readiness fails closed unless Bet365 was revalidated immediately before send',()=>{
  const env={BETPRO_ADMIN_TOKEN:'test-admin'};
  const stale=exactPrivatePickReadiness(candidate(),env);
  assert.equal(stale.ready,false);
  assert.ok(stale.blockers.includes('PRE_SEND_BET365_REVALIDATION_REQUIRED'));

  const fresh=exactPrivatePickReadiness(candidate({preSendBet365State:{source:'odds-api-io-pre-send-revalidation',checkedAt:new Date().toISOString(),eventId:'bet365-event-1'}}),env);
  assert.equal(fresh.blockers.includes('PRE_SEND_BET365_REVALIDATION_REQUIRED'),false);
});

test('private LIVE sender obtains a fresh exact Bet365 quote before readiness, storage and Telegram send',()=>{
  const source=readFileSync(new URL('../../src/runtime/live-candidate-private-telegram.js',import.meta.url),'utf8');
  const functionStart=source.indexOf('export async function sendPrivateLiveNearMissTelegram');
  const body=source.slice(functionStart);
  const freshIndex=body.indexOf('bet365Revalidator(env,snapshot,preliminaryData');
  const readinessIndex=body.indexOf('exactPrivatePickReadiness(data,env)');
  const storeIndex=body.indexOf('store.put(manualCandidateKey(candidateId)');
  const sendIndex=body.indexOf('telegramSend(fetchImpl,credential,message,keyboard,env)');
  assert.ok(freshIndex>=0,'fresh Bet365 revalidation must exist in the LIVE Telegram path');
  assert.ok(readinessIndex>freshIndex,'fresh Bet365 must be applied before readiness is evaluated');
  assert.ok(storeIndex>readinessIndex,'only a fresh, ready candidate may be stored for button callbacks');
  assert.ok(sendIndex>storeIndex,'Telegram must be the final step after fresh quote + readiness + storage');
  assert.match(body,/if\(freshBet365\?\.ok!==true\)return\{ok:true,skipped:true/,'a failed or below-threshold fresh Bet365 revalidation must fail closed before Telegram');
  assert.match(body,/bet365:\{verified:true,price:freshBet365\.price,timestamp:freshBet365\.timestamp,ageSeconds:freshBet365\.ageSeconds\}/,'the dossier must use the newly revalidated Bet365 price, not the snapshot price');
});
