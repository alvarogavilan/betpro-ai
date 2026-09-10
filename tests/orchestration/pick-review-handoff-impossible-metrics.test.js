// 2026-07-30 CRITICAL SAFETY INCIDENT: a Gremio vs Club Bolivar match_winner/draw
// candidate reached PENDING_HUMAN_REVIEW and Telegram with mathematically
// impossible, self-contradictory metrics: ownProbability 0.0%, fairOdds 0,
// expectedValue -100%, edge -19.0% (against a 19.0% implied probability),
// dataQuality 0.0%, "Empate 0" (a line rendered onto a lineless 1X2 selection),
// confidence 92.56% sitting right next to the broken fields, and vetoes:none /
// "selección válida" reported despite the contradictions. This payload
// (redacted team/competition, real shape) must always be rejected before
// Shadow Ledger persistence or Telegram, never merely "improved" to pass.
const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick,handoffBestPickToPrivateReview}=require('../../src/orchestration/pick-review-handoff');

function incidentPayload(overrides={}){
  return {
    id:'pick-incident-gremio-bolivar-match_winner-draw',
    eventId:'incident-fixture-1',
    competition:'Copa Libertadores',
    fixture:{home:'Gremio',away:'Club Bolivar',kickoff:'2026-07-31T00:00:00.000Z',status:'PRE_MATCH'},
    // Root cause #1: line=0 is meaningless for match_winner (1X2 has no line) but
    // was carried through and concatenated onto the selection label ("Empate 0").
    market:{name:'match_winner',selection:'Empate',line:0},
    odds:{price:5.263157894736842,referenceBookmaker:'Bet365',referenceBookmakerOdd:5.263157894736842,referenceBookmakerOddTimestamp:'2026-07-30T12:00:00.000Z',referenceBookmakerVerified:true,bestAvailableOdd:5.3,bestAvailableBookmaker:'Pinnacle'},
    // Root cause #2: modelProbability (ownProbability) resolves to a real 0 --
    // not "unavailable" -- so edge/EV formulas silently compute -19%/-100%
    // instead of staying null, while confidence (a separately, correctly-wired
    // field) still shows a real, unrelated 92.56%.
    intelligence:{confidencePct:92.56,riskPct:20,modelProbability:0,fairOdds:0},
    availableOdds:[{bookmaker:'Bet365',odd:5.263157894736842},{bookmaker:'Pinnacle',odd:5.3}],
    consensusTrace:{dispersionPct:0.02,rangePct:0.03},
    sportsThesis:'El empate concentra probabilidad deportiva relevante en un cruce parejo entre Gremio y Club Bolivar, con forma reciente equilibrada y contexto competitivo similar entre ambos equipos.',
    strengths:['Forma reciente equilibrada entre ambos equipos.'],
    risks:['El resultado de un empate depende de variables de bajo control, como errores puntuales.'],
    evidence:{
      historical:{sampleSize:18,headToHead:{matches:5}},
      sporting:{homeForm:{matches:9},awayForm:{matches:9}},
      market:{market:'match_winner',selection:'draw',bookmakers:2,bet365Reference:{decimalOdd:5.263157894736842}},
      currentTeamNews:{verified:true,sources:['official']}
    },
    // Root cause #3: committee claims approval/no vetoes without any itemized
    // per-department vote -- a hollow "alternatives compared" / "vetoes: none"
    // claim, not a real multidisciplinary review.
    committee:{approved:true,vetoes:[],risks:['El resultado de un empate depende de variables de bajo control, como errores puntuales.'],thesis:'El empate concentra probabilidad deportiva relevante en un cruce parejo entre Gremio y Club Bolivar, con forma reciente equilibrada y contexto competitivo similar entre ambos equipos.'},
    dossier:{
      eventId:'incident-fixture-1',competition:'Copa Libertadores',
      evidence:{
        historical:{sampleSize:18,headToHead:{matches:5}},
        sporting:{homeForm:{matches:9},awayForm:{matches:9}},
        market:{market:'match_winner',selection:'draw',bookmakers:2,bet365Reference:{decimalOdd:5.263157894736842}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],risks:['El resultado de un empate depende de variables de bajo control, como errores puntuales.'],thesis:'El empate concentra probabilidad deportiva relevante en un cruce parejo entre Gremio y Club Bolivar, con forma reciente equilibrada y contexto competitivo similar entre ambos equipos.'}
    },
    source:{opportunity:{eventId:'incident-fixture-1',market:'match_winner',selection:'draw',line:0,quoteTimestamp:'2026-07-30T12:00:00.000Z',modelProbability:0,fairOdds:0,edge:0,expectedValue:0}},
    generatedAt:'2026-07-30T12:00:05.000Z',
    ...overrides
  };
}

test('FAIL-BEFORE reproduction: the exact redacted incident payload is mathematically impossible',()=>{
  const pick=incidentPayload();
  const referenceOdd=pick.odds.referenceBookmakerOdd,impliedProbability=1/referenceOdd;
  assert.ok(Math.abs(impliedProbability-0.19)<0.001,'sanity: implied probability must match the reported 19.0%');
});

