import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIT_VERSION,
  CACHE_KEY,
  buildFirstPickAudit,
  handleFirstPickAuditAdmin
} from '../src/operations/first-pick-audit-admin.js';

const blocked={
  opportunityId:'OPP-1',
  eventId:'E-1',
  homeTeam:'Real Betis',
  awayTeam:'Sevilla',
  market:'both_teams_to_score',
  selection:'yes',
  bookmaker:'Bet365',
  odd:1.95,
  quoteTimestamp:'2026-07-25T20:00:00.000Z',
  blockedReasons:['MISSING_HISTORICAL_EVIDENCE']
};

test('builds a ranked first-pick audit with the exact first blocker',()=>{
  const audit=buildFirstPickAudit({
    source:'remote',
    ready:false,
    eventsReceived:2,
    opportunitiesAccepted:1,
    opportunitiesRejected:1,
    blockers:['MISSING_HISTORICAL_EVIDENCE'],
    blocked:[blocked],
    picks:[],
    rejectionReasons:{stale_quote:1},
    metrics:{providerError:null}
  });
  assert.equal(audit.version,AUDIT_VERSION);
  assert.equal(audit.summary.candidates,1);
  assert.equal(audit.summary.dominantBlocker,'MISSING_HISTORICAL_EVIDENCE');
  assert.equal(audit.nearestCandidate.candidateId,'OPP-1');
  assert.equal(audit.nearestCandidate.firstFailure.stage,'HISTORICAL_EVIDENCE');
  assert.equal(audit.nearestCandidate.firstFailure.reason,'MISSING_HISTORICAL_EVIDENCE');
  assert.equal(audit.safety.thresholdsChanged,false);
  assert.equal(audit.safety.decisionLogicChanged,false);
});

test('marks a real best pick as reaching human review',()=>{
  const pick={...blocked,opportunityId:'OPP-2',blockedReasons:[],status:'PENDING_HUMAN_REVIEW'};
  const audit=buildFirstPickAudit({ready:true,bestPick:pick,picks:[pick],blocked:[],metrics:{providerError:null}});
  assert.equal(audit.summary.picksReady,1);
  assert.equal(audit.nearestCandidate.firstFailure,null);
  assert.equal(audit.nearestCandidate.stages.at(-1).status,'PASSED');
});

test('admin endpoint is authenticated and reads the persisted pipeline result',async()=>{
  const env={
    BETPRO_ADMIN_TOKEN:'secret',
    LIVE_KV:{
      async get(key,options){
        assert.equal(key,CACHE_KEY);
        assert.deepEqual(options,{type:'json'});
        return{ready:false,blocked:[blocked],picks:[],metrics:{providerError:null}};
      }
    }
  };
  const unauthorized=await handleFirstPickAuditAdmin(new Request('https://example.test/api/admin/picks/first-pick-audit'),env);
  assert.equal(unauthorized.status,401);
  const response=await handleFirstPickAuditAdmin(new Request('https://example.test/api/admin/picks/first-pick-audit',{headers:{'x-admin-token':'secret'}}),env);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.version,AUDIT_VERSION);
  assert.equal(body.nearestCandidate.firstFailure.reason,'MISSING_HISTORICAL_EVIDENCE');
});
