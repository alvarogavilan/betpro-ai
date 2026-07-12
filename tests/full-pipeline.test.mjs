import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

class MemoryKV {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); }
  async get(key) { return this.map.has(key) ? this.map.get(key) : null; }
  async put(key, value) { this.map.set(key, value); }
  async delete(key) { this.map.delete(key); }
  async list({ prefix = '' } = {}) { return { keys: [...this.map.keys()].filter(name => name.startsWith(prefix)).map(name => ({ name })) }; }
}

async function loadWorker() {
  const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
  const dir = await mkdtemp(join(tmpdir(), 'betpro-worker-'));
  const modPath = join(dir, 'worker.mjs');
  await writeFile(modPath, source);
  return (await import(`file://${modPath}?t=${Date.now()}`)).default;
}

const worker = await loadWorker();
const env = {
  LIVE_KV: new MemoryKV(),
  __BETPRO_TEST_PIPELINE_SOURCE: [
    { id: 101, home: 'Alpha FC', away: 'Beta FC', league: 'Test League', market: 'Over 2.5 goles', odd: 1.82, confidence: 88, loggedAt: 1000 },
    { id: 102, home: 'Gamma FC', away: 'Delta FC', league: 'Test League', market: 'Ambos marcan', odd: 1.55, confidence: 72, loggedAt: 900 },
    { id: 103, home: 'Risk FC', away: 'Unsafe FC', league: 'Test League', market: '', odd: 8.5, confidence: 92, loggedAt: 800 }
  ]
};

const response = await worker.fetch(new Request('https://betpro.test/api/pipeline/run'), env, { waitUntil() {}, passThroughOnException() {} });
assert.equal(response.status, 200);
const body = await response.json();

assert.equal(body.ok, true);
assert.equal(body.pipeline, 'Live Radar → Opportunity Pipeline → Rules → Radar → Ranking → Decision → Lifecycle → Report');
assert.deepEqual(body.trace.map(stage => stage.name), ['Live Radar', 'Opportunity Pipeline', 'Rules', 'Radar', 'Ranking', 'Decision', 'Lifecycle', 'Report']);
assert.equal(body.counts.raw, 3);
assert.equal(body.counts.opportunities, 3);
assert.equal(body.counts.safe, 2);
assert.equal(body.counts.ranked, 2);
assert.equal(body.queues.premium, 2);
assert.equal(body.queues.free, 0);
assert.equal(body.lifecycle.autopublish, false);
assert.equal(body.lifecycle.humanApprovalRequired, true);
assert.equal(body.safety.publishingDisabled, true);
assert.equal(body.safety.realBettingDisabled, true);
assert.equal(body.top[0].match, 'Alpha FC vs Beta FC');
assert.equal(body.top[0].decision.approvedForAutoPublish, false);

const statusResponse = await worker.fetch(new Request('https://betpro.test/api/pipeline/status'), env, { waitUntil() {}, passThroughOnException() {} });
const status = await statusResponse.json();
assert.equal(status.latest.pipeline, body.pipeline);
assert.equal(status.latest.counts.safe, 2);

const stored = JSON.parse(await env.LIVE_KV.get('betpro:pipeline:latest'));
assert.equal(stored.pipeline, body.pipeline);
assert.equal(stored.top.length, 2);
