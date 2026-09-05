const test=require('node:test');
const assert=require('node:assert/strict');

test('Worker-native PREMATCH status exposes safe selection EV and never candidate identity',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const status={
    at:'2026-09-05T21:07:12.000Z',lastRealPrematchRunAt:'2026-09-05T21:07:12.000Z',
    prematch:{
      attempted:true,lastRealRunAt:'2026-09-05T21:07:12.000Z',eventsReceived:21,opportunitiesAccepted:7,reviewsRequested:0,nearestBlocker:'NON_POSITIVE_EXPECTED_VALUE',
      expectedValueDecomposition:{byMarketSelection:[{
        family:'asian_handicap',selection:'away',line:0.25,period:'full_match',sampleSize:2,
        avgBetProProbabilityPct:56.2,avgBet365BreakEvenProbabilityPct:52.1,avgEdgePct:4.1,avgExpectedValuePct:6.4,positiveEvCount:1,
        eventId:'SECRET_EVENT',homeTeam:'SECRET_HOME',awayTeam:'SECRET_AWAY',odd:1.92
      }]}
    }
  };
  const rows=mod.positiveSelectionRows(status);
  assert.equal(rows.length,1);
  const message=mod.statusMessage(status);
  assert.match(message,/asian_handicap/);
  assert.match(message,/EV \+6.4%/);
  for(const forbidden of ['SECRET_EVENT','SECRET_HOME','SECRET_AWAY','1.92'])assert.equal(message.includes(forbidden),false);
});

test('notifies at most once per real PREMATCH run and uses private Telegram credentials',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const kv=new Map();
  const env={
    TELEGRAM_BOT_TOKEN:'fake-token',TELEGRAM_CHAT_ID:'12345',
    LIVE_KV:{async get(key){return kv.get(key)||null;},async put(key,value){kv.set(key,value);}}
  };
  const run='2026-09-05T21:07:12.000Z';
  const status={at:run,prematch:{attempted:true,lastRealRunAt:run,eventsReceived:4,opportunitiesAccepted:2,reviewsRequested:0,nearestBlocker:'NON_POSITIVE_EXPECTED_VALUE',expectedValueDecomposition:{byMarketSelection:[]}}};
  let sends=0;
  const fetchImpl=async(url,options)=>{sends+=1;assert.match(url,/api\.telegram\.org\/botfake-token\/sendMessage/);const body=JSON.parse(options.body);assert.equal(body.chat_id,'12345');return{ok:true,status:200,async json(){return{ok:true,result:{message_id:77,chat:{id:12345}}};}};};
  const first=await mod.notifyPickLaneOperationalStatus(env,status,{fetchImpl});
  const second=await mod.notifyPickLaneOperationalStatus(env,status,{fetchImpl});
  assert.equal(first.notified,true);
  assert.equal(first.privateDestination,true);
  assert.equal(first.messageReceiptPresent,true);
  assert.equal(second.notified,false);
  assert.equal(second.skipped,'PREMATCH_STATUS_ALREADY_NOTIFIED');
  assert.equal(sends,1);
});

test('does not send a stale PREMATCH snapshot from a later LIVE cycle',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const env={TELEGRAM_BOT_TOKEN:'fake-token',TELEGRAM_CHAT_ID:'12345',LIVE_KV:{async get(){return null;},async put(){throw new Error('must not persist');}}};
  const status={at:'2026-09-05T21:32:30.000Z',prematch:{attempted:true,lastRealRunAt:'2026-09-05T21:08:33.031Z',eventsReceived:28,opportunitiesAccepted:23,reviewsRequested:0,nearestBlocker:'MARKET_INCOMPLETE'}};
  let sends=0;
  const result=await mod.notifyPickLaneOperationalStatus(env,status,{fetchImpl:async()=>{sends+=1;throw new Error('must not send');}});
  assert.equal(result.ok,true);
  assert.equal(result.notified,false);
  assert.equal(result.skipped,'PREMATCH_STATUS_NOT_CURRENT_CYCLE');
  assert.equal(sends,0);
});

