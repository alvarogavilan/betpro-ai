import test from 'node:test';
import assert from 'node:assert/strict';
import {proposalSport,isRapidSport,rapidCandidateFromProposal,verifiedFields} from '../../src/operations/shadow-pick-ledger-exact.js';

test('detects rapid sport from proposal sporting evidence',()=>{
  const proposal={evidence:{sporting:{sport:'table_tennis'}}};
  assert.equal(proposalSport(proposal,{}),'table_tennis');
  assert.equal(isRapidSport(proposalSport(proposal,{})),true);
  assert.equal(isRapidSport('esports'),true);
  assert.equal(isRapidSport('football'),false);
});

test('maps shadow proposal candidate back to multisport exact-gate identity',()=>{
  const proposal={evidence:{sporting:{sport:'esports'}}};
  const candidate={fixtureId:'cs2-1',market:'Totals',selection:'Over',line:2.5,odds:1.85,observedAt:'2026-09-12T00:10:00.000Z',live:false};
  assert.deepEqual(rapidCandidateFromProposal(proposal,candidate),{eventId:'cs2-1',sport:'esports',phase:'PREMATCH',marketName:'Totals',selection:'Over',line:2.5,odds:1.85,capturedAt:'2026-09-12T00:10:00.000Z'});
});

test('normalizes rapid verified odds into shadow candidate fields',()=>{
  const fields=verifiedFields({verified:{odds:1.91,capturedAt:'2026-09-12T00:11:00.000Z',eventId:'tt-1'}},{fixtureId:'tt-1',odds:1.9});
  assert.equal(fields.odds,1.91);
  assert.equal(fields.observedAt,'2026-09-12T00:11:00.000Z');
  assert.equal(fields.exactBet365QuoteVerified,true);
  assert.equal(fields.mirrorEventId,'tt-1');
});
