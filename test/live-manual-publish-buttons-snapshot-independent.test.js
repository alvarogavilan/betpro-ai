const assert=require('node:assert/strict');
const {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {spawnSync}=require('node:child_process');

const root=mkdtempSync(join(tmpdir(),'betpro-live-buttons-'));
const make=(p)=>mkdirSync(join(root,p),{recursive:true});
try{
  make('src/runtime');make('src/operations');make('src/marketing');make('src/intelligence');make('src/ingestion');
  writeFileSync(join(root,'package.json'),JSON.stringify({type:'module'}));
  writeFileSync(join(root,'src/runtime/live-candidate-manual-publish.js'),readFileSync('src/runtime/live-candidate-manual-publish.js','utf8'));
  writeFileSync(join(root,'src/runtime/live-candidate-preview-page.js'),"export const SNAPSHOT_KEY='snapshot';\nexport function summarizeLiveCandidateSnapshot(snapshot){return snapshot?.current||{visible:false};}\n");
  writeFileSync(join(root,'src/operations/private-review-telegram-sender.js'),"export function privateReviewTelegramCredentialPairs(env={}){return env.PRIVATE_TOKEN&&env.PRIVATE_CHAT?[{token:env.PRIVATE_TOKEN,chatId:env.PRIVATE_CHAT}]:[];}\n");
  writeFileSync(join(root,'src/operations/live-telegram-fanout.js'),"export function telegramTokenCandidates(env={}){return env.PUBLIC_TOKEN?[{token:env.PUBLIC_TOKEN,source:'test'}]:[];}\nexport function resolvePublicTelegramDestination(env={},channel=''){const chatId=channel==='premium'?env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID:channel==='free'?env.BETPRO_TELEGRAM_FREE_CHAT_ID:null;const credentials=telegramTokenCandidates(env);const tokenSources=credentials.map(c=>c.source);if(!chatId)return{ok:false,reason:'TELEGRAM_CHAT_ID_REQUIRED',chatIdSource:null,tokenSources};if(!credentials.length)return{ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED',chatId,chatIdSource:channel,tokenSources};return{ok:true,chatId,chatIdSource:channel,credentials,tokenSources};}\n");
  writeFileSync(join(root,'src/marketing/x-controlled-publisher.js'),"export async function publishApprovedXPost(){return{ok:true,channel:'X',postId:'x123',externalEffectsExecuted:true};}\n");
  writeFileSync(join(root,'src/marketing/x-publish-idempotency.js'),"export async function readXPublicationLock(){return null;}\nexport async function writeXPublicationLock(){return true;}\n");
  writeFileSync(join(root,'src/runtime/live-candidate-pre-send-revalidation.js'),"export async function revalidateLiveFixtureBeforeTelegram(){return{ok:false,aligned:false,reason:'UNSTUBBED'};}\n");
  writeFileSync(join(root,'src/intelligence/bet365-live-quote-normalizer.js'),"export default {candidateMarket:v=>v.market,canonicalSelection:v=>v,canonicalPeriod:v=>v||'live',normalizeBet365LiveQuotes:()=>[]};\n");
  writeFileSync(join(root,'src/ingestion/odds-api-io-bet365-live-adapter.js'),"export default {fetchLiveCatalog:async()=>({events:[]}),matchLiveEvent:()=>({matched:false,reason:'NOT_FOUND'}),readCooldown:async()=>null};\n");
  const runner=`
import assert from 'node:assert/strict';
import {buildManualPublishKeyboard,handleManualLivePublishCallback,manualCandidateKey,destinations,buildInstantCurrent} from './src/runtime/live-candidate-manual-publish.js';
class KV{constructor(){this.m=new Map()}async get(k){return this.m.get(k)??null}async put(k,v){this.m.set(k,v)}}
const env={BETPRO_ADMIN_TOKEN:'secret',PRIVATE_TOKEN:'private',PRIVATE_CHAT:'ceo',PUBLIC_TOKEN:'public',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium',LIVE_KV:new KV()};
const stored={visible:true,fixtureId:'f1',homeTeam:'Home',awayTeam:'Away',market:'first_half_total_goals_live',selection:'over',line:0.5,period:'first_half',scoreline:'0-0',minute:12,modelProbability:.70,bet365:{verified:true,price:1.80,ageSeconds:4,timestamp:new Date().toISOString()}};
const fixtureRevalidator=async()=>({ok:true,aligned:true,minute:13,scoreline:'0-0',status:'1H',checkedAt:new Date().toISOString()});
const bet365Revalidator=async()=>({ok:true,eventId:'evt1',price:1.80,timestamp:new Date().toISOString(),ageSeconds:1,impliedProbability:1/1.8,edge:.70-(1/1.8),expectedValue:(.70*1.8)-1,fairOdds:1/.70,checkedAt:new Date().toISOString(),eventResolutionSource:'live_catalog_recovery'});
const rotated={current:{visible:true,fixtureId:'other',market:'corners_live',selection:'over',line:7.5,period:'live'}};
const direct=await buildInstantCurrent(env,rotated,stored,{fixtureRevalidator,bet365Revalidator});
assert.equal(direct.ok,true);assert.equal(direct.snapshotIndependent,true);assert.equal(direct.current.fixtureId,'f1');
assert.deepEqual(destinations('p'),['premium']);assert.deepEqual(destinations('g'),['free']);assert.deepEqual(destinations('x'),['x']);assert.deepEqual(destinations('a'),['free','premium','x']);
const fetchImpl=async()=>new Response(JSON.stringify({ok:true,result:{message_id:101,chat:{id:'dest'}}}),{status:200,headers:{'content-type':'application/json'}});
for(const action of ['p','g','x','a','r','d']){
  const id='id-'+action;env.LIVE_KV.m.set(manualCandidateKey(id),JSON.stringify(stored));env.LIVE_KV.m.set('snapshot',JSON.stringify(rotated));
  const keyboard=await buildManualPublishKeyboard('secret',id),buttons=keyboard.inline_keyboard.flat(),button=buttons.find(b=>b.callback_data.startsWith('ceopub:'+action+':'));assert.ok(button);
  const req=new Request('https://example.test/api/telegram/pick-review-webhook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({callback_query:{id:'q-'+action,data:button.callback_data,from:{id:'u'},message:{message_id:7,chat:{id:'ceo'}}}})});
  const response=await handleManualLivePublishCallback(req,env,{fetchImpl,fixtureRevalidator,bet365Revalidator}),body=await response.json();assert.equal(response.status,200,action+': '+JSON.stringify(body));assert.equal(body.ok,true,action);
}
console.log('ok - all six CEO buttons survive rotated LIVE snapshot');
`;
  writeFileSync(join(root,'runner.mjs'),runner);
  // Plain node, not `node --test`: this file already runs under `--test` (both
  // directly and via scripts/run-tests-isolated.mjs), and Node >=22.x detects the
  // nested --test invocation as recursive and silently skips it (exit 0, empty
  // stdout) instead of running runner.mjs. runner.mjs has no node:test test()
  // blocks of its own -- it's a plain assert-driven script -- so running it
  // without --test is equivalent and avoids the recursion guard entirely.
  const result=spawnSync(process.execPath,[join(root,'runner.mjs')],{encoding:'utf8',maxBuffer:5*1024*1024});
  assert.equal(result.status,0,`${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout,/all six CEO buttons survive rotated LIVE snapshot/);
  console.log('ok');
}finally{rmSync(root,{recursive:true,force:true});}