test('fails closed when only non-private alert credentials exist on a current PREMATCH run',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const run='2026-09-05T22:07:00.000Z';
  const env={BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'999',LIVE_KV:{async get(){return null;},async put(){throw new Error('must not persist');}}};
  const status={at:run,prematch:{lastRealRunAt:run}};
  const result=await mod.notifyPickLaneOperationalStatus(env,status,{fetchImpl:async()=>{throw new Error('must not send');}});
  assert.equal(result.ok,false);
  assert.equal(result.error,'PRIVATE_REVIEW_DESTINATION_REQUIRED');
  assert.equal(result.notified,false);
});

test('forensic summary ranks closest negative EV rows and remains identity-safe',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const run='2026-09-05T22:07:44.733Z';
  const status={at:'2026-09-05T22:25:00.000Z',prematch:{lastRealRunAt:run,opportunitiesAccepted:7,nearestBlocker:'NON_POSITIVE_EXPECTED_VALUE',expectedValueDecomposition:{byMarketSelection:[
    {family:'btts',selection:'yes',line:null,period:'full_match',sampleSize:4,avgBetProProbabilityPct:51.4,avgBet365BreakEvenProbabilityPct:52.1,avgEdgePct:-0.7,avgExpectedValuePct:-1.2,modelEvaluatedNonPositiveCount:4,eventId:'SECRET_1',homeTeam:'SECRET_HOME',awayTeam:'SECRET_AWAY',odd:1.91},
    {family:'asian_handicap',selection:'away',line:0.25,period:'full_match',sampleSize:3,avgBetProProbabilityPct:52.8,avgBet365BreakEvenProbabilityPct:53.0,avgEdgePct:-0.2,avgExpectedValuePct:-0.4,modelEvaluatedNonPositiveCount:3,eventId:'SECRET_2',odd:1.89}
  ]}}};
  const rows=mod.closestSelectionRows(status,12);
  assert.equal(rows.length,2);
  assert.equal(rows[0].family,'asian_handicap');
  const message=mod.forensicStatusMessage(status);
  assert.match(message,/FORENSE PREMATCH/);
  assert.match(message,/EV -0.4%/);
  assert.ok(message.indexOf('asian_handicap')<message.indexOf('btts'));
  for(const forbidden of ['SECRET_1','SECRET_2','SECRET_HOME','SECRET_AWAY','1.91','1.89'])assert.equal(message.includes(forbidden),false);
});

test('forensic summary sends latest persisted PREMATCH once even from a later LIVE cycle',async()=>{
  const mod=await import('../../src/operations/pick-lane-operational-status.js');
  const kv=new Map();
  const env={TELEGRAM_BOT_TOKEN:'fake-token',TELEGRAM_CHAT_ID:'12345',LIVE_KV:{async get(key){return kv.get(key)||null;},async put(key,value){kv.set(key,value);}}};
  const status={at:'2026-09-05T22:25:00.000Z',prematch:{lastRealRunAt:'2026-09-05T22:07:44.733Z',opportunitiesAccepted:7,nearestBlocker:'NON_POSITIVE_EXPECTED_VALUE',expectedValueDecomposition:{byMarketSelection:[{family:'total_goals',selection:'under',line:2.5,period:'full_match',sampleSize:1,avgExpectedValuePct:-0.6,avgEdgePct:-0.3}]}}};
  let sends=0;
  const fetchImpl=async()=>{sends+=1;return{ok:true,status:200,async json(){return{ok:true,result:{message_id:88,chat:{id:12345}}};}};};
  const first=await mod.notifyLatestPrematchForensicOnce(env,status,{fetchImpl});
  const second=await mod.notifyLatestPrematchForensicOnce(env,status,{fetchImpl});
  assert.equal(first.notified,true);
  assert.equal(second.notified,false);
  assert.equal(second.skipped,'PREMATCH_FORENSIC_ALREADY_NOTIFIED');
  assert.equal(sends,1);
});
