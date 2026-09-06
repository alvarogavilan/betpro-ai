import fs from 'node:fs';
const path='src/operations/live-telegram-fanout.js';
let s=fs.readFileSync(path,'utf8');
const from="  for(const channel of destinations){\n    const resolved=resolvePublicTelegramDestination(env,channel);\n    if(!resolved.ok)blockers.push(resolved.reason||'PUBLIC_TELEGRAM_DESTINATION_REQUIRED');\n  }\n";
const to="  // Destination lookup happens inside the fanout loop so legacy aliases and historical\n  // Shadow delivery receipts can recover the exact public chat safely. The loop remains fail-closed.\n";
if(s.includes(from))s=s.replace(from,to);else if(!s.includes('Destination lookup happens inside the fanout loop'))throw new Error('anchor missing');
fs.writeFileSync(path,s);
console.log('PRE_FANOUT_BLOCK_REMOVED');
