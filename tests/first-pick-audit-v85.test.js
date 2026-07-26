import assert from 'node:assert/strict';
import test from 'node:test';
import {auditCandidate,blockerStage,buildFirstPickAudit,buildPublicFirstPickAuditSummary,dominantBlocker,feedCandidates} from '../src/operations/first-pick-audit-admin.js';

test('maps blockers to the first failed governed stage',()=>{
  assert.equal(blockerStage('BET365_LIVE_CATALOG_EMPTY'),'BET365');
  assert.equal(blockerStage('API_FOOTBALL_RATE_LIMITED'),'LIVE_STATS');
  assert.equal(blockerStage('MISSING_HISTORICAL_EVIDENCE'),'HISTORICAL');
  assert.equal(blockerStage('COMMITTEE_VETO_VALUE'),'VALUE');
  assert.equal(blockerStage('PENDING_HUMAN_REVIEW_NOT_REACHED'),'HUMAN_REVIEW');
  assert.equal(blockerStage('PRIVATE_REVIEW_RECEIPT_REQUIRED'),'TELEGRAM');
});

test('audits one candidate without relaxing later gates',()=>{
  const result=auditCandidate({id:'pick-1',eventId:'fixture-1',fixtureName:'Home vs Away',market:{name:'Total Goals',selection:'Over',line:2.5,period:'FULL_TIME'},odds:{bet365:1.95,bet365Verified:true},value:0.061,edge:0.035,confidence:82,blockers:['MISSING_SPORTING_EVIDENCE','COMMITTEE_REJECTED']});
  assert.equal(result.firstFailedStage,'SPORTING');
  assert.equal(result.firstBlocker,'MISSING_SPORTING_EVIDENCE');
  assert.equal(result.stages.find(stage=>stage.key==='BET365').status,'PASSED');
  assert.equal(result.stages.find(stage=>stage.key==='SPORTING').status,'FAILED');
  assert.equal(result.stages.find(stage=>stage.key==='COMMITTEE').status,'NOT_REACHED');
  assert.equal(result.readyForHumanReview,false);
});

test('never marks the full pipeline passed without explicit human-review state',()=>{
  const result=auditCandidate({id:'pick-2',eventId:'fixture-2',market:{name:'1X2',selection:'HOME'},odds:{bet365:2.1,bet365Verified:true},status:'COMMITTEE_APPROVED'});
  assert.equal(result.firstFailedStage,'HUMAN_REVIEW');
  assert.equal(result.firstBlocker,'PENDING_HUMAN_REVIEW_NOT_REACHED');
  assert.equal(result.stages.find(stage=>stage.key==='COMMITTEE').status,'PASSED');
  assert.equal(result.stages.find(stage=>stage.key==='HUMAN_REVIEW').status,'FAILED');
  assert.equal(result.readyForHumanReview,false);
});

test('recognizes explicit pending human review',()=>{
  const result=auditCandidate({id:'pick-3',eventId:'fixture-3',market:{name:'BTTS',selection:'YES'},odds:{bet365:1.9,bet365Verified:true},status:'PENDING_HUMAN_REVIEW'});
  assert.equal(result.firstFailedStage,null);
  assert.equal(result.readyForHumanReview,true);
});

test('deduplicates persisted candidates and includes best pick once',()=>{
  assert.deepEqual(feedCandidates({bestPick:{id:'a'},picks:[{id:'a'},{id:'a'}],rejected:[{id:'b'}]}).map(item=>item.id),['a','b']);
});

test('reports the dominant bottleneck and nearest candidate',()=>{
  const audit=buildFirstPickAudit({feed:{picks:[{id:'a',market:{name:'1X2',selection:'HOME'},odds:{bet365:2,bet365Verified:true},confidence:90,blockers:['MISSING_HISTORICAL_EVIDENCE']},{id:'b',market:{name:'BTTS',selection:'YES'},odds:{bet365:1.8,bet365Verified:true},confidence:70,blockers:['MISSING_HISTORICAL_EVIDENCE']},{id:'c',market:{name:'Totals',selection:'OVER',line:2.5},blockers:['BET365_QUOTE_REQUIRED']}]},status:{pickLanes:{prematch:{nearestBlocker:'MISSING_HISTORICAL_EVIDENCE'},live:{nearestBlocker:'BET365_LIVE_CATALOG_EMPTY'}}}});
  assert.equal(audit.summary.candidatesAudited,3);
  assert.equal(audit.summary.dominantBlocker.stage,'HISTORICAL');
  assert.equal(audit.summary.dominantBlocker.count,2);
  assert.equal(audit.summary.nearestCandidate.id,'a');
  assert.equal(audit.safety.providerCalls,0);
});

