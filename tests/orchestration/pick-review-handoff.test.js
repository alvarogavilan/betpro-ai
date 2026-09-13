const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick,handoffBestPickToPrivateReview}=require('../../src/orchestration/pick-review-handoff');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

// P0 2026-09-10 (CTO directive): match_winner is now ANALYSIS_ONLY and can never reach
// PENDING_HUMAN_REVIEW (see the dedicated tests at the bottom of this file), so this file's
// general happy-path fixture uses a real, deliverable derived market (total_corners) instead --
// these tests exercise evidence/persistence/Telegram plumbing that is independent of market
// family.
function validPick(overrides={}){
  const selection='over';
  return {
    id:'pick-fixture-1-corners-over',
    eventId:'fixture-1',
    competition:'Liga de prueba',
    fixture:{home:'Equipo Local',away:'Equipo Visitante',kickoff:'2026-07-21T18:00:00.000Z',status:'PRE_MATCH'},
    market:{name:'total_corners',selection:'Over',line:9.5},
    odds:{price:2.05,referenceBookmaker:'Bet365',referenceBookmakerOdd:2.05,referenceBookmakerOddTimestamp:'2026-07-21T12:00:00.000Z',referenceBookmakerVerified:true,bestAvailableOdd:2.1,bestAvailableBookmaker:'Pinnacle'},
    intelligence:{confidencePct:68,riskPct:34,modelProbability:56.5,minimumAcceptableOdd:1.92,dataQualityPct:87},
    availableOdds:[{bookmaker:'Bet365',odd:2.05},{bookmaker:'Pinnacle',odd:2.1},{bookmaker:'10Bet',odd:2.02}],
    consensusTrace:{dispersionPct:0.04,rangePct:0.06},
    marketComparison:{
      requiredFamilies:3,actualFamilies:3,
      ranked:[{market:'total_corners',odds:2.05,modelProbability:0.565,edge:0.0771951219512195,expectedValue:0.15825}],
      discarded:[
        {market:'match_winner',odds:1.52,modelProbability:0.66,reason:'analysis_only_policy'},
        {market:'double_chance',odds:1.28,modelProbability:0.81,reason:'expected_value_inferior'}
      ]
    },
    marketSelectionReason:'El total de córners conserva el mayor margen de valor después de comparar probabilidad, cuota y riesgo frente a las alternativas.',
    discardedMarkets:[{market:'match_winner',reason:'analysis_only_policy'},{market:'double_chance',reason:'expected_value_inferior'}],
    explanation:{grounded:{summary:'El total de córners mantiene ventaja deportiva y de precio tras contrastar ritmo de juego, contexto táctico y consenso entre operadores.',risks:['El número de córners puede desviarse de la producción esperada.'],strengths:['Mayor producción ofensiva reciente y precio superior a la cuota justa.']}},
    committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente y contextualizada.'},{department:'sporting',approved:true,reason:'Tesis respaldada por forma y producción.'},{department:'market',approved:true,reason:'Bet365 y consenso de tres operadores verificados.'}],risks:['El número de córners puede desviarse de la producción esperada.'],strengths:['Mayor producción ofensiva reciente y precio superior a la cuota justa.'],thesis:'El total de córners mantiene ventaja deportiva y de precio tras contrastar ritmo de juego, contexto táctico y consenso entre operadores.'},
    dossier:{
      eventId:'fixture-1',competition:'Liga de prueba',
      evidence:{
        historical:{sampleSize:24,headToHead:{matches:4}},
        sporting:{homeForm:{matches:10},awayForm:{matches:10}},
        market:{market:'total_corners',selection,line:9.5,bookmakers:3,bet365Reference:{decimalOdd:2.05}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente y contextualizada.'},{department:'sporting',approved:true,reason:'Tesis respaldada por forma y producción.'},{department:'market',approved:true,reason:'Bet365 y consenso de tres operadores verificados.'}],risks:['El número de córners puede desviarse de la producción esperada.'],thesis:'El total de córners mantiene ventaja deportiva y de precio tras contrastar ritmo de juego, contexto táctico y consenso entre operadores.'}
    },
    source:{opportunity:{eventId:'fixture-1',market:'total_corners',selection,line:9.5,quoteTimestamp:'2026-07-21T12:00:00.000Z',evidenceReference:'evidence-fixture-1'}},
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
  const record={recordId:'record-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{kickoff:'2026-07-21T18:00:00.000Z'},telegram:{sent:false,reviewRequested:false},auditTrail:[]};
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
  const record={recordId:'record-telegram-down',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{kickoff:'2026-07-21T18:00:00.000Z'},telegram:{sent:false,reviewRequested:false,notificationStatus:'NOTIFICATION_PENDING'},auditTrail:[]};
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
  const record={recordId:'record-existing',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{kickoff:new Date(Date.now()+2*60*60*1000).toISOString()},telegram:{reviewRequested:true,reviewMessageId:111,reviewChatId:'222'},auditTrail:[]};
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

// P0 2026-09-10 (CTO directive, real Fenerbahce vs AS Roma incident): match_winner / h2h /
// result / 1x2 must stay ANALYSIS_ONLY forever -- they keep being stored, modeled and compared,
// but must never construct PENDING_HUMAN_REVIEW, persist as shadow pending, or reach
// Telegram/X. The real incident: Bet365 @3.30, modelProbability 34.3%, a suppliedExpectedValue
// of 0.1% silently overwritten by a correct ~13.2% recomputation with zero consistency check.
function matchWinnerFenerbahceRomaPick(overrides={}){
  return validPick({
    id:'pick-fenerbahce-roma-match_winner-home',
    market:{name:'match_winner',selection:'Victoria local'},
    intelligence:{confidencePct:78,riskPct:28,modelProbability:34.3,dataQualityPct:82},
    marketComparison:undefined,
    discardedMarkets:undefined,
    marketSelectionReason:undefined,
    odds:{price:3.30,referenceBookmaker:'Bet365',referenceBookmakerOdd:3.30,referenceBookmakerOddTimestamp:'2026-07-21T12:00:00.000Z',referenceBookmakerVerified:true,bestAvailableOdd:3.35,bestAvailableBookmaker:'Pinnacle'},
    dossier:{
      eventId:'fixture-1',competition:'Liga de prueba',
      evidence:{
        historical:{sampleSize:24,headToHead:{matches:4}},
        sporting:{homeForm:{matches:10},awayForm:{matches:10}},
        market:{market:'match_winner',selection:'home',bookmakers:3,bet365Reference:{decimalOdd:3.30}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente y contextualizada.'},{department:'sporting',approved:true,reason:'Tesis respaldada por forma y producción.'},{department:'market',approved:true,reason:'Bet365 y consenso de tres operadores verificados.'}],risks:['La eficacia ofensiva puede desviarse de la producción esperada.'],thesis:'La selección local mantiene ventaja deportiva y de precio tras contrastar forma, contexto táctico y consenso entre operadores.'}
    },
    source:{opportunity:{eventId:'fixture-1',market:'match_winner',selection:'home',quoteTimestamp:'2026-07-21T12:00:00.000Z',evidenceReference:'evidence-fixture-1'}},
    ...overrides
  });
}

test('Fenerbahce/Roma-like case: probability=.343, odd=3.30, suppliedExpectedValue=.001 is BLOCKED for mathematical inconsistency -- never Telegram, never PENDING_HUMAN_REVIEW',async()=>{
  let persisted=false,sent=false;
  const pick=matchWinnerFenerbahceRomaPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:34.3,dataQualityPct:82,expectedValue:.001}});
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:pick,
    dependencies:{persistShadowPickRecord:async()=>{persisted=true;},sendPendingReviewTelegram:async()=>{sent=true;}}
  });
  assert.equal(result.ok,false);
  assert.equal(result.stage,'validation');
  assert.equal(result.blockers.includes('EXPECTED_VALUE_INCONSISTENT_WITH_PROBABILITY_AND_ODDS'),true);
  assert.equal(result.blockers.includes('MATCH_WINNER_ANALYSIS_ONLY_POLICY'),true,'this is also a match_winner family, so both real defects must be caught');
  assert.equal(persisted,false);
  assert.equal(sent,false);
});

test('probability=.343, odd=3.30, suppliedExpectedValue≈.132 is mathematically consistent (EV consistency gate passes; ANALYSIS_ONLY still blocks delivery since this is match_winner)',()=>{
  const pick=matchWinnerFenerbahceRomaPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:34.3,dataQualityPct:82,expectedValue:.132}});
  const result=proposalFromCanonicalPick(pick,{now:'2026-07-21T12:00:10.000Z'});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['MATCH_WINNER_ANALYSIS_ONLY_POLICY'],'a mathematically consistent EV must not trigger the inconsistency blocker -- the sole remaining reason must be the ANALYSIS_ONLY policy');
});

