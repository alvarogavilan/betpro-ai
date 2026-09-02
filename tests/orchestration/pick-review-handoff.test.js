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
    intelligence:{confidencePct:68,riskPct:34,modelProbability:56.5,minimumAcceptableOdd:1.92,dataQualityPct:87},
    availableOdds:[{bookmaker:'Bet365',odd:2.05},{bookmaker:'Pinnacle',odd:2.1},{bookmaker:'10Bet',odd:2.02}],
    consensusTrace:{dispersionPct:0.04,rangePct:0.06},
    marketComparison:{
      requiredFamilies:3,actualFamilies:3,
      ranked:[{market:'match_winner',odds:2.05,modelProbability:0.565,edge:0.0771951219512195,expectedValue:0.15825}],
      discarded:[
        {market:'draw_no_bet',odds:1.52,modelProbability:0.66,reason:'edge_inferior'},
        {market:'double_chance',odds:1.28,modelProbability:0.81,reason:'expected_value_inferior'}
      ]
    },
    marketSelectionReason:'El resultado final conserva el mayor margen de valor después de comparar probabilidad, cuota y riesgo frente a las alternativas.',
    discardedMarkets:[{market:'draw_no_bet',reason:'edge_inferior'},{market:'double_chance',reason:'expected_value_inferior'}],
    explanation:{grounded:{summary:'La selección home mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.',risks:['La eficacia ofensiva puede desviarse de la producción esperada.'],strengths:['Mayor producción ofensiva reciente y precio superior a la cuota justa.']}},
    committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente y contextualizada.'},{department:'sporting',approved:true,reason:'Tesis respaldada por forma y producción.'},{department:'market',approved:true,reason:'Bet365 y consenso de tres operadores verificados.'}],risks:['La eficacia ofensiva puede desviarse de la producción esperada.'],strengths:['Mayor producción ofensiva reciente y precio superior a la cuota justa.'],thesis:'La selección home mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.'},
    dossier:{
      eventId:'fixture-1',competition:'Liga de prueba',
      evidence:{
        historical:{sampleSize:24,headToHead:{matches:4}},
        sporting:{homeForm:{matches:10},awayForm:{matches:10}},
        market:{market:'match_winner',selection,bookmakers:3,bet365Reference:{decimalOdd:2.05}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente y contextualizada.'},{department:'sporting',approved:true,reason:'Tesis respaldada por forma y producción.'},{department:'market',approved:true,reason:'Bet365 y consenso de tres operadores verificados.'}],risks:['La eficacia ofensiva puede desviarse de la producción esperada.'],thesis:'La selección home mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.'}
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

test('normalizes and derives the complete quantitative pricing profile without invention',()=>{
  const result=proposalFromCanonicalPick(validPick(),{now:'2026-07-21T12:00:10.000Z'});
  const candidate=result.proposal.candidate;
  assert.equal(candidate.modelProbability,0.565);
  assert.ok(Math.abs(candidate.impliedProbability-(1/2.05))<1e-12);
  assert.ok(Math.abs(candidate.edge-(0.565-1/2.05))<1e-12);
  assert.ok(Math.abs(candidate.expectedValue-(0.565*2.05-1))<1e-12);
  assert.ok(Math.abs(candidate.fairOdds-(1/0.565))<1e-12);
  assert.equal(candidate.minimumAcceptableOdd,1.92);
  assert.equal(candidate.confidence,68);
  assert.equal(candidate.risk,34);
  assert.equal(candidate.dataQuality,87);
  assert.equal(candidate.availableOdds.length,3);
  assert.equal(candidate.consensusTrace.dispersionPct,0.04);
  assert.equal(candidate.marketComparison.actualFamilies,3);
  assert.equal(candidate.discardedMarkets.length,2);
  assert.match(candidate.marketSelectionReason,/mayor margen de valor/);
});

test('blocks rather than fabricating a candidate when core quantitative metrics are unavailable (2026-07-30 incident hardening)',()=>{
  const pick=validPick({intelligence:{confidencePct:68,riskPct:34},availableOdds:undefined,consensusTrace:undefined,marketComparison:undefined,discardedMarkets:undefined,marketSelectionReason:undefined});
  const result=proposalFromCanonicalPick(pick,{now:'2026-07-21T12:00:10.000Z'});
  assert.equal(result.ok,false);
  assert.equal(result.proposal,null);
  assert.equal(result.blockers.includes('OWN_PROBABILITY_NOT_POSITIVE'),true);
  assert.equal(result.blockers.includes('FAIR_ODDS_INVALID'),true);
  assert.equal(result.blockers.includes('EXPECTED_VALUE_NOT_POSITIVE'),true);
  assert.equal(result.blockers.includes('EDGE_NOT_POSITIVE'),true);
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
  // publication.kickoff must clear pendingReviewFreshness()'s PREMATCH window gate (#565)
  // before deliverPendingRecord will call sendPendingReviewTelegram at all.
  const record={recordId:'record-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',telegram:{sent:false,reviewRequested:false},auditTrail:[],publication:{kickoff:'2026-07-21T18:00:00.000Z'}};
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
  assert.equal(persistedInput.proposal.modelProbability,0.565);
  assert.ok(persistedInput.proposal.expectedValue>0);
  assert.equal(sentRecord.key,'betpro:shadow:picks:record-1');
  const stored=JSON.parse(await LIVE_KV.get('betpro:shadow:picks:record-1'));
  assert.equal(stored.telegram.reviewRequested,true);
  assert.equal(stored.telegram.reviewMessageId,321);
  assert.equal(stored.telegram.reviewChatId,'654');
  assert.equal(stored.auditTrail.at(-1).event,'PRIVATE_REVIEW_REQUESTED');
});

test('a Telegram delivery failure marks NOTIFICATION_FAILED but never deletes, downgrades or hides the persisted PENDING_HUMAN_REVIEW record',async()=>{
  const LIVE_KV=new MemoryKV();
  const key='betpro:shadow:picks:record-telegram-down';
  // publication.kickoff must clear pendingReviewFreshness()'s PREMATCH window gate (#565) at
  // both the initial 12:00 attempt and the 13:00 retry below.
  const record={recordId:'record-telegram-down',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',telegram:{sent:false,reviewRequested:false,notificationStatus:'NOTIFICATION_PENDING'},auditTrail:[],publication:{kickoff:'2026-07-21T18:00:00.000Z'}};
  const dependencies={
    persistShadowPickRecord:async()=>({ok:true,persisted:true,key,record}),
    sendPendingReviewTelegram:async()=>({ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED',blockers:['PRIVATE_TELEGRAM_BOT_AND_CHAT_REQUIRED']})
  };
  const result=await handoffBestPickToPrivateReview({env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),options:{now:'2026-07-21T12:00:10.000Z'},dependencies});
  assert.equal(result.ok,false);
  assert.equal(result.persisted,true);
  assert.equal(result.reviewRequested,false);
  assert.equal(result.notificationStatus,'NOTIFICATION_FAILED');
  assert.equal(result.blockers.includes('PRIVATE_TELEGRAM_BOT_AND_CHAT_REQUIRED'),true);
  const stored=JSON.parse(await LIVE_KV.get(key));
  assert.equal(stored.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(stored.telegram.notificationStatus,'NOTIFICATION_FAILED');
  assert.equal(stored.telegram.reviewRequested,false);
  assert.equal(stored.auditTrail.at(-1).event,'PRIVATE_REVIEW_NOTIFICATION_FAILED');

  const retryDependencies={
    persistShadowPickRecord:async()=>({ok:false,persisted:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],key,record:stored}),
    sendPendingReviewTelegram:async()=>({ok:true,messageId:987,chatId:'654',reviewId:'review-recovered'})
  };
  const retried=await handoffBestPickToPrivateReview({env:{LIVE_KV,BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:validPick(),options:{now:'2026-07-21T13:00:00.000Z'},dependencies:retryDependencies});
  assert.equal(retried.ok,true);
  assert.equal(retried.recordId,'record-telegram-down');
  assert.equal(retried.notificationStatus,'NOTIFICATION_RECEIPT_VERIFIED');
  const recovered=JSON.parse(await LIVE_KV.get(key));
  assert.equal(recovered.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(recovered.telegram.reviewRequested,true);
  assert.equal(recovered.telegram.notificationStatus,'NOTIFICATION_RECEIPT_VERIFIED');
  assert.equal(recovered.auditTrail.filter(entry=>entry.event==='PRIVATE_REVIEW_REQUESTED'||entry.event==='PRIVATE_REVIEW_RETRIED_FROM_PENDING').length,1);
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
  // publication.kickoff must clear pendingReviewFreshness()'s PREMATCH window gate (#565); this
  // subtest uses real wall-clock "now" (no options.now override), so the kickoff must be
  // relative to Date.now(), not a fixed 2026 timestamp.
  const record={recordId:'record-existing',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',telegram:{reviewRequested:true,reviewMessageId:111,reviewChatId:'222'},auditTrail:[],publication:{kickoff:new Date(Date.now()+2*60*60*1000).toISOString()}};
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
