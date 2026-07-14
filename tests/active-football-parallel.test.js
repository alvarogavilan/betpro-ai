const test = require('node:test');
const assert = require('node:assert/strict');
const { mapWithConcurrency } = require('../src/ingestion/the-odds-api-active-football');

test('mapWithConcurrency preserves input order and enforces the concurrency limit', async () => {
  let active = 0;
  let maxActive = 0;
  const items = [40, 5, 25, 10, 15, 1];

  const results = await mapWithConcurrency(items, 3, async (delay, index) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, delay));
    active -= 1;
    return `item-${index}`;
  });

  assert.deepEqual(results, ['item-0', 'item-1', 'item-2', 'item-3', 'item-4', 'item-5']);
  assert.equal(maxActive, 3);
});

test('mapWithConcurrency handles an empty list without spawning workers', async () => {
  const results = await mapWithConcurrency([], 4, async value => value);
  assert.deepEqual(results, []);
});
