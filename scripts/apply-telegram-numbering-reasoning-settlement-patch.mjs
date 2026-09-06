import fs from 'node:fs';

function replaceOnce(path, from, to){
  let src=fs.readFileSync(path,'utf8');
  if(src.includes(to)) return false;
  if(!src.includes(from)) throw new Error(`anchor not found in ${path}`);
  src=src.replace(from,to);
  fs.writeFileSync(path,src);
  return true;
}

// 1) Public Telegram: accept the legacy channel/group variable names that production already uses.
replaceOnce('src/operations/live-telegram-fanout.js',
"    'BETPRO_TELEGRAM_FREE_CHANNEL_ID',\n    'BETPRO_FREE_CHANNEL_ID'",
"    'BETPRO_TELEGRAM_FREE_CHANNEL_ID',\n    'BETPRO_FREE_CHANNEL_ID',\n    'TELEGRAM_FREE_CHANNEL_ID'"
);
replaceOnce('src/operations/live-telegram-fanout.js',
"    'BETPRO_TELEGRAM_PREMIUM_CHANNEL_ID',\n    'BETPRO_PREMIUM_CHANNEL_ID'",
"    'BETPRO_TELEGRAM_PREMIUM_CHANNEL_ID',\n    'BETPRO_PREMIUM_CHANNEL_ID',\n    'BETPRO_TELEGRAM_PRIVATE_GROUP_ID',\n    'BETPRO_TELEGRAM_PRIVATE_CHANNEL_ID',\n    'TELEGRAM_PRIVATE_GROUP_ID',\n    'TELEGRAM_PRIVATE_CHANNEL_ID'"
);

// 2) Daily pick numbering, persisted in KV and canonical Shadow record.
replaceOnce('src/operations/live-telegram-fanout.js',
"function madridDay(value=Date.now()){\n  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));\n  const part=type=>parts.find(item=>item.type===type)?.value||'';\n  return `${part('year')}-${part('month')}-${part('day')}`;\n}\n",
"function madridDay(value=Date.now()){\n  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));\n  const part=type=>parts.find(item=>item.type===type)?.value||'';\n  return `${part('year')}-${part('month')}-${part('day')}`;\n}\n\nasync function ensureDailyPickNumber(env={},record={},at=Date.now()){\n  const existing=number(record?.pickNumber);\n  if(existing!==null&&existing>0)return existing;\n  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return null;\n  const recordId=text(record?.recordId||record?.fixtureId);\n  if(!recordId)return null;\n  const day=madridDay(at),mapKey=`betpro:picks:daily-number:${day}:${safeKey(recordId)}`,saved=number(await env.LIVE_KV.get(mapKey));\n  if(saved!==null&&saved>0)return saved;\n  const counterKey=`betpro:picks:daily-counter:${day}`,current=Math.max(0,number(await env.LIVE_KV.get(counterKey))||0),next=current+1;\n  await env.LIVE_KV.put(counterKey,String(next),{expirationTtl:172800});\n  await env.LIVE_KV.put(mapKey,String(next),{expirationTtl:172800});\n  if(record?.recordId){\n    const shadowKey=`betpro:shadow:picks:${record.recordId}`;\n    try{const raw=await env.LIVE_KV.get(shadowKey);if(raw){const canonical=JSON.parse(raw);if(!(number(canonical?.pickNumber)>0))await env.LIVE_KV.put(shadowKey,JSON.stringify({...canonical,pickNumber:next,pickDay:day}));}}catch{}\n  }\n  return next;\n}\n"
);
replaceOnce('src/operations/live-telegram-fanout.js',
"  const fetchImpl=options.fetchImpl||fetch;\n  const rendered=text(message)||buildApprovedTelegramMessage(record,publication);",
"  const fetchImpl=options.fetchImpl||fetch;\n  const pickNumber=await ensureDailyPickNumber(env,record,options.at??Date.now());\n  const baseRendered=text(message)||buildApprovedTelegramMessage({...record,pickNumber},{...publication,pickNumber});\n  const rendered=pickNumber?`📌 <b>PICK #${pickNumber} DEL DÍA</b>\\n\\n${baseRendered}`:baseRendered;"
);

// 3) Private/public dossier: use the real DATA_BACKED strengths instead of showing only generic form data.
replaceOnce('src/operations/private-telegram-pick-admin.js',
"function keyEvidence(pub={}){ const sporting=pub.evidence?.sporting||pub.evidence?.statistical||{},rows=[];",
"function keyEvidence(pub={}){ const sporting=pub.evidence?.sporting||pub.evidence?.statistical||{},rows=[]; const strengths=Array.isArray(pub.evidence?.strengths)?pub.evidence.strengths:Array.isArray(pub.strengths)?pub.strengths:[]; for(const item of strengths.slice(0,4))rows.push(compact(sanitize(item),260));"
);

// 4) Settlement must resolve the same public Telegram aliases and reply to the original messageId.
replaceOnce('src/operations/automatic-shadow-settlement.js',
"import { normalizeTelegramDestinations, telegramTokenCandidates } from './live-telegram-fanout.js';",
"import { normalizeTelegramDestinations, telegramTokenCandidates, publicTelegramChat } from './live-telegram-fanout.js';"
);
replaceOnce('src/operations/automatic-shadow-settlement.js',
"  const chatIds={free:clean(env.BETPRO_TELEGRAM_FREE_CHAT_ID),premium:clean(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID)};\n  const fetchImpl=options.fetchImpl||fetch,message=settlementMessage(record,resolved),results=[];\n  for(const channel of destinations){\n    const original=originalTelegramDelivery(record,channel),chatId=clean(original?.chatId||chatIds[channel]),key=`betpro:telegram:settlement-published:${channel}:${clean(record.recordId)}`;",
"  const fetchImpl=options.fetchImpl||fetch,message=settlementMessage(record,resolved),results=[];\n  for(const channel of destinations){\n    const original=originalTelegramDelivery(record,channel),resolvedChat=publicTelegramChat(env,channel),chatId=clean(original?.chatId||resolvedChat?.chatId),key=`betpro:telegram:settlement-published:${channel}:${clean(record.recordId)}`;"
);
replaceOnce('src/operations/automatic-shadow-settlement.js',
"    `${presentation.icon} <b>BETPRO AI — ${presentation.label}</b>`,'',",
"    `${presentation.icon} <b>BETPRO AI — ${presentation.label}</b>`,record.pickNumber?`📌 <b>PICK #${escapeHtml(record.pickNumber)} DEL DÍA</b>`:null,'',"
);
replaceOnce('src/operations/automatic-shadow-settlement.js',
"  let content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI`,`⚽ ${score}`,`🎯 ${pick}`,`🧾 ${reason}`,closing,tags].join('\\n');",
"  let content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI${record.pickNumber?` · PICK #${record.pickNumber}`:''}`,`⚽ ${score}`,`🎯 ${pick}`,`🧾 ${reason}`,closing,tags].join('\\n');"
);
replaceOnce('src/operations/automatic-shadow-settlement.js',
"  content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI`,`⚽ ${score}`,`🎯 ${pick}`,`🧾 ${compactReason}`,tags].join('\\n');",
"  content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI${record.pickNumber?` · PICK #${record.pickNumber}`:''}`,`⚽ ${score}`,`🎯 ${pick}`,`🧾 ${compactReason}`,tags].join('\\n');"
);

console.log('PATCH_OK');
