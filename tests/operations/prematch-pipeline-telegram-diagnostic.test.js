import test from 'node:test';
import assert from 'node:assert/strict';
import {summary,message,fingerprint} from '../../src/operations/prematch-pipeline-telegram-diagnostic.js';

const preview={
  fetchedAt:'2026-09-11T06:00:00.000Z',completedAt:'2026-09-11T06:00:10.000Z',eventsReceived:12,opportunitiesAccepted:3,opportunitiesRejected:9,
  metrics:{providerError:null,consensus:{processed:7,eligible:3,coverage:{candidatesCovered:6},intelligenceEvidence:{candidatesRequested:5,joined:4,skippedBlocked:1}}},
  picks:[{id:'p1'}],bestPick:{id:'p1'},blocked:[{id:'b1'}],blockers:['QUOTE_STALE']
};

test('same-cycle PREMATCH diagnostic exposes only persisted real counters',()=>{
  const s=summary(preview,{fetchedAt:preview.fetchedAt,lastStage:'completed',cumulativeMs:10000});
  assert.equal(s.sameCycle,true);
  assert.equal(s.observedEvents,12);
  assert.equal(s.bet365Covered,6);
  assert.equal(s.evidenceRequested,5);
  assert.equal(s.evidenceJoined,4);
  assert.equal(s.picks,1);
  assert.match(message(s),/Eventos observados: <b>12<\/b>/);
});

test('newer partial cycle never inherits counters from an older completed preview',()=>{
  const s=summary(preview,{fetchedAt:'2026-09-11T06:01:00.000Z',lastStage:'enrichWithBet365',cumulativeMs:42000});
  assert.equal(s.sameCycle,false);
  assert.equal(s.observedEvents,null);
  assert.equal(s.bet365Covered,null);
  assert.equal(s.picks,null);
  assert.equal(s.reviewBest,null);
  assert.match(message(s),/se muestran como “\?”/);
});

test('identical completed funnel states dedupe even when cycle timestamps and durations change',()=>{
  const first=summary(preview,{fetchedAt:preview.fetchedAt,lastStage:'completed',cumulativeMs:10000});
  const nextPreview={...preview,fetchedAt:'2026-09-11T06:01:00.000Z',completedAt:'2026-09-11T06:01:12.000Z'};
  const second=summary(nextPreview,{fetchedAt:nextPreview.fetchedAt,lastStage:'completed',cumulativeMs:12000});
  assert.equal(fingerprint(first),fingerprint(second));
});
