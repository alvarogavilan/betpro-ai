import test from 'node:test';
import assert from 'node:assert/strict';
import {usableSports,EXCLUDED,PRIORITY} from '../../src/operations/bet365-all-sports-live-rotator.js';

test('all-sports rotation excludes dedicated football esports and table-tennis lanes',()=>{
  const rows=[{slug:'football'},{slug:'esports'},{slug:'table-tennis'},{slug:'tennis'},{slug:'basketball'},{slug:'baseball'}];
  const sports=usableSports(rows);
  assert.deepEqual(sports,['tennis','basketball','baseball']);
  for(const excluded of EXCLUDED)assert.equal(sports.includes(excluded),false);
});

test('priority sports lead while unknown supported sports remain discoverable',()=>{
  const sports=usableSports([{slug:'cycling'},{slug:'darts'},{slug:'cricket'},{slug:'tennis'}]);
  assert.deepEqual(sports.slice(0,3),['tennis','cricket','darts']);
  assert.equal(sports.includes('cycling'),true);
  assert.equal(PRIORITY.includes('tennis'),true);
});
