import test from 'node:test';
import assert from 'node:assert/strict';
import {balancedPriority} from '../../src/operations/bet365-priority-live-mirror.js';

function row(id,sport){return{id:String(id),sport,home:`H${id}`,away:`A${id}`,status:'live'};}

const rows=[
  ...Array.from({length:8},(_,i)=>row(`tt-${i}`,'table-tennis')),
  ...Array.from({length:8},(_,i)=>row(`es-${i}`,'esports'))
];

test('rotates the combined rapid-sports batch across successive ten-minute windows',()=>{
  const first=balancedPriority(rows,Date.parse('2026-09-12T12:00:00Z'),10);
  const second=balancedPriority(rows,Date.parse('2026-09-12T12:10:00Z'),10);
  assert.equal(first.selected.length,10);
  assert.equal(second.selected.length,10);
  assert.notDeepEqual(first.selected.map(x=>x.id),second.selected.map(x=>x.id));
  assert.notEqual(first.rotation.tableTennisOffset,second.rotation.tableTennisOffset);
  assert.notEqual(first.rotation.esportsOffset,second.rotation.esportsOffset);
});

test('preserves balanced representation while rotating without increasing provider batch size',()=>{
  const result=balancedPriority(rows,Date.parse('2026-09-12T12:20:00Z'),10);
  const tt=result.selected.filter(x=>x.sport==='table-tennis').length;
  const es=result.selected.filter(x=>x.sport==='esports').length;
  assert.equal(result.selected.length,10);
  assert.equal(tt,5);
  assert.equal(es,5);
  assert.equal(result.rotation.windowSize,10);
});
