import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPendingReviewMessage } from '../../src/operations/private-telegram-pick-admin.js';

function publication(overrides={}){
  return {
    homeTeam:'Equipo Local',awayTeam:'Equipo Visitante',competition:'Liga de prueba',kickoff:'2026-07-21T18:00:00.000Z',status:'PRE_MATCH',
    market:'match_winner',selection:'home',odds:2,bookmaker:'Bet365',bet365Verified:true,committeeApproved:true,
    modelProbability:0.58,impliedProbability:0.5,edge:0.08,expectedValue:0.16,fairOdds:1.724137931,minimumAcceptableOdd:1.9,
    bestAvailableOdds:2.06,bestAvailableBookmaker:'Pinnacle',confidence:72,risk:31,dataQuality:91,
    availableOdds:[{bookmaker:'Bet365',odd:2},{bookmaker:'Pinnacle',odd:2.06},{bookmaker:'10Bet',odd:1.98}],
    consensusTrace:{dispersionPct:0.03,rangePct:0.05},
    sportsThesis:'El equipo local presenta mejor producción ofensiva reciente, mayor continuidad táctica y un precio Bet365 superior a la cuota justa derivada del modelo.',
    strengths:['Mayor producción ofensiva reciente','Continuidad táctica','Precio por encima de la cuota justa'],
    risks:['La eficacia puede desviarse de la producción esperada','Una baja de última hora obligaría a revisar la tesis'],
    evidence:{
      historical:{sampleSize:32,recentSample:{homeMatches:12,awayMatches:12},headToHead:{matches:8}},
      sporting:{shots:29,shotsOnTarget:11,corners:9,recentForm:'favorable',homeAdvantage:true},
      market:{bookmakers:3,impliedProbability:0.5,modelProbability:0.58,edge:0.08,dispersionPct:0.03},
      currentTeamNews:{verified:true,sources:['official']}
    },
    marketComparison:{requiredFamilies:3,actualFamilies:3,ranked:[{market:'match_winner',odds:2,modelProbability:0.58,edge:0.08,expectedValue:0.16}],discarded:[{market:'draw_no_bet',odds:1.5,modelProbability:0.66,reason:'edge_inferior'},{market:'double_chance',odds:1.25,modelProbability:0.82,reason:'expected_value_inferior'}]},
    marketSelectionReason:'El resultado final conserva el mejor equilibrio cuantitativo entre probabilidad, precio, edge, valor esperado y riesgo.',
    discardedMarkets:[{market:'draw_no_bet',reason:'Edge inferior al mercado seleccionado.'},{market:'double_chance',reason:'Valor esperado insuficiente para el precio ofrecido.'}],
    committee:{approved:true,vetoes:[],votes:[{department:'historical',approved:true,reason:'Muestra suficiente y contextualizada.'},{department:'sporting',approved:true,reason:'Tesis respaldada por forma y producción.'},{department:'market',approved:true,reason:'Bet365 y consenso de tres operadores verificados.'},{department:'risk',approved:true,reason:'Riesgos documentados y precio mínimo definido.'}]},
    ...overrides,
  };
}

test('private review displays the complete grounded quantitative profile',()=>{
  const pub=publication();
  const message=buildPendingReviewMessage({recordId:'record-q'},pub);
  assert.match(message,/Bet365 2 implica 50\.0%/);
  assert.match(message,/probabilidad propia es 58\.0%/i);
  assert.match(message,/edge documentado es 8\.0%/i);
  assert.match(message,/valor esperado es 16\.0%/i);
  assert.match(message,/cuota justa estimada es 1\.72/i);
  assert.match(message,/precio mínimo operativo registrado es 1\.9/i);
  assert.match(message,/mejor cuota observable es 2\.06 en Pinnacle/i);
  assert.match(message,/profundidad contrastada alcanza 3 operadores/i);
  assert.match(message,/dispersión del consenso es 3\.0%/i);
  // 2026-08-31 (commit 5fb4c834, "replace legacy empty review dossier with decision-first
  // format"): this metric is now inline prose in the LECTURA DE PRECIO paragraph, not its own
  // bolded "<label>:</b>" line.
  assert.match(message,/Calidad técnica del expediente 72\.0%/i);
  assert.match(message,/calidad de datos 91\.0%/i);
  assert.match(message,/riesgo cuantificado 31\.0%/i);
  assert.ok(message.length<4096,`rich private report length ${message.length} exceeds Telegram limit`);
});

test('missing optional metrics are omitted rather than rendered as undefined or NaN',()=>{
  const base=publication();
  const pub=publication({modelProbability:null,edge:null,expectedValue:null,fairOdds:null,minimumAcceptableOdd:null,bestAvailableOdds:null,bestAvailableBookmaker:'',dataQuality:null,consensusTrace:{},availableOdds:[],evidence:{...base.evidence,market:{bookmakers:3,impliedProbability:0.5}}});
  const message=buildPendingReviewMessage({recordId:'record-min'},pub);
  assert.doesNotMatch(message,/undefined|NaN|null/i);
  assert.match(message,/Bet365 2 implica 50\.0%/);
  assert.doesNotMatch(message,/probabilidad propia es/i);
  assert.doesNotMatch(message,/calidad de datos/i);
  assert.ok(message.length<4096);
});
