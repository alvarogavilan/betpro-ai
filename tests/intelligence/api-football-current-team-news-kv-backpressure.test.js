import assert from 'node:assert/strict';
import test from 'node:test';
import { enrichPickWithApiFootballCurrentTeamNews } from '../../src/intelligence/api-football-current-team-news.js';

const NOW='2026-08-31T10:50:00.000Z';

function pick(){
  return {
    eventId:'990001',
    fixture:{home:'Home',away:'Away',kickoff:'2026-08-31T14:00:00.000Z',status:'PRE_MATCH'},
    dossier:{evidenceJoin:{fixtureId:'990001'},evidence:{}},
    source:{opportunity:{}}
  };
}

test('current team-news requests share LIVE_KV with API-Football backpressure',async()=>{
  const LIVE_KV={async get(){return null;},async put(){}};
  const calls=[];
  const result=await enrichPickWithApiFootballCurrentTeamNews(
    {BETPRO_API_FOOTBALL_KEY:'test',LIVE_KV},
    pick(),
    {
      now:NOW,
      requestRows:async request=>{
        calls.push(request);
        return [];
      }
    }
  );
  assert.equal(result.ok,true,'outside lineup publication window, empty lineups are timing-normal when absences were checked');
  assert.equal(calls.length,2,'lineups and injuries remain the only two provider calls');
  assert.match(calls[0].url,/\/fixtures\/lineups\?fixture=990001$/);
  assert.match(calls[1].url,/\/injuries\?fixture=990001$/);
  assert.equal(calls[0].store,LIVE_KV);
  assert.equal(calls[1].store,LIVE_KV);
});
