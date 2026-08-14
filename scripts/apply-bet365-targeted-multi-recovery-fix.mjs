import fs from 'node:fs';

const adapterPath='src/ingestion/odds-api-io-bet365-adapter.js';
let s=fs.readFileSync(adapterPath,'utf8');
const old=`  const events = [];
  for (const event of targeted) {
    const oddsPayload = await fetchJson(apiUrl('/odds', { apiKey, eventId:event.id, bookmakers:'Bet365' }), fetchImpl);
    const odds = normalizeBet365Markets(event, oddsPayload, nowMs);
    if (odds.length) events.push({ ...event, odds });
  }
  return { source:'odds-api-io-bet365', fetchedAt:nowIso(nowMs), events, discovery:{catalogSize:catalog.length,targetedEvents:targeted.length,requestedEvents:targeted.length,candidatesInputCount:Array.isArray(candidatesInput)?candidatesInput.length:null} };
`;
const next=`  // 2026-08-15 production fix: run 31849326026 still hit Cloudflare 503 after #1058.
  // Targeting was correct, but this path still serialized one /odds round-trip per matched
  // fixture. Use the existing /odds/multi contract in chunks of MAX_MULTI_EVENT_IDS=10.
  // This preserves every targeted fixture and every pick gate while reducing external
  // round-trips by up to 10x. Provider 429/403 handling remains authoritative upstream.
  const events = [];
  let batchRequests = 0;
  for (let index=0; index<targeted.length; index+=MAX_MULTI_EVENT_IDS) {
    const batch=targeted.slice(index,index+MAX_MULTI_EVENT_IDS);
    const result=await fetchMultiEventConsensus(apiKey,batch,['Bet365'],fetchImpl);
    batchRequests+=result.requests.length;
    const byId=new Map(result.payload.map(item=>[clean(item?.id),item]).filter(([id])=>id));
    for (const event of batch) {
      const oddsPayload=byId.get(clean(event?.id));
      if (!oddsPayload) continue;
      const odds=normalizeBet365Markets(event,oddsPayload,nowMs);
      if (odds.length) events.push({ ...event, odds });
    }
  }
  return { source:'odds-api-io-bet365', fetchedAt:nowIso(nowMs), events, discovery:{catalogSize:catalog.length,targetedEvents:targeted.length,requestedEvents:targeted.length,batchRequests,candidatesInputCount:Array.isArray(candidatesInput)?candidatesInput.length:null} };
`;
if(!s.includes(old)) throw new Error('target fetchBet365PrematchFeed snippet not found');
fs.writeFileSync(adapterPath,s.replace(old,next));

const testPath='test/ingestion/odds-api-io-bet365-adapter.test.js';
let t=fs.readFileSync(testPath,'utf8');
t=t.replace("if (parsed.pathname === '/v3/odds') {\n        const fresh", "if (parsed.pathname === '/v3/odds/multi') {\n        const fresh");
t=t.replace("return response({ updatedAt: fresh, bookmakers: { Bet365: [{ name:'ML', updatedAt: fresh, odds: [{ home: 2.05, draw: 3.10, away: 3.30 }] }] } });", "return response([{ id:'evt-1', updatedAt: fresh, bookmakers: { Bet365: [{ name:'ML', updatedAt: fresh, odds: [{ home: 2.05, draw: 3.10, away: 3.30 }] }] } }]);");
t=t.replace("assert.equal(oddsApiIoCalls.filter(pathname => pathname === '/v3/odds').length, 1);", "assert.equal(oddsApiIoCalls.filter(pathname => pathname === '/v3/odds/multi').length, 1);");
t=t.replace("return response({ id:123, bookmakers:{ Bet365:[\n      { name:'ML', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ home:'2.00', draw:'3.20', away:'3.60' }] }\n    ] } });", "return response([{ id:'123', bookmakers:{ Bet365:[\n      { name:'ML', updatedAt:'2026-07-14T09:58:00.000Z', odds:[{ home:'2.00', draw:'3.20', away:'3.60' }] }\n    ] } }]);");
t=t.replace("const oddsRequests = urls.filter(url => url.includes('eventId='));\n  assert.equal(oddsRequests.length, 1);\n  assert.match(oddsRequests[0], /eventId=123/);", "const oddsRequests = urls.filter(url => url.includes('/odds/multi'));\n  assert.equal(oddsRequests.length, 1);\n  assert.match(oddsRequests[0], /eventIds=123/);");
t=t.replace("const oddsRequests = urls.filter(url => url.includes('eventId='));\n  assert.equal(oddsRequests.length, 2);", "const oddsRequests = urls.filter(url => url.includes('/odds/multi'));\n  assert.equal(oddsRequests.length, 1);");
fs.writeFileSync(testPath,t);
