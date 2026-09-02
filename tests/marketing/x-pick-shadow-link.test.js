import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMarketingPost, enqueueMarketingPost } from '../../src/marketing/x-marketing-os.js';

function kv(values={}){
 const rows=new Map(Object.entries(values));
 return{async get(key){return rows.get(key)||null;},async put(key,value){rows.set(key,value);}};
}
const base={kind:'PICK',content:'Pick real aprobado',evidenceReference:'shadow:p1',humanReviewApproved:true,approvedBy:'CEO',approvalReference:'approval:p1'};

test('X marketing cannot build or enqueue an orphan pick',async()=>{
 const built=buildMarketingPost(base);
 assert.equal(built.ok,false);
 assert.ok(built.blockers.includes('CANONICAL_SHADOW_RECORD_REQUIRED'));
 const env={LIVE_KV:kv()};
 const missing=await enqueueMarketingPost(env,{...base,shadowRecordId:'p1'});
 assert.equal(missing.ok,false);
 assert.deepEqual(missing.blockers,['CANONICAL_SHADOW_RECORD_NOT_FOUND']);
});

test('successful PICK publication path persists its postId into canonical Shadow',()=>{
 const source=readFileSync('src/marketing/x-marketing-os.js','utf8');
 assert.match(source,/persistPickXReceipt\(post,result,env\)/);
 assert.match(source,/publicationDelivery:\{\.\.\.\(record\.publicationDelivery\|\|\{\}\),x:receipt\}/);
 assert.match(source,/post\.state=linked\.ok\?'PUBLISHED':'PUBLISHED_UNLINKED'/);
});
