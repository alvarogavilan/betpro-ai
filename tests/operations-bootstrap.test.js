const test = require('node:test');
const assert = require('node:assert/strict');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(k){ return this.map.get(k) || null; }
  async put(k,v){ this.map.set(k,v); }
  async list({prefix}={}){ return { keys: [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name })) }; }
}

const CLEARLY_FAKE_BOOTSTRAP_SECRET = 'fake';

async function loadWorker(){ return (await import('../worker.js')).default; }
function req(path, init={}) { return new Request(`https://betpro.test${path}`, { headers: { 'x-admin-token': 'test', ...(init.headers || {}) }, ...init }); }
async function body(res){ return res.json(); }
function env(extra={}){ return { BETPRO_ADMIN_TOKEN:'test', LIVE_KV:new MemoryKV(), ...extra }; }

test('operations bootstrap endpoints keep publication dry-run with fake secrets', async () => {
  const worker = await loadWorker();
  const run = await body(await worker.fetch(
    req('/api/operations/readiness/run', { method:'POST', body:JSON.stringify({ publish:true, telegramSend:true }) }),
    env({ TELEGRAM_BOT_TOKEN:CLEARLY_FAKE_BOOTSTRAP_SECRET, TELEGRAM_CHAT_ID:'chat' }),
    {}
  ));

  assert.equal(run.dryRun, true);
  assert.equal(JSON.stringify(run).includes(CLEARLY_FAKE_BOOTSTRAP_SECRET), false);
});
