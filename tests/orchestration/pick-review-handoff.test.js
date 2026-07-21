const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick,handoffBestPickToPrivateReview}=require('../../src/orchestration/pick-review-handoff');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function validPick(overrides={}){
  const selection='home';
  return {
    id:'pick-fixture-1-home',
    eventId:'fixture-1',
    competition:'Liga de prueba',
    fixture:{home:'Equipo Local',away:'Equipo Visitante',kickoff:'2026-07-21T18:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'match_winner',selection:'Equipo Local'},
    odds:{price:2.05,referenceBookmaker:'Bet365',referenceBookmakerOdd:2.05,referenceBookmakerOddTimestamp:'2026-07-21T12:00:00.000Z',referenceBookmakerVerified:true,bestAvailableOdd:2.1,bestAvailableBookmaker:'Pinnacle'},
    intelligence:{confidencePct:68,riskPct:34},
    explanation:{grounded:{summary:'La selección home mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.',risks:['La eficacia ofensiva puede desviarse de la producción esperada.']}},
    committee:{approved:true,vetoes:[],risks:['La eficacia ofensiva puede desviarse de la producción esperada.'],thesis:'La selección home mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.'},
    dossier:{
      eventId:'fixture-1',competition:'Liga de prueba',
      evidence:{
        historical:{sampleSize:24,headToHead:{matches:4}},
        sporting:{homeForm:{matches:10},awayForm:{matches:10}},
        market:{market:'match_winner',selection,bookmakers:3,bet365Reference:{decimalOdd:2.05}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],risks:['La eficacia ofensiva puede desviarse de la producción esperada.'],thesis:'La selección home mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.'}
    },
    source:{opportunity:{eventId:'fixture-1',market:'match_winner',selection,quoteTimestamp:'2026-07-21T12:00:00.000Z',evidenceReference:'evidence-fixture-1'}},
    generatedAt:'2026-07-21T12:00:05.000Z',
    ...overrides
  };
}

test('maps only a fully governed canonical pick into PENDING_HUMAN_REVIEW',()=>{
  const result=proposalFromCanonicalPick(validPick(),{now:'2026-07-21T12:00:10.000Z'});
  assert.equal(result.ok,true);
  assert.equal(result.proposal.status,'PENDING_HUMAN_REVIEW');
  assert.equal(result.proposal.candidate.bookmaker,'Bet365');
  assert.equal(result.proposal.candidate.bet365Verified,true);
  assert.equal(result.proposal.committee.approved,true);
  assert.equal(result.proposal.safety.humanReviewRequired,true);
});

test('fails closed before persistence or Telegram when evidence is incomplete',async()=>{
  let persisted=false,sent=false;
  const invalid=validPick({dossier:{evidence:{historical:{sampleSize:10}},committee:{approved:true,vetoes:[],risks:['Riesgo material documentado.'],thesis:'Tesis home suficientemente extensa para la prueba, pero sin evidencias deportivas ni de mercado.'}}});
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:invalid,
    dependencies:{persistShadowPickRecord:async()=>{persisted=true;},sendPendingReviewTelegram:async()=>{sent=true;}}
  });
  assert.equal(result.ok,false);
  assert.equal(result.stage,'validation');
  assert.equal(result.blockers.includes('SPORTING_EVIDENCE_REQUIRED'),true);
  assert.equal(result.blockers.includes('MARKET_EVIDENCE_REQUIRED'),true);
  assert.equal(persisted,false);
  assert.equal(sent,false);
});

test('persists first, requests private review and stores the real Telegram receipt',async()=>{
  const LIVE_KV=new MemoryKV();
  let persistedInput=null,sentRecord=null;
  const record={recordId:'record-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',telegram:{sent:false,reviewRequested:false},auditTrail:[]};
  const dependencies={
    persistShadowPickRecord:async(_env,input)=>{persistedInput=input;return{ok:true,persisted:true,key:'betpro:shadow:picks:record-1',record};},
    sendPendingReviewTelegram:async(_env,value,key)=>{sentRecord={value,key};return{ok:true,messageId:321,chatId:'654',reviewId:'review-1'};}
  };
  const result=await handoffBestPickToPrivateReview({env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),options:{now:'2026-07-21T12:00:10.000Z'},dependencies});
  assert.equal(result.ok,true);
  assert.equal(result.persisted,true);
  assert.equal(result.reviewRequested,true);
  assert.equal(result.messageId,321);
  assert.equal(result.chatId,'654');
  assert.equal(persistedInput.proposal.status,'PENDING_HUMAN_REVIEW');
  assert.equal(sentRecord.key,'betpro:shadow:picks:record-1');
  const stored=JSON.parse(await LIVE_KV.get('betpro:shadow:picks:record-1'));
  assert.equal(stored.telegram.reviewRequested,true);
  assert.equal(stored.telegram.reviewMessageId,321);
  assert.equal(stored.telegram.reviewChatId,'654');
  assert.equal(stored.auditTrail.at(-1).event,'PRIVATE_REVIEW_REQUESTED');
});

test('does not create external effects when automation is disabled',async()=>{
  let used=false;
  const result=await handoffBestPickToPrivateReview({env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'false'},bestPick:validPick(),dependencies:{persistShadowPickRecord:async()=>{used=true;},sendPendingReviewTelegram:async()=>{used=true;}}});
  assert.equal(result.ok,true);
  assert.equal(result.attempted,false);
  assert.equal(result.skipped,'private_review_automation_disabled');
  assert.equal(used,false);
});

test('reuses an existing pending shadow record without sending a second review',async()=>{
  let sent=false;
  const record={recordId:'record-existing',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',telegram:{reviewRequested:true,reviewMessageId:111,reviewChatId:'222'},auditTrail:[]};
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),
    dependencies:{persistShadowPickRecord:async()=>({ok:false,persisted:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],key:'key-existing',record}),sendPendingReviewTelegram:async()=>{sent=true;}}
  });
  assert.equal(result.ok,true);
  assert.equal(result.idempotent,true);
  assert.equal(result.messageId,111);
  assert.equal(result.chatId,'222');
  assert.equal(sent,false);
});