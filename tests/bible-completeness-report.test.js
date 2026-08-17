import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_BIBLE_SECTIONS } from '../src/intelligence/canonical-bible-sections.js';
import { buildBibleCompletenessReport, sectionDiagnostic } from '../src/intelligence/bible-completeness-report.js';
import { handleInteractiveBibleAdmin } from '../src/intelligence/interactive-bible-admin.js';

const NOW=Date.parse('2026-07-20T21:00:00.000Z');

test('canonical Bible is complete and fresh against the current required registry',()=>{
  const report=buildBibleCompletenessReport(CANONICAL_BIBLE_SECTIONS,{nowMs:NOW,staleAfterDays:30});
  assert.equal(report.ok,true);
  assert.equal(report.sectionCount,5);
  assert.equal(report.completeSections,5);
  assert.equal(report.incompleteSections,0);
  assert.equal(report.staleSections,0);
  assert.deepEqual(report.missingRequiredSectionIds,[]);
  assert.deepEqual(report.duplicateSectionIds,[]);
  assert.deepEqual(report.blockers,[]);
});

test('reports missing, duplicate, incomplete and stale sections explicitly',()=>{
  const sections=[
    {...CANONICAL_BIBLE_SECTIONS[0],updatedAt:'2026-01-01'},
    {...CANONICAL_BIBLE_SECTIONS[0],body:'too short',references:[],tags:[]}
  ];
  const report=buildBibleCompletenessReport(sections,{nowMs:NOW,staleAfterDays:30});
  assert.equal(report.ok,false);
  assert.ok(report.blockers.includes('BIBLE_REQUIRED_SECTIONS_MISSING'));
  assert.ok(report.blockers.includes('BIBLE_DUPLICATE_SECTION_IDS'));
  assert.ok(report.blockers.includes('BIBLE_SECTIONS_INCOMPLETE'));
  assert.ok(report.blockers.includes('BIBLE_SECTIONS_STALE'));
  assert.deepEqual(report.duplicateSectionIds,['immutable-pick-flow']);
  assert.ok(report.missingRequiredSectionIds.includes('safety-boundaries'));
});

test('section diagnostics never hide absent provenance or update dates',()=>{
  const row=sectionDiagnostic({id:'test',title:'Test',body:'x'.repeat(100)},NOW,30);
  assert.equal(row.complete,false);
  for(const blocker of ['SECTION_SOURCE_REQUIRED','SECTION_UPDATED_AT_REQUIRED','SECTION_REFERENCES_REQUIRED','SECTION_TAGS_REQUIRED'])assert.ok(row.blockers.includes(blocker));
});

test('protected Bible query includes a read-only completeness report',async()=>{
  const response=await handleInteractiveBibleAdmin(new Request('https://worker/api/admin/bible/query?q=picks&staleAfterDays=365',{headers:{'x-admin-token':'admin'}}),{BETPRO_ADMIN_TOKEN:'admin'});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.readOnly,true);
  assert.equal(body.externalEffectsExecuted,false);
  assert.equal(body.completeness.ok,true);
  assert.equal(body.completeness.version,'betpro-bible-completeness-v1');
  assert.equal(body.completeness.sectionCount,5);
});