test('an alternative market (total_corners) with the same Fenerbahce/Roma-style consistent EV reaches PENDING_HUMAN_REVIEW -- confirms the EV consistency gate itself never blocks a valid, non-match_winner candidate',async()=>{
  const pick=validPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:56.5,dataQualityPct:82,expectedValue:0.15825}});
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:pick,options:{now:'2026-07-21T12:00:10.000Z'},
    dependencies:{persistShadowPickRecord:async(_env,input)=>({ok:true,persisted:true,key:'betpro:shadow:picks:corners-1',record:{recordId:'corners-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{kickoff:'2026-07-21T18:00:00.000Z'},telegram:{sent:false,reviewRequested:false},auditTrail:[]}}),sendPendingReviewTelegram:async()=>({ok:true,messageId:1,chatId:'2',reviewId:'r1'})}
  });
  assert.equal(result.ok,true);
  assert.equal(result.reviewRequested,true);
});

// 2026-09-13 (real production evidence, P0 issue #837: the one real BET365_INDEPENDENT candidate
// accepted this cycle -- genuinely correct, positive-EV -- died at this exact gate with
// EXPECTED_VALUE_INCONSISTENT_WITH_PROBABILITY_AND_ODDS). Root cause: the sporting model correctly
// computes expectedValue as decisiveMass*(p*odd-1) for any market with real push probability (an
// asian-handicap quarter line, a whole-number total), since a push returns the stake either way --
// but this gate's own recomputation used the simplified two-outcome p*odd-1 formula, which only
// agrees with the model's real number when push is exactly 0. p=0.565, odd=2.05: naive p*odd-1=
// 0.15825, but with a genuine 10% push probability the model's real, correct expectedValue is
// 0.90*0.15825=0.142425 -- a 1.58 percentage-point gap that exceeds the gate's 1pp tolerance despite
// both numbers being mathematically correct. This must now pass.
test('a genuine push-bearing market (asian_handicap quarter line, pushProbabilityPct=10) with the model-correct decisiveMass-scaled expectedValue is NOT hard-blocked',async()=>{
  const pick=validPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:56.5,dataQualityPct:82,expectedValue:0.142425,pushProbabilityPct:10}});
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:pick,options:{now:'2026-07-21T12:00:10.000Z'},
    dependencies:{persistShadowPickRecord:async()=>({ok:true,persisted:true,key:'betpro:shadow:picks:push-1',record:{recordId:'push-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{kickoff:'2026-07-21T18:00:00.000Z'},telegram:{sent:false,reviewRequested:false},auditTrail:[]}}),sendPendingReviewTelegram:async()=>({ok:true,messageId:1,chatId:'2',reviewId:'r1'})}
  });
  assert.equal(result.ok,true,`expected the push-adjusted EV to pass the consistency gate; blockers: ${(result.blockers||[]).join(',')}`);
  assert.equal(result.reviewRequested,true);
});
test('the same push-bearing candidate is correctly rejected as inconsistent if its supplied expectedValue ignores the real push probability (naive p*odd-1 instead of the model-correct decisiveMass-scaled value)',()=>{
  const pick=validPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:56.5,dataQualityPct:82,expectedValue:0.15825,pushProbabilityPct:10}});
  const result=proposalFromCanonicalPick(pick,{now:'2026-07-21T12:00:10.000Z'});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('EXPECTED_VALUE_INCONSISTENT_WITH_PROBABILITY_AND_ODDS'),true,'the naive (push-ignorant) supplied EV must still be caught as inconsistent once a real push probability is present');
});
test('a genuinely inconsistent EV on a zero-push market is completely unaffected by the push-probability fix (pushProbabilityPct absent defaults to 0, decisiveMass=1)',async()=>{
  let persisted=false;
  const pick=validPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:56.5,dataQualityPct:82,expectedValue:0.01}});
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:pick,
    dependencies:{persistShadowPickRecord:async()=>{persisted=true;},sendPendingReviewTelegram:async()=>{}}
  });
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('EXPECTED_VALUE_INCONSISTENT_WITH_PROBABILITY_AND_ODDS'),true);
  assert.equal(persisted,false);
});

