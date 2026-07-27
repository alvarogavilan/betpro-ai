import assert from 'node:assert/strict';
import test from 'node:test';
import entrypoint from '../../src/runtime/live-prematch-entrypoint-v50.js';

function kvStub(){
  return {
    async get(){return null;},
    async put(){},
    async delete(){},
    async list(){return{keys:[],list_complete:true};}
  };
}

const env={
  LIVE_KV:kvStub(),
  BETPRO_CRON_DRY_RUN:'true',
  BETPRO_LEGACY_CRON_ENABLED:'false',
  BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'false'
};

test('production entrypoint serves the unified CEO HQ at /ceo',async()=>{
  const response=await entrypoint.fetch(new Request('https://example.com/ceo'),env,{});
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type')||'',/text\/html/);
  const html=await response.text();
  assert.match(html,/BetPro AI · CEO HQ/i);
  assert.match(html,/Buenos días, Álvaro/);
  assert.match(html,/Lo que debes hacer hoy/i);
  assert.match(html,/Consejo de dirección/i);
  assert.match(html,/PREMATCH/);
  assert.match(html,/Telegram/);
  assert.doesNotMatch(html,/href="\/ceo\?view=/);
});

test('production entrypoint keeps /ceo-hq as an alias',async()=>{
  const response=await entrypoint.fetch(new Request('https://example.com/ceo-hq'),env,{});
  assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/Despacho del CEO/i);
  assert.match(html,/Base de operaciones/i);
});

test('CEO HQ production routes remain read only',async()=>{
  const response=await entrypoint.fetch(new Request('https://example.com/ceo',{method:'POST'}),env,{});
  assert.equal(response.status,405);
});