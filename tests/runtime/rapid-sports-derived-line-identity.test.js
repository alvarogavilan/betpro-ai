import test from 'node:test';
import assert from 'node:assert/strict';
import {inferredLine,normalizeCandidateIdentity} from '../../src/runtime/live-prematch-entrypoint-v63.js';

test('infers signed handicap line from selection when provider row omitted line',()=>{
  assert.equal(inferredLine({selection:'JD Gaming +1.5',line:null}),1.5);
  assert.equal(inferredLine({selection:'Team A -1.5',line:null}),-1.5);
});

test('infers over under total line from selection',()=>{
  assert.equal(inferredLine({selection:'Over 2.5',line:null}),2.5);
  assert.equal(inferredLine({selection:'Under 4.5',line:null}),4.5);
});

test('explicit provider line wins and normalized candidate preserves exact identity',()=>{
  assert.equal(inferredLine({selection:'JD Gaming +1.5',line:2.5}),2.5);
  const row=normalizeCandidateIdentity({eventId:'e1',selection:'JD Gaming +1.5',line:null});
  assert.equal(row.line,1.5);
});