test('match_winner never reaches PENDING_HUMAN_REVIEW even without a CEO override env flag set, and a CEO override flag can explicitly re-enable it',()=>{
  const blocked=proposalFromCanonicalPick(matchWinnerFenerbahceRomaPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:34.3,dataQualityPct:82,expectedValue:.132}}),{now:'2026-07-21T12:00:10.000Z'});
  assert.equal(blocked.ok,false);
  assert.equal(blocked.blockers.includes('MATCH_WINNER_ANALYSIS_ONLY_POLICY'),true);
  const overridden=proposalFromCanonicalPick(matchWinnerFenerbahceRomaPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:34.3,dataQualityPct:82,expectedValue:.132}}),{now:'2026-07-21T12:00:10.000Z',env:{BETPRO_CEO_OVERRIDE_MATCH_WINNER_DELIVERY_ENABLED:'true'}});
  assert.equal(overridden.ok,true,'an explicit future CEO authorization must be able to re-enable delivery');
  assert.equal(overridden.proposal.status,'PENDING_HUMAN_REVIEW');
});

test('if only a match_winner candidate is valid, the correct outcome is NO PICK -- never substituted with a worse market',async()=>{
  let persisted=false,sent=false;
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},
    bestPick:matchWinnerFenerbahceRomaPick({intelligence:{confidencePct:78,riskPct:28,modelProbability:34.3,dataQualityPct:82,expectedValue:.132}}),
    dependencies:{persistShadowPickRecord:async()=>{persisted=true;},sendPendingReviewTelegram:async()=>{sent=true;}}
  });
  assert.equal(result.ok,false);
  assert.equal(result.stage,'validation');
  assert.equal(result.blockers.includes('MATCH_WINNER_ANALYSIS_ONLY_POLICY'),true);
  assert.equal(persisted,false,'NO PICK must never fabricate a shadow-pending record');
  assert.equal(sent,false,'NO PICK must never reach Telegram');
});

