import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionLine,marketFeatures} from '../../src/intelligence/rapid-sports-history-warehouse.js';

test('selectionLine extracts only explicit observed handicap/total syntax',()=>{
  assert.equal(selectionLine('Over 2.5'),2.5);
  assert.equal(selectionLine('Under 4.5'),4.5);
  assert.equal(selectionLine('JD Gaming +1.5'),1.5);
  assert.equal(selectionLine('NAVI -1.5'),-1.5);
  assert.equal(selectionLine('Player 2'),null);
});

test('marketFeatures restores a line from exact provider selection before derived evidence runs',()=>{
  const rows=marketFeatures({
    capturedAt:'2026-09-11T06:00:00Z',
    markets:[
      {name:'Total Maps',odds:[{selection:'Over 2.5',odd:1.72}]},
      {name:'Map Handicap',odds:[{selection:'NAVI -1.5',odd:2.05}]},
      {name:'Total Sets',odds:[{selection:'Under 4.5',odd:1.61}]}
    ]
  });
  assert.equal(rows[0].line,2.5);
  assert.equal(rows[1].line,-1.5);
  assert.equal(rows[2].line,4.5);
});

test('an explicit provider line always wins over selection parsing',()=>{
  const [row]=marketFeatures({markets:[{name:'Total Maps',odds:[{selection:'Over 2.5',line:3.5,odd:1.8}]}]});
  assert.equal(row.line,3.5);
});
