import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSeriesFormat,normalizeRecord} from '../../src/intelligence/rapid-sports-history-warehouse.js';
import {compatibleSeries} from '../../src/intelligence/rapid-sports-derived-market-evidence.js';

test('normalizes explicit BO3/BO5 provider metadata without guessing',()=>{
  assert.equal(normalizeSeriesFormat({bestOf:3}),'BO3');
  assert.equal(normalizeSeriesFormat({seriesFormatRaw:'Best of 5'}),'BO5');
  assert.equal(normalizeSeriesFormat({}),'UNKNOWN');
});

test('settled esports score can label observed historical series length only',()=>{
  const r=normalizeRecord('esports',{eventId:'h1',competition:'Valorant Test',homeTeam:'A',awayTeam:'B',score:{home:2,away:1}});
  assert.equal(r.seriesFormat,'BO3_OBSERVED');
  assert.equal(r.seriesFormatExplicit,false);
});

test('explicit current BO3 excludes BO5 historical rows while allowing observed BO3',()=>{
  const current={sport:'esports',seriesFormat:'BO3',seriesFormatExplicit:true};
  assert.equal(compatibleSeries({seriesFormat:'BO3'},current),true);
  assert.equal(compatibleSeries({seriesFormat:'BO3_OBSERVED'},current),true);
  assert.equal(compatibleSeries({seriesFormat:'BO5'},current),false);
  assert.equal(compatibleSeries({seriesFormat:'BO5_OBSERVED'},current),false);
});

test('unknown current series format never fabricates a BO class',()=>{
  const current={sport:'esports',seriesFormat:'UNKNOWN',seriesFormatExplicit:false};
  assert.equal(compatibleSeries({seriesFormat:'BO3'},current),true);
  assert.equal(compatibleSeries({seriesFormat:'BO5'},current),true);
});

// 2026-09-13 (explicit CEO order: "rebusca... alcanza el nivel máximo posible"): table tennis
// used to hardcode seriesFormat/seriesFormatExplicit to 'N/A' -- a settled match always plays
// every set to completion, so its real final score unambiguously proves the real best-of-N
// format, exactly like esports' observedSeriesFormatFromScore() already does.
test('a settled table-tennis score is labeled with its real observed best-of-N format, and is never marked explicit',()=>{
  const bo5=normalizeRecord('table_tennis',{eventId:'tt1',competition:'Setka Cup',homeTeam:'A',awayTeam:'B',homeScore:3,awayScore:1});
  assert.equal(bo5.seriesFormat,'BO5_OBSERVED');
  assert.equal(bo5.seriesFormatExplicit,false);
  const bo3=normalizeRecord('table_tennis',{eventId:'tt2',competition:'Setka Cup',homeTeam:'A',awayTeam:'B',homeScore:2,awayScore:0});
  assert.equal(bo3.seriesFormat,'BO3_OBSERVED');
});

test('a real best-of-7 result (4 sets won) is recognized, for esports and table tennis alike',()=>{
  const esports=normalizeRecord('esports',{eventId:'e1',competition:'Dota Test',homeTeam:'A',awayTeam:'B',homeScore:4,awayScore:2});
  assert.equal(esports.seriesFormat,'BO7_OBSERVED');
  const tt=normalizeRecord('table_tennis',{eventId:'tt3',competition:'Liga Pro',homeTeam:'A',awayTeam:'B',homeScore:4,awayScore:1});
  assert.equal(tt.seriesFormat,'BO7_OBSERVED');
});

test('an unsettled table-tennis event genuinely has no observed format yet -- never fabricated',()=>{
  const upcoming=normalizeRecord('table_tennis',{eventId:'tt4',competition:'Setka Cup',homeTeam:'A',awayTeam:'B'});
  assert.equal(upcoming.seriesFormat,'UNKNOWN');
  assert.equal(upcoming.seriesFormatExplicit,false);
});
