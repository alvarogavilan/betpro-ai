const assert=require('node:assert/strict');
const test=require('node:test');

async function load(){return import('../scripts/persist-prematch-combination-candidate.mjs');}
function response(status,body){return {status,ok:status>=200&&status<300,json:async()=>body};}
function accumulator(){return {ok:true,skipped:false,status:'PENDING_HUMAN_REVIEW',legs:[{proposal:{status:'PENDING_HUMAN_REVIEW',candidate:{fixtureId:'f1'}}},{proposal:{status:'PENDING_HUMAN_REVIEW',candidate:{fixtureId:'f2'}}}]};}

test('persists every leg, creates combination and requests private review',async()=>{
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});
    if(url.endsWith('/shadow-ledger'))return response(201,{ok:true,record:{recordId:`r${calls.length}`}});
    if(url.endsWith('/combinations'))return response(201,{ok:true,combination:{combinationId:'combo-1'}});
    if(url.endsWith('/combinations/review'))return response(200,{ok:true,combination:{combinationId:'combo-1',review:{requested:true}}});
    throw new Error(`unexpected ${url}`);
  };
  const {persistPrematchCombination}=await load();
  const result=await persistPrematchCombination({base:'https://worker.example/',adminToken:'secret',accumulator:accumulator(),fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.combination.combinationId,'combo-1');
  assert.equal(result.privateReview.ok,true);
  assert.deepEqual(calls[2].body.recordIds,['r1','r2']);
  assert.equal(calls[3].body.action,'request');
});

test('accepts idempotent existing shadow legs',async()=>{
  let index=0;
  const fetchImpl=async(url)=>{
    index+=1;
    if(url.endsWith('/shadow-ledger'))return response(422,{ok:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],record:{recordId:`existing-${index}`}});
    if(url.endsWith('/combinations'))return response(201,{ok:true,combination:{combinationId:'combo-existing'}});
    return response(200,{ok:true,idempotent:true});
  };
  const {persistPrematchCombination}=await load();
  const result=await persistPrematchCombination({base:'https://worker.example',adminToken:'secret',accumulator:accumulator(),fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.idempotent,true);
});

test('skips safely when the accumulator has no eligible combination',async()=>{
  const {persistPrematchCombination}=await load();
  const result=await persistPrematchCombination({base:'https://worker.example',adminToken:'secret',accumulator:{ok:true,skipped:true,reason:'ACCUMULATOR_REQUIRES_MULTIPLE_VALIDATED_PREMATCH_PICKS'},fetchImpl:async()=>{throw new Error('must not fetch');}});
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
});
