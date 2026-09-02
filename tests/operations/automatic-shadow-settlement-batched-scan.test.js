import test from 'node:test';
import assert from 'node:assert/strict';
import { recordsToSettle } from '../../src/operations/automatic-shadow-settlement.js';

test('settlement scans Shadow records concurrently and stops after its bounded limit', async () => {
  const keys=Array.from({length:120},(_,index)=>({name:`betpro:shadow:picks:${String(index).padStart(3,'0')}`}));
  let active=0,maxActive=0,reads=0;
  const env={LIVE_KV:{
    async list(){return{keys,list_complete:true};},
    async get(name){
      reads+=1;active+=1;maxActive=Math.max(maxActive,active);
      await new Promise(resolve=>setTimeout(resolve,1));
      active-=1;
      const index=Number(name.split(':').at(-1));
      return JSON.stringify({recordId:String(index),state:index<3?'SHADOW_APPROVED':'REJECTED'});
    }
  }};
  const records=await recordsToSettle(env,2);
  assert.equal(records.length,2);
  assert.ok(maxActive>1);
  assert.equal(reads,50);
});

test('settlement selector quarantines permanently irrecoverable legacy approvals',async()=>{
  const record={recordId:'legacy',state:'SHADOW_APPROVED',settlementResolution:{status:'BLOCKED',blocker:'OFFICIAL_FIXTURE_RECOVERY_METADATA_REQUIRED',permanent:true,nextRetryAt:null}};
  const env={LIVE_KV:{async list(){return{keys:[{name:'betpro:shadow:picks:legacy'}],list_complete:true};},async get(){return JSON.stringify(record);}}};
  assert.deepEqual(await recordsToSettle(env,5),[]);
});
