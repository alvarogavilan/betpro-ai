import test from 'node:test';
import assert from 'node:assert/strict';
import { settlementOperationalStatus } from '../../src/operations/settlement-operational-status.js';

function kv(values){
 const rows=new Map(Object.entries(values));
 return{async get(key){return rows.get(key)||null;},async list({prefix}){return{keys:[...rows.keys()].filter(key=>key.startsWith(prefix)).map(name=>({name})),list_complete:true};}};
}
test('settlement status proves original and linked result receipts independently',async()=>{
 const record={recordId:'p1',state:'SETTLED',xPostId:'100',telegram:{deliveries:[{ok:true,channel:'premium',messageId:20}]},settlement:{settled:true,publication:{telegram:{completed:true},x:{completed:false}}}};
 const env={LIVE_KV:kv({'betpro:shadow:picks:p1':JSON.stringify(record)})};
 const status=await settlementOperationalStatus(env);
 assert.equal(status.shadow.originalTelegramReceipts,1);
 assert.equal(status.shadow.originalXReceipts,1);
 assert.equal(status.shadow.telegramResultsCompleted,1);
 assert.equal(status.shadow.xResultsCompleted,0);
 assert.equal(status.shadow.pendingResultPublication,1);
});
