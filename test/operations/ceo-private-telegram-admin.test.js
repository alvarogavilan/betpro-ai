import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCeoPrivateTelegramAdmin } from '../../src/operations/ceo-private-telegram-admin.js';

function request(body, token='secret') {
  return new Request('https://example.com/api/admin/notifications/telegram/ceo', {
    method:'POST',
    headers:{ 'content-type':'application/json', 'x-admin-token':token },
    body:JSON.stringify(body)
  });
}

const env={ BETPRO_ADMIN_TOKEN:'secret', TELEGRAM_BOT_TOKEN:'bot-token', TELEGRAM_CHAT_ID:'12345' };

test('rejects unauthorized delivery', async()=>{
  const response=await handleCeoPrivateTelegramAdmin(request({type:'OPERATIONS',message:'ok'},'bad'),env);
  assert.equal(response.status,401);
});

test('sends a private marketing instruction through existing Cloudflare secrets', async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    assert.match(String(url),/api\.telegram\.org\/botbot-token\/sendMessage/);
    const payload=JSON.parse(init.body);
    assert.equal(payload.chat_id,'12345');
    assert.match(payload.text,/PUBLICAR AHORA EN X/);
    return new Response(JSON.stringify({ok:true,result:{message_id:77}}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const response=await handleCeoPrivateTelegramAdmin(request({type:'MARKETING',xCopy:'Texto listo para X',recommendedAt:'19:45 Europe/Madrid'}),env);
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.ok,true);
    assert.equal(body.messageId,77);
    assert.equal(body.safety.publicTelegram,false);
    assert.equal(body.safety.xAutomatic,false);
  }finally{ globalThis.fetch=original; }
});

test('requires pending human review for picks', async()=>{
  const response=await handleCeoPrivateTelegramAdmin(request({
    type:'PICK',
    proposal:{status:'APPROVED',candidate:{homeTeam:'A',awayTeam:'B',market:'TOTALS',selection:'Over 2.5'}}
  }),env);
  assert.equal(response.status,409);
  const body=await response.json();
  assert.equal(body.error,'PENDING_HUMAN_REVIEW_REQUIRED');
});
