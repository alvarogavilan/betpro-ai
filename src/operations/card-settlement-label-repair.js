import {telegramTokenCandidates,publicTelegramChat,recoverPublicTelegramChat} from './live-telegram-fanout.js';

const PREFIX='betpro:shadow:picks:';
const STATUS_KEY='operations:card-settlement-label-repair:last:v1';
const text=v=>String(v??'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const esc=v=>text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function isCardRecord(r={}){const p=r.publication||{};return /card|tarjet/.test(`${text(r.market||p.market)} ${text(r.selection||p.selection)}`.toLowerCase());}
function successfulTelegram(r={}){const pools=[r?.delivery?.publicFanout,r?.telegram?.publicFanout,r?.telegram?.deliveries,r?.publicationDelivery?.telegram];return pools.flatMap(v=>Array.isArray(v)?v:[]).filter(x=>x?.ok===true&&!x?.skipped);}
function premiumOriginal(r={}){return successfulTelegram(r).find(x=>text(x.channel).toLowerCase()==='premium'&&x.messageId!==undefined&&x.messageId!==null)||null;}
function correctedMessage(r={}){const p=r.publication||{},s=r.settlement||{},odds=num(r.odds??p.odds),score=s.score||s.officialResult||{},cards=num(s?.cardCounts?.total),line=p.line??r.line,selection=text(p.selection||r.selection||'over').toLowerCase();const sel=/over|más|mas/.test(selection)?`Más de ${line} tarjetas`:/under|menos/.test(selection)?`Menos de ${line} tarjetas`:`${text(p.selection||r.selection)} ${line??''}`.trim();const outcome=text(s.outcome).toUpperCase(),icon=outcome==='WON'?'🟢':outcome==='LOST'?'🔴':'🟡',label=outcome==='WON'?'GANADA':outcome==='LOST'?'PERDIDA':outcome;return [
 `${icon} <b>BETPRO AI — ${label}</b>`,r.pickNumber?`📌 <b>PICK #${esc(r.pickNumber)} DEL DÍA</b>`:null,'',
 `⚽ <b>${esc(p.homeTeam||r.homeTeam||'Local')} ${esc(score.home??'?')} - ${esc(score.away??'?')} ${esc(p.awayTeam||r.awayTeam||'Visitante')}</b>`,'',
 `🎯 <b>Pick original:</b> ${esc(sel)} · Total de tarjetas`,
 odds?`💰 <b>Cuota Bet365 publicada:</b> ${esc(odds.toFixed(2))}`:null,'',
 `🧾 <b>Veredicto:</b> ${cards!==null?`${esc(cards)} tarjetas computables verificadas frente a la línea ${esc(line)}.`:esc(s.reason||s.explanation||'Resultado verificado.')}`,'',
 `✅ <b>Resultado verificado y registrado automáticamente.</b>`
 ].filter(x=>x!==null).join('\n');}
async function edit(fetchImpl,token,chatId,messageId,message){const res=await fetchImpl(`https://api.telegram.org/bot${token}/editMessageText`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,message_id:messageId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});let body={};try{body=await res.json();}catch{}return res.ok&&body?.ok===true?{ok:true,messageId,chatId}:{ok:false,status:res.status,error:text(body?.description)||'TELEGRAM_EDIT_FAILED'};}
async function repairOne(env,r,options={}){const kv=store(env),orig=premiumOriginal(r),settleKey=`betpro:telegram:settlement-published:premium:${r.recordId}`,finalKey=`betpro:final-result:telegram:premium:${r.recordId}`;let receipt=null;for(const key of [settleKey,finalKey]){try{const raw=await kv.get(key);if(raw){receipt=JSON.parse(raw);if(receipt?.messageId)break;}}catch{}}
 const configured=publicTelegramChat(env,'premium'),recovered=!receipt?.chatId&&!orig?.chatId&&!configured?.chatId?await recoverPublicTelegramChat(env,'premium'):null,chatId=text(receipt?.chatId||orig?.chatId||configured?.chatId||recovered?.chatId),messageId=receipt?.messageId??null;if(!chatId||messageId===null)return{ok:false,recordId:r.recordId,reason:'SETTLEMENT_MESSAGE_RECEIPT_REQUIRED'};const creds=telegramTokenCandidates(env,'premium');if(!creds.length)return{ok:false,recordId:r.recordId,reason:'TELEGRAM_BOT_TOKEN_REQUIRED'};let last=null;for(const c of creds){last=await edit(options.fetchImpl||fetch,c.token,chatId,messageId,correctedMessage(r));if(last.ok)return{ok:true,recordId:r.recordId,chatId,messageId,tokenSource:c.source,edited:true};}return{ok:false,recordId:r.recordId,error:last?.error||'TELEGRAM_EDIT_FAILED',status:last?.status??null};}
export async function runCardSettlementLabelRepair(env={},options={}){const kv=store(env);if(!kv?.list||!kv?.get||!kv?.put)return{ok:false,reason:'LIVE_KV_REQUIRED'};const listed=await kv.list({prefix:PREFIX,limit:1000}),rows=[];for(const item of listed?.keys||[]){if(item.name.endsWith(':latest'))continue;try{const raw=await kv.get(item.name);if(!raw)continue;const r=JSON.parse(raw);if(r?.settlement?.settled===true&&isCardRecord(r))rows.push(r);}catch{}}
 const results=[];for(const r of rows.slice(0,Math.max(1,Math.min(25,Number(options.limit)||10))))results.push(await repairOne(env,r,options).catch(e=>({ok:false,recordId:r.recordId,error:text(e?.message||e)})));const report={ok:results.every(x=>x.ok===true),at:new Date().toISOString(),candidates:rows.length,results};await kv.put(STATUS_KEY,JSON.stringify(report),{expirationTtl:60*60*24*7});return report;}
export{STATUS_KEY,repairOne,correctedMessage};
export default{runCardSettlementLabelRepair};
