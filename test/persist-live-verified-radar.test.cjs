const assert=require('node:assert/strict');
const test=require('node:test');

async function load(){return import('../scripts/persist-live-auto-candidate.mjs');}

function proposal(){
  return {
    status:'PENDING_HUMAN_REVIEW',
    candidate:{live:true,status:'LIVE'},
    fixtureId:'fixture-1',
    market:'totals',
    selection:'over',
    odds:1.85,
    bet365Verified:true,
    committeeApproved:true
  };
}

test('persists verifiedCandidates from the live radar and requests private Telegram review',async()=>{
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,options});
    if(url.endsWith('/api/admin/picks/shadow-ledger'))return {status:201,json:async()=>({ok:true,record:{state:'SHADOW_PENDING_HUMAN_REVIEW'}})};
    if(url.endsWith('/api/admin/picks/review/request'))return {ok:true,status:200,json:async()=>({ok:true,messageId:456,chatId:'private'})};
    throw new Error(`Unexpected URL ${url}`);
  };
  const {persistLiveCandidate}=await load();
  const result=await persistLiveCandidate({base:'https://worker.example',adminToken:'secret',fetchImpl,payloads:[{source:'verified-live-radar.json',payload:{verifiedCandidates:[proposal()]}}]});
  assert.equal(result.ok,true);
  assert.equal(result.source,'verified-live-radar.json');
  assert.equal(result.privateReview.ok,true);
  assert.equal(result.privateReview.messageId,456);
  assert.equal(calls.length,2);
});

test('skips cleanly when the verified radar has no qualifying candidate',async()=>{
  const {persistLiveCandidate}=await load();
  const result=await persistLiveCandidate({base:'https://worker.example',adminToken:'secret',fetchImpl:async()=>{throw new Error('must not call network');},payloads:[{source:'verified-live-radar.json',payload:{verifiedCandidates:[]}}]});
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'NO_VERIFIED_LIVE_PROPOSAL');
});
