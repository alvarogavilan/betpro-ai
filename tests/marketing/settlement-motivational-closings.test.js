import test from 'node:test';
import assert from 'node:assert/strict';
import { PROHIBITED_CLAIMS } from '../../src/marketing/x-controlled-publisher.js';
import { MULTIBOOK_LANGUAGE } from '../../src/marketing/x-marketing-os.js';
import {
  motivationalClosing,
  motivationalIcon,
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

// 2026-09-16 (real, repeated CEO report: "las explicaciones y resultados siguen pobres... más
// euforia cuando se gana y cuando se pierde frases motivadoras"). Locks in the expanded bank (was
// flat/corporate with only 6 entries each) and the dedicated per-outcome icon that replaced the one
// neutral 📊 icon shown for every outcome alike.
test('the WON and LOST banks were substantially expanded, not just reworded in place', () => {
  assert.ok(WON_CLOSINGS.length >= 12, 'WON bank must have real variety at real pick volume');
  assert.ok(LOST_CLOSINGS.length >= 12, 'LOST bank must have real variety at real pick volume');
});

test('WON closings actually sound enthusiastic (at least half use real exclamation)', () => {
  const exuberant = WON_CLOSINGS.filter(closing => closing.includes('¡'));
  assert.ok(exuberant.length >= WON_CLOSINGS.length / 2);
});

test('motivationalIcon gives WON and LOST their own dedicated icons, never the old one-size-fits-all 📊', () => {
  assert.ok(['🎉', '🔥'].includes(motivationalIcon('WON', 'seed-a')));
  assert.ok(['💪', '🤝'].includes(motivationalIcon('LOST', 'seed-a')));
  assert.equal(motivationalIcon('PUSH', 'seed-a'), '📊');
});

test('motivationalIcon is deterministic per seed, matching the "never random" content policy', () => {
  assert.equal(motivationalIcon('WON', 'pick-42'), motivationalIcon('WON', 'pick-42'));
});
