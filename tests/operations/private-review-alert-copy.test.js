import test from 'node:test';
import assert from 'node:assert/strict';
import {sendValidatedPickAlertCopy,ALERT_COPY_KEY_PREFIX} from '../../src/operations/private-review-telegram-sender.js';

function kv(){const store=new Map();return{store,async get(key){return store.get(key)??null;},async put(key,value){store.set(key,String(value));}};}
const record={recordId:'pick-123',market:'match_winner',selection:'home',odds:2.15,publication:{homeTeam:'Real Betis',awayTeam:'Villarreal',market:'Resultado final',selection:'Betis',odds:2.15}};

test('validated private-review pick is copied once to technical alert Telegram without approval controls',async()=>{
  const LIVE_KV=kv(),requests=[];
  const fetchImpl=async(url,options)=>{requests.push({url:String(url),body:JSON.parse(options.body)});return new Response(JSON.stringify({ok:true,result:{message_id:77,chat:{id:-123}}}),{status:200,headers:{'content-type':'application/json'}});};
  const env={BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'-123',LIVE_KV};
  const privateCredentials={token:'private-token',chatId:'456'};
  const first=await sendValidatedPickAlertCopy(env,record,'shadow-key',privateCredentials,{fetchImpl});
  assert.equal(first.ok,true);assert.equal(first.messageId,77);assert.equal(requests.length,1);
  assert.match(requests[0].body.text,/PICK VALIDADO EN REVISIÓN/);assert.match(requests[0].body.text,/Real Betis/);assert.match(requests[0].body.text,/2\.15/);
  assert.equal(requests[0].body.reply_markup,undefined);
  assert.ok(await LIVE_KV.get(`${ALERT_COPY_KEY_PREFIX}pick-123`));
  const second=await sendValidatedPickAlertCopy(env,record,'shadow-key',privateCredentials,{fetchImpl});
  assert.equal(second.ok,true);assert.equal(second.duplicate,true);assert.equal(requests.length,1);
});

test('alert copy is skipped when technical alert destination is the same private-review destination',async()=>{
  let calls=0;const fetchImpl=async()=>{calls+=1;throw new Error('must not send');};
  const env={BETPRO_ALERT_BOT_TOKEN:'same-token',BETPRO_ALERT_CHAT_ID:'same-chat',LIVE_KV:kv()};
  const result=await sendValidatedPickAlertCopy(env,record,'shadow-key',{token:'same-token',chatId:'same-chat'},{fetchImpl});
  assert.equal(result.ok,true);assert.equal(result.skipped,true);assert.equal(result.reason,'ALERT_DESTINATION_EQUALS_PRIVATE_REVIEW');assert.equal(calls,0);
});

test('alert copy is optional and never blocks private review when alert credentials are absent',async()=>{
  const result=await sendValidatedPickAlertCopy({LIVE_KV:kv()},record,'shadow-key',{token:'private',chatId:'456'},{fetchImpl:async()=>{throw new Error('must not send');}});
  assert.equal(result.ok,true);assert.equal(result.skipped,true);assert.equal(result.reason,'ALERT_DESTINATION_NOT_CONFIGURED');
});
