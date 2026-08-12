const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadStatus(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?exact=${sequence}`);}

test('private status distinguishes detected variants from exact Bet365 plus two-bookmaker consensus',async()=>{
  const {STATUS_VERSION,manualAuditLine,manualAuditSignature}=await loadStatus(),status={manualPrematchAudit:{status:'pending',dateMadrid:'2026-07-25',progress:{catalogEvents:100,examined:40,remaining:60,consensusEvents:4},provider:{peerDiscovery:{activeEvents:30,matchedEvents:20,eventsWithTwoPeers:10,maxCompletePeers:4}},comprehensiveMarketAnalysis:{familiesAnalyzed:12,quotesAnalyzed:1200,positiveValueOpportunities:5,exactConsensusCoverage:{autoEligibleIdentities:180,identitiesWithBet365:150,identitiesWithThreeCompleteBookmakers:42,identitiesMissingTwoPeers:138}},result:{picksReadyForReview:1}}};
  assert.equal(STATUS_VERSION,'betpro-pick-lanes-status-v16');
  const line=manualAuditLine(status);
  assert.match(line,/variantes exactas 180/);
  assert.match(line,/con Bet365 150/);
  assert.match(line,/Bet365\+2 casas 42/);
  assert.match(line,/sin 2 pares 138/);
  assert.match(line,/revisión 1/);
  const signature=manualAuditSignature(status);
  assert.equal(signature.exactWithThreeBooks,42);
  assert.equal(signature.exactMissingTwoPeers,138);
});
