import assert from 'node:assert/strict';
import test from 'node:test';
import {rankRapidSportsOpportunities} from '../../src/intelligence/rapid-sports-opportunity-ranker.js';

test('ranks only evidence-ready fresh candidates with edge and EV',()=>{
  const nowMs=Date.parse('2026-09-07T10:30:00Z');
  const events=[{eventId:'e1',sport:'esports',format:'EA_FC_QUICK',competition:'Battle football 8 min',startsAt:'2026-09-07T11:00:00Z',capturedAt:'2026-09-07T10:25:00Z',home:{nickname:'Vitinha'},away:{nickname:'DiamondeX'},markets:[{marketName:'Total Goals',selection:'Over 5.5',line:5.5,odds:1.8}]}];
  const backtest={reports:{PLAYER:[{key:'esports|EA_FC_QUICK|vitinha|5.5|OVER',evidenceReady:true,lower95:0.62,roi:0.08,train:{samples:40,hitRate:0.7},holdout:{samples:10,hitRate:0.7}}],H2H:[],FORMAT:[]}};
  const rows=rankRapidSportsOpportunities(events,backtest,{nowMs,minOdds:1.4,minEdge:0.015,minEv:0.02});
  assert.equal(rows.length,1);
  assert.equal(rows[0].eventId,'e1');
  assert.equal(rows[0].status,'CANDIDATE_REQUIRES_EXACT_BET365_REVIEW');
  assert.ok(rows[0].ev>0.02);
});

test('rejects stale or non-ready evidence',()=>{
  const nowMs=Date.parse('2026-09-07T10:30:00Z');
  const event={eventId:'e1',sport:'esports',format:'EA_FC_QUICK',capturedAt:'2026-09-07T09:00:00Z',home:{nickname:'Vitinha'},away:{nickname:'DiamondeX'},markets:[{marketName:'Total Goals',selection:'Over 5.5',line:5.5,odds:2}]};
  const backtest={reports:{PLAYER:[{key:'esports|EA_FC_QUICK|vitinha|5.5|OVER',evidenceReady:true,lower95:0.7}],H2H:[],FORMAT:[]}};
  assert.equal(rankRapidSportsOpportunities([event],backtest,{nowMs}).length,0);
});
