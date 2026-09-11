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
