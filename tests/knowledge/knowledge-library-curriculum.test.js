const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root=path.resolve(__dirname,'../..');
const catalog=JSON.parse(fs.readFileSync(path.join(root,'docs/knowledge-library/catalog.json'),'utf8'));
const curriculum=JSON.parse(fs.readFileSync(path.join(root,'docs/knowledge-library/curriculum.json'),'utf8'));
const RIGHTS_READY=new Set(['RIGHTS_VERIFIED','RIGHTS_VERIFIED_WITH_ATTRIBUTION','RIGHTS_VERIFIED_NONCOMMERCIAL','US_PUBLIC_DOMAIN_VERIFIED_EU_REVIEW_REQUIRED','REFERENCE_ONLY_COPYRIGHTED','REFERENCE_ONLY_PENDING_FULL_RIGHTS_REVIEW']);

test('catalogue has unique, provenance-rich entries',()=>{
  const ids=catalog.items.map(item=>item.id);
  assert.equal(new Set(ids).size,ids.length);
  for(const item of catalog.items){
    assert.ok(item.id);
    assert.ok(item.title);
    assert.ok(item.sourceUrl?.startsWith('https://'));
    assert.ok(item.rights?.status);
    assert.ok(item.rights?.evidenceUrl?.startsWith('https://'));
    assert.ok(Array.isArray(item.rights?.allowedUse));
    assert.ok(Array.isArray(item.rights?.requirements));
    assert.equal(item.knowledge?.ingested,false,'catalog expansion must not pretend ingestion already happened');
  }
});

test('training-ready sources have reviewed rights and never imply full-text permission',()=>{
  for(const item of catalog.items.filter(entry=>entry.knowledge?.trainingReady===true)){
    assert.ok(RIGHTS_READY.has(item.rights.status),`${item.id} has unsupported rights state`);
    if(item.rights.status.includes('REFERENCE_ONLY')||item.rights.status.includes('EU_REVIEW_REQUIRED')){
      assert.notEqual(item.reading?.mode,'internal-full-text');
      assert.equal(item.knowledge.ingested,false);
    }
  }
});

test('every curriculum source exists and completion requires measurable evidence',()=>{
  const sourceIds=new Set(catalog.items.map(item=>item.id));
  for(const lane of curriculum.curricula){
    assert.equal(lane.status,'ASSIGNED_NOT_COMPLETED');
    assert.ok(lane.sourceIds.length>=2);
    for(const sourceId of lane.sourceIds)assert.ok(sourceIds.has(sourceId),`${lane.id} references missing ${sourceId}`);
    assert.ok(lane.assessment.quizScoreRequired>=curriculum.policy.minimumQuizScore);
    assert.ok(lane.assessment.practical.length>=40);
    assert.ok(lane.assessment.reviewerRole);
  }
});

test('MASTERED employee records are impossible without quiz, practical and reviewer evidence',()=>{
  for(const progress of curriculum.employeeProgress){
    if(progress.status!=='MASTERED')continue;
    assert.ok(Number(progress.quizScore)>=curriculum.policy.minimumQuizScore);
    assert.ok(progress.practicalEvidenceId);
    assert.ok(progress.reviewedBy);
    assert.ok(progress.reviewedAt);
  }
});