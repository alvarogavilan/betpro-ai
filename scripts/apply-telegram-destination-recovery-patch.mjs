import fs from 'node:fs';
function replaceOnce(path,from,to){let s=fs.readFileSync(path,'utf8');if(s.includes(to))return false;if(!s.includes(from))throw new Error(`anchor missing ${path}`);s=s.replace(from,to);fs.writeFileSync(path,s);return true;}

replaceOnce('src/operations/live-telegram-fanout.js',
"async function ensureDailyPickNumber(env={},record={},at=Date.now()){\n  const existing=number(record?.pickNumber);",
"async function bootstrapDailyPickNumbers(env={},day=''){\n  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return;\n  const counterKey=`betpro:picks:daily-counter:${day}`;if((number(await env.LIVE_KV.get(counterKey))||0)>0)return;\n  const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000}),rows=[];\n  for(const item of listed?.keys||[]){if(item.name.endsWith(':latest'))continue;try{const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;const r=JSON.parse(raw),created=Date.parse(r.createdAt||r.approvedAt||r.observedAt||'');if(!Number.isFinite(created)||madridDay(created)!==day)continue;const fanout=[...(r?.delivery?.publicFanout||[]),...(r?.publicationDelivery?.telegram||[])];const publicTelegram=fanout.some(x=>x?.ok===true&&!x?.skipped);const publicX=Boolean(r?.xPostId||r?.publication?.xPostId||r?.publicationDelivery?.x?.postId||r?.x?.postId);if(publicTelegram||publicX)rows.push({key:item.name,record:r,created});}catch{}}\n  rows.sort((a,b)=>a.created-b.created);let index=0;for(const row of rows){index+=1;const rid=text(row.record.recordId);if(!rid)continue;await env.LIVE_KV.put(`betpro:picks:daily-number:${day}:${safeKey(rid)}`,String(index),{expirationTtl:172800});if(!(number(row.record.pickNumber)>0))await env.LIVE_KV.put(row.key,JSON.stringify({...row.record,pickNumber:index,pickDay:day}));}\n  if(index>0)await env.LIVE_KV.put(counterKey,String(index),{expirationTtl:172800});\n}\n\nasync function ensureDailyPickNumber(env={},record={},at=Date.now()){\n  const existing=number(record?.pickNumber);"
);
replaceOnce('src/operations/live-telegram-fanout.js',
"  const day=madridDay(at),mapKey=`betpro:picks:daily-number:${day}:${safeKey(recordId)}`,saved=number(await env.LIVE_KV.get(mapKey));",
"  const day=madridDay(at);await bootstrapDailyPickNumbers(env,day);const mapKey=`betpro:picks:daily-number:${day}:${safeKey(recordId)}`,saved=number(await env.LIVE_KV.get(mapKey));"
);

replaceOnce('src/operations/live-telegram-fanout.js',
"export function resolvePublicTelegramDestination(env={},channel=''){\n  const chat=publicTelegramChat(env,channel);",
"async function recoverPublicTelegramChat(env={},channel=''){\n  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get)return null;\n  try{const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000});for(const item of (listed?.keys||[]).reverse()){if(item.name.endsWith(':latest'))continue;const raw=await env.LIVE_KV.get(item.name);if(!raw)continue;let record;try{record=JSON.parse(raw);}catch{continue;}const pools=[record?.delivery?.publicFanout,record?.telegram?.publicFanout,record?.telegram?.deliveries,record?.publicationDelivery?.telegram];for(const entry of pools.flatMap(v=>Array.isArray(v)?v:[])){if(entry?.ok===true&&!entry?.skipped&&text(entry.channel).toLowerCase()===channel&&text(entry.chatId))return{text(entry),chatId:text(entry.chatId),chatIdSource:'HISTORICAL_SHADOW_DELIVERY_RECEIPT'};}}}catch{}return null;\n}\n\nexport function resolvePublicTelegramDestination(env={},channel=''){\n  const chat=publicTelegramChat(env,channel);"
);
// fix accidental object shorthand fragment from the inserted helper if needed
let fan=fs.readFileSync('src/operations/live-telegram-fanout.js','utf8');fan=fan.replace("return{text(entry),chatId:text(entry.chatId),chatIdSource:'HISTORICAL_SHADOW_DELIVERY_RECEIPT'};","return{ok:true,channel,chatId:text(entry.chatId),chatIdSource:'HISTORICAL_SHADOW_DELIVERY_RECEIPT'};");fs.writeFileSync('src/operations/live-telegram-fanout.js',fan);

replaceOnce('src/operations/live-telegram-fanout.js',
"    const destination=resolvePublicTelegramDestination(env,channel);\n    if(!destination.ok){",
"    let destination=resolvePublicTelegramDestination(env,channel);\n    if(!destination.ok&&destination.reason!== 'TELEGRAM_BOT_TOKEN_REQUIRED'){const recovered=await recoverPublicTelegramChat(env,channel);if(recovered){const credentials=telegramTokenCandidates(env,channel);destination=credentials.length?{...recovered,credentials,tokenSources:credentials.map(x=>x.source)}:{...recovered,ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED',credentials:[]};}}\n    if(!destination.ok){"
);

replaceOnce('src/operations/approved-pick-delivery-admin.js',
"  for(const channel of ['free','premium']){\n    const resolved=resolvePublicTelegramDestination(env,channel);\n    if(!resolved.ok)blockers.push(resolved.reason||`${channel.toUpperCase()}_TELEGRAM_DESTINATION_REQUIRED`);\n  }",
"  // Public destinations are resolved by the fanout itself. It can recover canonical chat IDs\n  // from prior successful Shadow delivery receipts when Cloudflare keeps legacy variable names.\n  // Do not pre-block here; the fanout remains fail-closed and returns an explicit delivery error."
);

console.log('DESTINATION_RECOVERY_PATCH_OK');
