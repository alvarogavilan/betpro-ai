import test from 'node:test';
import assert from 'node:assert/strict';
import {rankPrematchMarkets,preparePrematchPick} from '../src/intelligence/prematch-market-intelligence.js';
import {buildShadowLedgerRequest} from '../scripts/first-pick-watch-normalize.mjs';

function candidate(overrides={}){
  return {
    eventId:'incheon-jeonbuk',fixtureId:'fixture-k1',homeTeam:'Incheon United',awayTeam:'Jeonbuk Hyundai Motors',
    market:'match_winner',selection:'home',price:3.25,bet365Verified:true,modelProbability:.34,confidence:62,stability:58,evidenceQuality:70,
    historicalContext:{sampleSize:18,recentSample:{homeMatches:5,awayMatches:5}},
    sportingAnalysis:{summary:'Incheon concede menos ocasiones claras como local y Jeonbuk reduce su producción ofensiva fuera de casa.'},
    marketAnalysis:{bookmakers:12,modelProbability:.34},
    committee:{approved:true,vetoes:[]},risks:['La superioridad territorial puede no traducirse en goles.'],
    ...overrides
  };
}

test('a non-1X2 market beats result when its evidence and edge are stronger',()=>{
  const resultPick=candidate();
  const corners=candidate({market:'corners',selection:'over',price:1.95,modelProbability:.63,confidence:82,stability:84,evidenceQuality:91,
    historicalContext:{sampleSize:24,recentSample:{homeMatches:8,awayMatches:8}},
    sportingAnalysis:{summary:'Ambos equipos sostienen ataques por fuera y generan una frecuencia alta de centros bloqueados y córners.'},
    marketAnalysis:{bookmakers:16,modelProbability:.63}});
  const ranking=rankPrematchMarkets({candidates:[resultPick,corners],bestPick:resultPick});
  assert.equal(ranking.selected.candidate.market,'corners');
  assert.equal(ranking.selected.family,'corners');
  assert.equal(ranking.familiesConsidered.includes('result'),true);
  assert.equal(ranking.familiesConsidered.includes('corners'),true);
  assert.equal(ranking.coverageWarning,null);
});

test('professional narrative explains evidence, price and discarded markets',()=>{
  const resultPick=candidate();
  const totals=candidate({market:'totals',selection:'under',price:2.05,modelProbability:.57,confidence:80,stability:82,evidenceQuality:90,
    historicalContext:{sampleSize:22,recentSample:{homeMatches:7,awayMatches:7}},
    sportingAnalysis:{summary:'Los dos equipos presentan ritmos bajos y poca presencia sostenida en el área cuando el marcador permanece igualado.'},
    marketAnalysis:{bookmakers:15,modelProbability:.57}});
  const prepared=preparePrematchPick({candidates:[resultPick,totals],bestPick:resultPick});
  assert.equal(prepared.pick.market,'totals');
  assert.match(prepared.pick.sportsThesis,/no parte de elegir un ganador por defecto/i);
  assert.match(prepared.pick.sportsThesis,/cuota implica aproximadamente/i);
  assert.match(prepared.pick.sportsThesis,/Se descartaron otras opciones/i);
  assert.ok(prepared.pick.sportsThesis.length>350);
});

test('prematch watcher blocks a report when only one market family was actually evaluated',()=>{
  const onlyResult=candidate();
  const normalized=buildShadowLedgerRequest({ready:true,bestPick:onlyResult,candidates:[onlyResult]});
  assert.equal(normalized.ready,false);
  assert.equal(normalized.diagnostic.stage,'PREMATCH_MARKET_INTELLIGENCE');
  assert.ok(normalized.diagnostic.blockers.includes('PREMATCH_MULTI_MARKET_COVERAGE_INSUFFICIENT'));
});

test('committee output is rebuilt in Spanish and generic English approval strings are not preserved',()=>{
  const resultPick=candidate({committee:{approved:true,votes:[{department:'historical',approved:true,reason:'Historical sample available.'}],vetoes:[]}});
  const btts=candidate({market:'btts',selection:'yes',price:1.9,modelProbability:.61,confidence:84,stability:79,evidenceQuality:88,
    historicalContext:{sampleSize:20,recentSample:{homeMatches:6,awayMatches:6}},
    sportingAnalysis:{summary:'Ambos ataques llegan con volumen suficiente y las dos defensas permiten ocasiones dentro del área.'},
    marketAnalysis:{bookmakers:14,modelProbability:.61},committee:{approved:true,vetoes:[]}});
  const normalized=buildShadowLedgerRequest({ready:true,bestPick:resultPick,candidates:[resultPick,btts]});
  assert.equal(normalized.ready,true);
  const proposal=normalized.request.proposal;
  assert.equal(proposal.candidate.market,'btts');
  const reasons=proposal.committee.votes.map(v=>v.reason).join(' ');
  assert.doesNotMatch(reasons,/Historical sample available|Selection-specific|non-empty form evidence/i);
  assert.match(reasons,/revisión histórica|muestra histórica/i);
  assert.ok(proposal.sportsThesis.length>350);
});
