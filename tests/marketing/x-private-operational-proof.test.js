import test from 'node:test';
import assert from 'node:assert/strict';
import {
  X_TELEGRAM_STATUS_KEY,
  buildXOperationalTelegramMessage,
  notifyXOperationalStatus,
  runScheduledXMarketing,
  xOperationalSignature,
} from '../../src/operations/x-marketing-admin.js';

class MemoryKV {
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function blockedStatus(){
  return {
    automaticPublishing:{enabled:true,ready:false,blockers:['X_OAUTH_CREDENTIALS_INCOMPLETE']},
    oauthConfigured:false,
    queue:{depth:0,scheduledFuture:0,failed:0},
    lastAutomaticPublication:{verified:false,postId:null,totalPublished:0},
  };
}
function readyStatus(){
  return {
    automaticPublishing:{enabled:true,ready:true,blockers:[]},
    oauthConfigured:true,
    queue:{depth:1,scheduledFuture:1,failed:0},
    lastAutomaticPublication:{verified:false,postId:null,totalPublished:0},
  };
}
function publishedStatus(){
  return {
    automaticPublishing:{enabled:true,ready:true,blockers:[]},
    oauthConfigured:true,
    queue:{depth:2,scheduledFuture:0,failed:0},
    lastAutomaticPublication:{verified:true,postId:'1899999999999999999',totalPublished:2,publishedAt:'2026-07-21T09:00:00.000Z'},
  };
}
function telegramResponse(messageId=101,chatId=-100777){return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:messageId,chat:{id:chatId}}})};}

test('private X operations message states OAuth blocker without exposing credential names or values',()=>{
  const message=buildXOperationalTelegramMessage(blockedStatus());
  assert.match(message,/OAuth de X: incompleto/);
  assert.match(message,/No se ha publicado ningún post/);
  assert.doesNotMatch(message,/CONSUMER_KEY|ACCESS_TOKEN|secret|token=/i);
});

test('ready and published messages clearly distinguish readiness from real provider proof',()=>{
  const ready=buildXOperationalTelegramMessage(readyStatus());
  assert.match(ready,/X AUTOMÁTICO LISTO/);
  assert.match(ready,/siguiente ventana gobernada/);
  assert.doesNotMatch(ready,/X PUBLICADO/);
  const published=buildXOperationalTelegramMessage(publishedStatus());
  assert.match(published,/X PUBLICADO/);
  assert.match(published,/1899999999999999999/);
  assert.match(published,/Publicaciones automáticas verificadas: 2/);
  assert.match(published,/Picks automáticos: NO/);
});

test('operational signature changes only when readiness, blockers, failures or publication proof changes',()=>{
  assert.equal(xOperationalSignature(readyStatus()),xOperationalSignature({...readyStatus(),queue:{...readyStatus().queue,depth:99}}));
  assert.notEqual(xOperationalSignature(readyStatus()),xOperationalSignature(blockedStatus()));
  assert.notEqual(xOperationalSignature(readyStatus()),xOperationalSignature(publishedStatus()));
});

test('private Telegram X status is sent once and deduplicated until state changes',async()=>{
  const store=new MemoryKV(),calls=[];
  const env={LIVE_KV:store,BETPRO_ALERT_BOT_TOKEN:'telegram-secret',BETPRO_ALERT_CHAT_ID:'-100777'};
  const fetchImpl=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return telegramResponse();};
  const first=await notifyXOperationalStatus(env,blockedStatus(),{fetchImpl,nowMs:Date.parse('2026-07-21T09:00:00.000Z')});
  assert.equal(first.ok,true);
  assert.equal(first.notified,true);
  assert.equal(first.messageId,101);
  assert.equal(first.chatId,'-100777');
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/api\.telegram\.org\/bottelegram-secret\/sendMessage/);
  assert.equal(calls[0].body.chat_id,'-100777');
  const stored=JSON.parse(await store.get(X_TELEGRAM_STATUS_KEY));
  assert.equal(stored.messageId,101);
  assert.equal(stored.chatId,'-100777');
  assert.equal(stored.oauthConfigured,false);

  const duplicate=await notifyXOperationalStatus(env,blockedStatus(),{fetchImpl,nowMs:Date.parse('2026-07-21T09:15:00.000Z')});
  assert.equal(duplicate.notified,false);
  assert.equal(duplicate.idempotent,true);
  assert.equal(calls.length,1);

  const changed=await notifyXOperationalStatus(env,readyStatus(),{fetchImpl,nowMs:Date.parse('2026-07-21T09:30:00.000Z')});
  assert.equal(changed.notified,true);
  assert.equal(calls.length,2);
});

test('scheduled X runner reports incomplete OAuth to private Telegram without touching X API',async()=>{
  const store=new MemoryKV(),calls=[];
  const env={
    LIVE_KV:store,
    BETPRO_X_MARKETING_QUEUE_ENABLED:'true',
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',
    BETPRO_ALERT_BOT_TOKEN:'telegram-secret',
    BETPRO_ALERT_CHAT_ID:'-100777',
  };
  const fetchImpl=async(url,options)=>{calls.push(url);assert.match(url,/api\.telegram\.org/);return telegramResponse(202,-100777);};
  const result=await runScheduledXMarketing(env,{fetchImpl,nowMs:Date.parse('2026-07-21T09:00:00.000Z'),now:'2026-07-21T09:00:00.000Z'});
  assert.equal(result.skipped,'x_oauth_credentials_incomplete');
  assert.equal(result.operationalNotification.notified,true);
  assert.equal(result.operationalNotification.messageReceiptPresent,true);
  assert.equal(result.operationalNotification.chatReceiptPresent,true);
  assert.equal(calls.length,1);
});
