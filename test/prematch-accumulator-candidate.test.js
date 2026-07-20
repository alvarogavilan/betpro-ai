const assert = require('node:assert/strict');
const test = require('node:test');

async function loadBuilder(){
  return import('../scripts/build-prematch-accumulator-candidate.mjs');
}

function pick(eventId, odds, extra={}){
  return {
    eventId,
    odds,
    status:'PENDING_HUMAN_REVIEW',
    candidate:{live:false},
    bet365Reference:{odds},
    ...extra
  };
}

test('skips accumulator when fewer than two validated prematch picks exist', async()=>{
  const { buildPrematchAccumulator } = await loadBuilder();
  const result = buildPrematchAccumulator({ picks:[pick('one',1.8)] });
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'ACCUMULATOR_REQUIRES_MULTIPLE_VALIDATED_PREMATCH_PICKS');
  assert.equal(result.eligibleLegs,1);
});

test('builds a guarded accumulator from distinct validated prematch picks', async()=>{
  const { buildPrematchAccumulator } = await loadBuilder();
  const result = buildPrematchAccumulator({ picks:[pick('one',1.8),pick('two',2.1),pick('three',1.5)] });
  assert.equal(result.ok,true);
  assert.equal(result.skipped,false);
  assert.equal(result.status,'PENDING_HUMAN_REVIEW');
  assert.equal(result.type,'PREMATCH_ACCUMULATOR');
  assert.equal(result.legCount,3);
  assert.equal(result.combinedOdds,5.67);
  assert.equal(result.bet365Required,true);
  assert.equal(result.humanReviewRequired,true);
  assert.equal(result.automaticPublishing,false);
});

test('excludes live, duplicate-event and unapproved picks', async()=>{
  const { buildPrematchAccumulator } = await loadBuilder();
  const result = buildPrematchAccumulator({ picks:[
    pick('one',1.8),
    pick('one',2.0),
    pick('live',2.2,{candidate:{live:true}}),
    pick('draft',2.4,{status:'DRAFT'}),
    pick('two',1.7)
  ] });
  assert.equal(result.skipped,false);
  assert.equal(result.legCount,2);
  assert.deepEqual(result.legs.map(leg=>leg.eventId),['one','two']);
  assert.equal(result.combinedOdds,3.06);
});
