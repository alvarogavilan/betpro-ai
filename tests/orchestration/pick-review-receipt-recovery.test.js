const test=require('node:test');
const assert=require('node:assert/strict');
const {handoffBestPickToPrivateReview}=require('../../src/orchestration/pick-review-handoff');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function validPick(){
  const thesis='La superioridad deportiva y el precio verificado conservan una ventaja medible tras comparar forma, contexto táctico, riesgos y consenso real de mercado.';
  const risks=['La eficacia puede desviarse de la producción ofensiva observada.'];
  return{
    id:'pick-fixture-receipt-home',eventId:'fixture-receipt',competition:'Liga de prueba',
    fixture:{home:'Equipo Local',away:'Equipo Visitante',kickoff:'2026-07-22T18:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'match_winner',selection:'Equipo Local'},
    odds:{price:2.05,referenceBookmaker:'Bet365',referenceBookmakerOdd:2.05,referenceBookmakerOddTimestamp:'2026-07-22T08:00:00.000Z',referenceBookmakerVerified:true},
    intelligence:{modelProbability:0.57,confidencePct:68,riskPct:32,dataQualityPct:90},
    committee:{approved:true,vetoes:[],risks,thesis},
    dossier:{eventId:'fixture-receipt',competition:'Liga de prueba',evidence:{historical:{sampleSize:30},sporting:{homeForm:{matches:10},awayForm:{matches:10}},market:{bookmakers:3,bet365Reference:{decimalOdd:2.05}}},committee:{approved:true,vetoes:[],risks,thesis}},
    source:{opportunity:{eventId:'fixture-receipt',market:'match_winner',selection:'home',quoteTimestamp:'2026-07-22T08:00:00.000Z'}},
    generatedAt:'2026-07-22T08:00:05.000Z'
  };
}

// publication.kickoff must clear pendingReviewFreshness()'s PREMATCH window gate (#565) before
// deliverPendingRecord will call sendPendingReviewTelegram at all. Tests 1 and 3 below pin
// options.now near the fixture's own 2026-07-22 timestamps, so a matching fixed kickoff works
// for them; test 2 uses real wall-clock "now" and passes its own kickoff explicitly.
function existingRecord(kickoff='2026-07-22T18:00:00.000Z'){return{recordId:'record-receipt',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-22T08:00:10.000Z',telegram:{sent:false,reviewRequested:true,reviewMessageId:null,reviewChatId:null},auditTrail:[],publication:{kickoff}};}

function persistence(record){return async()=>({ok:false,persisted:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],key:'betpro:shadow:picks:record-receipt',record});}

test('retries a pending shadow record whose previous review flag has no receipt',async()=>{
  const LIVE_KV=new MemoryKV(),record=existingRecord();let sends=0;
  const result=await handoffBestPickToPrivateReview({
    env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),options:{now:'2026-07-22T08:01:00.000Z'},
    dependencies:{persistShadowPickRecord:persistence(record),sendPendingReviewTelegram:async()=>{sends+=1;return{ok:true,messageId:901,chatId:'902',reviewId:'review-recovered'};}}
  });
  assert.equal(result.ok,true);
  assert.equal(result.reviewRequested,true);
  assert.equal(result.messageId,901);
  assert.equal(result.chatId,'902');
  assert.equal(sends,1);
  const stored=JSON.parse(await LIVE_KV.get('betpro:shadow:picks:record-receipt'));
  assert.equal(stored.telegram.reviewMessageId,901);
  assert.equal(stored.telegram.reviewChatId,'902');
  assert.equal(stored.auditTrail.at(-1).event,'PRIVATE_REVIEW_REQUESTED');
});

test('never reports a receiptless duplicate as a delivered review',async()=>{
  const LIVE_KV=new MemoryKV(),record=existingRecord(new Date(Date.now()+2*60*60*1000).toISOString());
  const result=await handoffBestPickToPrivateReview({
    env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),
    dependencies:{persistShadowPickRecord:persistence(record),sendPendingReviewTelegram:async()=>({ok:true,duplicate:true,reason:'REVIEW_OPPORTUNITY_ALREADY_NOTIFIED'})}
  });
  assert.equal(result.ok,false);
  assert.equal(result.reviewRequested,false);
  assert.equal(result.error,'PRIVATE_REVIEW_RECEIPT_REQUIRED');
  assert.equal(result.duplicate,true);
  assert.equal(await LIVE_KV.get('betpro:shadow:picks:record-receipt'),null);
});

test('reconciles a confirmed duplicate receipt into the Shadow Ledger',async()=>{
  const LIVE_KV=new MemoryKV(),record=existingRecord();
  const result=await handoffBestPickToPrivateReview({
    env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),options:{now:'2026-07-22T08:02:00.000Z'},
    dependencies:{persistShadowPickRecord:persistence(record),sendPendingReviewTelegram:async()=>({ok:true,duplicate:true,messageId:777,chatId:'888',reviewId:'review-existing'})}
  });
  assert.equal(result.ok,true);
  assert.equal(result.idempotent,true);
  assert.equal(result.messageId,777);
  assert.equal(result.chatId,'888');
  const stored=JSON.parse(await LIVE_KV.get('betpro:shadow:picks:record-receipt'));
  assert.equal(stored.telegram.reviewMessageId,777);
  assert.equal(stored.auditTrail.at(-1).event,'PRIVATE_REVIEW_RECEIPT_RECONCILED');
});