test('rejects the incident payload before Shadow Ledger persistence or Telegram',async()=>{
  let persisted=false,sent=false;
  const result=await handoffBestPickToPrivateReview({
    env:{BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED:'true'},bestPick:incidentPayload(),
    dependencies:{persistShadowPickRecord:async()=>{persisted=true;},sendPendingReviewTelegram:async()=>{sent=true;}}
  });
  assert.equal(result.ok,false);
  assert.equal(result.stage,'validation');
  assert.equal(result.blockers.includes('OWN_PROBABILITY_NOT_POSITIVE'),true);
  assert.equal(result.blockers.includes('FAIR_ODDS_INVALID'),true);
  assert.equal(result.blockers.includes('EXPECTED_VALUE_NOT_POSITIVE'),true);
  assert.equal(result.blockers.includes('EDGE_NOT_POSITIVE'),true);
  assert.equal(result.blockers.includes('LINE_NOT_APPLICABLE_TO_SELECTION'),true);
  assert.equal(persisted,false,'must never reach Shadow Ledger');
  assert.equal(sent,false,'must never reach Telegram');
});

test('a confidence score incompatible with zeroed diagnostics is independently flagged',()=>{
  const result=proposalFromCanonicalPick(incidentPayload(),{now:'2026-07-30T12:00:10.000Z'});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('CONFIDENCE_INCONSISTENT_WITH_DIAGNOSTICS'),true);
  assert.equal(result.blockers.includes('DATA_QUALITY_NOT_POSITIVE'),true);
});

test('PASS-AFTER control: a genuinely consistent match_winner candidate clears every impossible-metrics gate, but is still ANALYSIS_ONLY (P0 2026-09-10, Fenerbahce vs AS Roma directive) -- it must never reach PENDING_HUMAN_REVIEW',()=>{
  const result=proposalFromCanonicalPick(incidentPayload({
    market:{name:'match_winner',selection:'Home'},
    intelligence:{confidencePct:66,riskPct:35,modelProbability:32,fairOdds:2.6,dataQuality:78},
    committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente.'},{department:'sporting',approved:true,reason:'Forma reciente favorable.'},{department:'market',approved:true,reason:'Bet365 y consenso verificado.'}],risks:['El rendimiento puede variar frente a la producción esperada.'],thesis:'Gremio llega con mejor producción ofensiva reciente frente a Club Bolivar, con contexto táctico favorable y precio Bet365 por encima de la cuota justa estimada por el modelo.'},
    dossier:{
      eventId:'incident-fixture-1',competition:'Copa Libertadores',
      evidence:{
        historical:{sampleSize:18,headToHead:{matches:5}},
        sporting:{homeForm:{matches:9},awayForm:{matches:9}},
        market:{market:'match_winner',selection:'home',bookmakers:3,bet365Reference:{decimalOdd:2.6}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente.'},{department:'sporting',approved:true,reason:'Forma reciente favorable.'},{department:'market',approved:true,reason:'Bet365 y consenso verificado.'}],risks:['El rendimiento puede variar frente a la producción esperada.'],thesis:'Gremio llega con mejor producción ofensiva reciente frente a Club Bolivar, con contexto táctico favorable y precio Bet365 por encima de la cuota justa estimada por el modelo.'}
    },
    source:{opportunity:{eventId:'incident-fixture-1',market:'match_winner',selection:'home',quoteTimestamp:'2026-07-30T12:00:00.000Z'}},
  }),{now:'2026-07-30T12:00:10.000Z'});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['MATCH_WINNER_ANALYSIS_ONLY_POLICY'],'a match_winner candidate perfect on every other gate must be blocked by exactly the ANALYSIS_ONLY policy -- proving the other gates truly passed and this is the sole reason for NO PICK');
  assert.equal(result.proposal,null);
});

test('the same candidate, re-labeled as a modeled derived market (total_corners), clears every gate including ANALYSIS_ONLY and reaches PENDING_HUMAN_REVIEW',()=>{
  const result=proposalFromCanonicalPick(incidentPayload({
    market:{name:'total_corners',selection:'Over',line:9.5},
    intelligence:{confidencePct:66,riskPct:35,modelProbability:32,fairOdds:2.6,dataQuality:78},
    committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente.'},{department:'sporting',approved:true,reason:'Forma reciente favorable.'},{department:'market',approved:true,reason:'Bet365 y consenso verificado.'}],risks:['El rendimiento puede variar frente a la producción esperada.'],thesis:'Gremio llega con mejor producción ofensiva reciente frente a Club Bolivar, con contexto táctico favorable y precio Bet365 por encima de la cuota justa estimada por el modelo.'},
    dossier:{
      eventId:'incident-fixture-1',competition:'Copa Libertadores',
      evidence:{
        historical:{sampleSize:18,headToHead:{matches:5}},
        sporting:{homeForm:{matches:9},awayForm:{matches:9}},
        market:{market:'total_corners',selection:'over',line:9.5,bookmakers:3,bet365Reference:{decimalOdd:2.6}},
        news:{verified:true,sources:['official']}
      },
      committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente.'},{department:'sporting',approved:true,reason:'Forma reciente favorable.'},{department:'market',approved:true,reason:'Bet365 y consenso verificado.'}],risks:['El rendimiento puede variar frente a la producción esperada.'],thesis:'Gremio llega con mejor producción ofensiva reciente frente a Club Bolivar, con contexto táctico favorable y precio Bet365 por encima de la cuota justa estimada por el modelo.'}
    },
    source:{opportunity:{eventId:'incident-fixture-1',market:'total_corners',selection:'over',line:9.5,quoteTimestamp:'2026-07-30T12:00:00.000Z'}},
  }),{now:'2026-07-30T12:00:10.000Z'});
  assert.equal(result.ok,true);
  assert.equal(result.proposal.status,'PENDING_HUMAN_REVIEW');
});
