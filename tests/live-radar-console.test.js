const test = require('node:test');
const assert = require('node:assert/strict');

async function loadModule(){ return import('../src/runtime/live-radar-console.js'); }

test('live radar console is same-origin, no-store and calls only the protected scan endpoint',async()=>{
  const { liveRadarConsoleResponse }=await loadModule();
  const response=liveRadarConsoleResponse();
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/text\/html/);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('content-security-policy'),/connect-src 'self'/);
  const html=await response.text();
  assert.match(html,/\/api\/admin\/live\/radar\/scan/);
  assert.match(html,/x-admin-token/);
  assert.doesNotMatch(html,/telegramSend\s*:\s*true|xPublish\s*:\s*true|betting\s*:\s*true/);
  assert.match(html,/Escanear partidos LIVE/);
});
