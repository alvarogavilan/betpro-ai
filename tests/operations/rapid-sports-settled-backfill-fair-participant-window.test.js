import test from 'node:test';
import assert from 'node:assert/strict';
import { currentParticipantIds, nextTargetParticipant, participantCursorKey } from '../../src/operations/rapid-sports-settled-backfill-fair.js';

// 2026-09-15 (real CEO report: "Ha llegado un pick de tenis de mesa... no ha llegado el resultado
// de este de tenis de mesa revísalo"). currentParticipantIds() decides which players' settled
// results get actively pursued each cycle. It used to also require the match to have started
// within the last 2 hours, on top of the mirror capture being within 24h -- so a real match whose
// settled confirmation from the provider took longer than 2 hours (a real possibility: rain
// delays, provider lag) permanently fell out of consideration the moment that 2h clock passed,
// with no other fast path to ever notice its real result.

function kvStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, String(value)); }, map };
}
function mirrorIndex(events) { return JSON.stringify({ schemaVersion: 5, sport: 'table-tennis', events }); }

test('currentParticipantIds still includes a match that started more than 2 hours ago, as long as it was captured within the last 24h', async () => {
  const nowMs = Date.parse('2026-09-15T12:00:00.000Z');
  const capturedRecently = new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(); // captured 3h ago -- well within the 24h freshness bound
  const startedLongAgo = new Date(nowMs - 5 * 60 * 60 * 1000).toISOString(); // match started 5h ago -- this used to be excluded by the old 2h cutoff
  const env = { LIVE_KV: kvStore({ 'operations:bet365-multisport-raw-mirror:v1:table-tennis:index': mirrorIndex([{ homeId: 'p1', awayId: 'p2', capturedAt: capturedRecently, startsAt: startedLongAgo }]) }) };
  const ids = await currentParticipantIds(env, 'TABLE_TENNIS', nowMs);
  assert.deepEqual(ids.sort(), ['p1', 'p2']);
});

test('currentParticipantIds still excludes a participant whose mirror entry is genuinely stale (captured more than 24h ago)', async () => {
  const nowMs = Date.parse('2026-09-15T12:00:00.000Z');
  const capturedStale = new Date(nowMs - 25 * 60 * 60 * 1000).toISOString();
  const env = { LIVE_KV: kvStore({ 'operations:bet365-multisport-raw-mirror:v1:table-tennis:index': mirrorIndex([{ homeId: 'p1', awayId: 'p2', capturedAt: capturedStale, startsAt: capturedStale }]) }) };
  const ids = await currentParticipantIds(env, 'TABLE_TENNIS', nowMs);
  assert.deepEqual(ids, []);
});

test('nextTargetParticipant rotates through every currently-relevant participant, including one whose match started hours ago', async () => {
  const nowMs = Date.parse('2026-09-15T12:00:00.000Z');
  const capturedRecently = new Date(nowMs - 1 * 60 * 60 * 1000).toISOString();
  const oldMatchStart = new Date(nowMs - 6 * 60 * 60 * 1000).toISOString();
  const env = { LIVE_KV: kvStore({ 'operations:bet365-multisport-raw-mirror:v1:table-tennis:index': mirrorIndex([{ homeId: 'spanik', awayId: 'strowski', capturedAt: capturedRecently, startsAt: oldMatchStart }]) }) };
  const kv = env.LIVE_KV;
  const first = await nextTargetParticipant(env, kv, 'TABLE_TENNIS', nowMs);
  assert.ok(['spanik', 'strowski'].includes(first.id));
  const second = await nextTargetParticipant(env, kv, 'TABLE_TENNIS', nowMs);
  assert.notEqual(second.id, first.id, 'the cursor must advance to the other participant rather than repeating the same one');
});