test('public summary exposes blockers but no candidate identity or odds',()=>{
  const audit=buildFirstPickAudit({feed:{picks:[{id:'secret-id',fixtureName:'Secret Home vs Secret Away',market:{name:'1X2',selection:'HOME'},odds:{bet365:2.4,bet365Verified:true},blockers:['MISSING_HISTORICAL_EVIDENCE']}]}});
  const summary=buildPublicFirstPickAuditSummary(audit);
  const encoded=JSON.stringify(summary);
  assert.equal(summary.summary.nearestCandidate.firstFailedStage,'HISTORICAL');
  assert.equal(summary.summary.nearestCandidate.firstBlocker,'MISSING_HISTORICAL_EVIDENCE');
  assert.equal(encoded.includes('secret-id'),false);
  assert.equal(encoded.includes('Secret Home'),false);
  assert.equal(encoded.includes('2.4'),false);
  assert.equal(summary.safety.redacted,true);
});

test('dominant blocker is explicit when there are no candidates',()=>{
  assert.deepEqual(dominantBlocker([]),{stage:'NO_CANDIDATES',count:0,total:0,share:0});
});

test('recognizes a real canonical pick as ready without fabricating a BET365/evidence blocker',()=>{
  // Realistic shape produced by buildCanonicalPick() (src/orchestration/pick-pipeline-orchestrator.js):
  // Bet365 verification lives at odds.referenceBookmakerVerified/odds.verified, never
  // candidate.bet365Verified or candidate.odds.bet365Verified. Evidence lives nested at
  // candidate.dossier.evidence.{historical,sporting,market} (buildMatchDossier's evidencePacket),
  // never candidate.evidence. Real discard/pass-through reason codes live at
  // candidate.reasonCodes/candidate.blockedReasons (applyGate), never candidate.blockers.
  const realCandidate={
    id:'CONSENSUS-EV1-match_winner-home',eventId:'EV1',
    fixtureName:'Home vs Away',
    market:{name:'match_winner',selection:'home',line:null,period:'full_match'},
    odds:{referenceBookmaker:'Bet365',referenceBookmakerOdd:2.1,referenceBookmakerVerified:true,verified:true},
    dossier:{evidence:{historical:{headToHead:{matches:5}},sporting:{homeForm:{matches:5},awayForm:{matches:5}},market:{market:'match_winner',selection:'home'}},committee:{approved:true,vetoes:[],missingEvidence:[]}},
    committee:{approved:true,vetoes:[]},
    reasonCodes:[],blockedReasons:[],
    confidence:82,value:0.06,edge:0.04,
    status:'PENDING_HUMAN_REVIEW'
  };
  const result=auditCandidate(realCandidate);
  assert.equal(result.blockers.includes('BET365_QUOTE_REQUIRED'),false);
  assert.equal(result.blockers.includes('MISSING_HISTORICAL_EVIDENCE'),false);
  assert.equal(result.blockers.includes('MISSING_SPORTING_EVIDENCE'),false);
  assert.equal(result.blockers.includes('MISSING_MARKET_EVIDENCE'),false);
  assert.equal(result.firstFailedStage,null);
  assert.equal(result.readyForHumanReview,true);
});

test('surfaces the real discard reason from reasonCodes/blockedReasons, not just legacy blockers',()=>{
  const discarded={
    id:'CONSENSUS-EV2-match_winner-home',eventId:'EV2',
    market:{name:'match_winner',selection:'home'},
    odds:{referenceBookmakerVerified:true,verified:true},
    reasonCodes:['MISSING_SPORTING_EVIDENCE'],blockedReasons:['MISSING_SPORTING_EVIDENCE'],
    status:'BLOCKED'
  };
  const result=auditCandidate(discarded);
  assert.equal(result.firstFailedStage,'SPORTING');
  assert.equal(result.firstBlocker,'MISSING_SPORTING_EVIDENCE');
  assert.equal(result.readyForHumanReview,false);
});
