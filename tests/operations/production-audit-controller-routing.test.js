import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = fs.readFileSync('.github/workflows/production-public-audit-observer.yml', 'utf8');

const eventEligibility = /EVENT_NOT_ALLOWED_OR_STARTED|EVENT_ALREADY_STARTED|PREMATCH_EVENT_ALREADY_STARTED|EVENT_INELIGIBLE|STARTED_EVENT/;
const probabilityOrValue = /VALUE|PROBABILITY|EDGE|(?:^|_)EV(?:_|$)/;

test('started/ineligible event blockers route to event eligibility, not probability/value', () => {
  for (const blocker of [
    'EVENT_NOT_ALLOWED_OR_STARTED',
    'EVENT_ALREADY_STARTED',
    'PREMATCH_EVENT_ALREADY_STARTED',
  ]) {
    assert.equal(eventEligibility.test(blocker), true, blocker);
    assert.equal(probabilityOrValue.test(blocker), false, `${blocker} must not match EV`);
  }
});

test('real EV/value blockers still route to probability/value', () => {
  for (const blocker of [
    'EV',
    'NEGATIVE_EV',
    'EV_BELOW_THRESHOLD',
    'VALUE_NOT_POSITIVE',
    'PROBABILITY_MISSING',
    'EDGE_TOO_LOW',
  ]) {
    assert.equal(probabilityOrValue.test(blocker), true, blocker);
  }
});

test('workflow contains the guarded event route before the probability/value route', () => {
  const eventRoute = "category:'EVENT_ELIGIBILITY'";
  const valueRoute = "category:'PROBABILITY_OR_VALUE'";
  const eventIndex = workflow.indexOf(eventRoute);
  const valueIndex = workflow.indexOf(valueRoute);

  assert.notEqual(eventIndex, -1, 'event eligibility route missing from workflow');
  assert.notEqual(valueIndex, -1, 'probability/value route missing from workflow');
  assert.ok(eventIndex < valueIndex, 'event eligibility must be classified before probability/value');
  assert.match(workflow, /\(\?:\^\|_\)EV\(\?:_\|\$\)/);
  assert.doesNotMatch(workflow, /\/VALUE\|PROBABILITY\|EDGE\|EV\//);
});
