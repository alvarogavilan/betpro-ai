import test from 'node:test';
import assert from 'node:assert/strict';
import {CORE_EDITORIAL_PRINCIPLES,learningEntry,validateLearningEntry} from '../src/editorial/editorial-learning-library.js';

test('accepts a traceable lawful learning entry',()=>{
  const result=learningEntry({
    id:'social-hook-001',domain:'x_copy',sourceType:'official_platform_guidance',title:'Hooks with evidence',
    provenance:{reference:'official-guidance:example',author:'Platform documentation',year:2026},
    principle:'La primera frase debe exponer la lectura diferencial o el dato más relevante sin prometer resultados ni ocultar el riesgo.',
    appliesTo:['x','telegram_free'],prohibitedUses:['garantías','urgencia artificial'],validationTests:['incluye dato verificable','no contiene promesas'],confidence:0.9
  });
  assert.equal(result.ok,true);
  assert.equal(result.entry.status,'CANDIDATE');
});

test('rejects unattributed or ungoverned knowledge',()=>{
  const result=validateLearningEntry({domain:'x_copy',sourceType:'unknown',principle:'texto corto'});
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('PROVENANCE_REQUIRED'));
  assert.ok(result.blockers.includes('VALID_SOURCE_TYPE_REQUIRED'));
  assert.ok(result.blockers.includes('SUBSTANTIVE_PRINCIPLE_REQUIRED'));
});

test('core library requires evidence, market specificity, risk and lawful learning',()=>{
  const ids=CORE_EDITORIAL_PRINCIPLES.map(item=>item.id);
  for(const id of ['evidence-before-persuasion','market-specific-proof','risk-equal-prominence','channel-native-copy','no-copyright-copying'])assert.ok(ids.includes(id));
});