// 2026-09-13 (explicit CEO order: "los picks live... no los apruebo yo, envíalos directamente al
// grupo premium"): once BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED is true, live-direct-publication-
// policy.js's runDirectLivePublication() already auto-publishes any SHADOW_PENDING_HUMAN_REVIEW
// record with publication.live===true straight to premium (and free/X when it qualifies) --
// reading the exact same shadow KV record persistShadowPickRecord writes here. Without a skip,
// the manual "please approve" Telegram ping below would ALSO fire for the same record.
test('a LIVE record is persisted (so the auto-publication cron can find it) but never sent for manual Telegram approval once live direct publication is enabled',async()=>{
  let telegramCalled=false;
  const record={recordId:'live-record-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{live:true,status:'LIVE',kickoff:null},telegram:{sent:false,reviewRequested:false},auditTrail:[]};
  const dependencies={
    persistShadowPickRecord:async(_env,input)=>({ok:true,persisted:true,key:'betpro:shadow:picks:live-record-1',record}),
    sendPendingReviewTelegram:async()=>{telegramCalled=true;return{ok:true,messageId:1,chatId:'2',reviewId:'r1'};}
  };
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true',BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED:'true'},
    bestPick:validPick({fixture:{home:'Equipo Local',away:'Equipo Visitante',status:'LIVE',live:true}}),
    options:{now:'2026-07-21T12:00:10.000Z'},dependencies
  });
  assert.equal(result.ok,true);
  assert.equal(result.persisted,true);
  assert.equal(result.reviewRequested,false);
  assert.equal(result.skipped,'live_direct_publication_handles_delivery');
  assert.equal(telegramCalled,false,'the manual CEO-approval Telegram ping must never fire for a LIVE record once direct publication owns it');
});

test('a LIVE record still goes through the normal manual-review Telegram ping when live direct publication is disabled',async()=>{
  let telegramCalled=false;
  const record={recordId:'live-record-2',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',observedAt:'2026-07-21T12:00:00.000Z',publication:{live:true,status:'LIVE',kickoff:null},telegram:{sent:false,reviewRequested:false},auditTrail:[]};
  const dependencies={
    persistShadowPickRecord:async(_env,input)=>({ok:true,persisted:true,key:'betpro:shadow:picks:live-record-2',record}),
    sendPendingReviewTelegram:async()=>{telegramCalled=true;return{ok:true,messageId:1,chatId:'2',reviewId:'r1'};}
  };
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true',BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED:'false'},
    bestPick:validPick({fixture:{home:'Equipo Local',away:'Equipo Visitante',status:'LIVE',live:true}}),
    options:{now:'2026-07-21T12:00:10.000Z'},dependencies
  });
  assert.equal(result.ok,true);
  assert.equal(result.reviewRequested,true);
  assert.equal(telegramCalled,true);
});

test('a PREMATCH record is unaffected by live direct publication being enabled',async()=>{
  let telegramCalled=false;
  const record={recordId:'prematch-record-1',state:'SHADOW_PENDING_HUMAN_REVIEW',createdAt:'2026-07-21T12:00:10.000Z',publication:{live:false,status:'PRE_MATCH',kickoff:'2026-07-21T18:00:00.000Z'},telegram:{sent:false,reviewRequested:false},auditTrail:[]};
  const dependencies={
    persistShadowPickRecord:async(_env,input)=>({ok:true,persisted:true,key:'betpro:shadow:picks:prematch-record-1',record}),
    sendPendingReviewTelegram:async()=>{telegramCalled=true;return{ok:true,messageId:1,chatId:'2',reviewId:'r1'};}
  };
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true',BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED:'true'},
    bestPick:validPick(),options:{now:'2026-07-21T12:00:10.000Z'},dependencies
  });
  assert.equal(result.ok,true);
  assert.equal(result.reviewRequested,true);
  assert.equal(telegramCalled,true,'prematch must keep going through manual review regardless of the live-only direct publication flag');
});
