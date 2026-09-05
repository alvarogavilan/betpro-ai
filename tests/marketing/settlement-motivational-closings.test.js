import test from 'node:test';
import assert from 'node:assert/strict';
import { PROHIBITED_CLAIMS } from '../../src/marketing/x-controlled-publisher.js';
import { MULTIBOOK_LANGUAGE } from '../../src/marketing/x-marketing-os.js';
import {
  motivationalClosing,
  WON_CLOSINGS,
  LOST_CLOSINGS,
  NEUTRAL_CLOSINGS
} from '../../src/marketing/settlement-motivational-closings.js';

test('every closing in every outcome bank is free of prohibited claims and multibook language', () => {
  for (const bank of [WON_CLOSINGS, LOST_CLOSINGS, NEUTRAL_CLOSINGS]) {
    assert.ok(bank.length >= 3, 'each bank needs real variety, not a single fixed sentence');
    for (const closing of bank) {
      assert.doesNotMatch(closing, PROHIBITED_CLAIMS);
      assert.doesNotMatch(closing, MULTIBOOK_LANGUAGE);
    }
  }
});

test('a LOST closing stays honest about the result -- never dressed up as a win', () => {
  for (const closing of LOST_CLOSINGS) {
    assert.doesNotMatch(closing.toLowerCase(), /\b(ganad[oa]|acert[oó]|acierto)\b/);
  }
});

test('selection is deterministic per pick id -- rebuilding the same settled pick renders the same closing', () => {
  const first = motivationalClosing('WON', 'pick-123');
  const second = motivationalClosing('WON', 'pick-123');
  assert.equal(first, second);
  assert.ok(WON_CLOSINGS.includes(first));
});

test('different pick ids spread across the bank instead of always returning the first entry', () => {
  const seen = new Set();
  for (let i = 0; i < 50; i += 1) seen.add(motivationalClosing('WON', `pick-${i}`));
  assert.ok(seen.size > 1, 'closings must vary across picks, not repeat identically every time');
});

test('routes LOST and PUSH/VOID outcomes to their own honest banks', () => {
  assert.ok(LOST_CLOSINGS.includes(motivationalClosing('LOST', 'seed-a')));
  assert.ok(NEUTRAL_CLOSINGS.includes(motivationalClosing('PUSH', 'seed-b')));
  assert.ok(NEUTRAL_CLOSINGS.includes(motivationalClosing('VOID', 'seed-c')));
});
