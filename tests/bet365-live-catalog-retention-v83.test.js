import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOG_CACHE_KEY,
  DEFAULT_RETENTION_MS,
  mergeCatalogPayload,
  wrapCatalogStore
} from '../src/runtime/bet365-live-catalog-retention-v83.js';

const now=Date.parse('2026-07-25T21:00:00.000Z');

test('retains only recently started identities when PREMATCH refresh replaces the catalog',()=>{
  const previous=JSON.stringify({fetchedAt:'2026-07-25T20:40:00.000Z',events:[
    {id:'recent-live',startsAt:'2026-07-25T20:15:00.000Z',homeTeam:'Alpha',awayTeam:'Beta'},
    {id:'too-old',startsAt:new Date(now-DEFAULT_RETENTION_MS-1).toISOString(),homeTeam:'Old',awayTeam:'Match'},
    {id:'future-duplicate',startsAt:'2026-07-25T22:00:00.000Z',homeTeam:'Gamma',awayTeam:'Delta'}
  ]});
  const next=JSON.stringify({fetchedAt:'2026-07-25T21:00:00.000Z',events:[
    {id:'future-duplicate',startsAt:'2026-07-25T22:00:00.000Z',homeTeam:'Gamma',awayTeam:'Delta'},
    {id:'future-new',startsAt:'2026-07-25T23:00:00.000Z',homeTeam:'New',awayTeam:'Match'}
  ]});
  const merged=JSON.parse(mergeCatalogPayload(previous,next,now));
  assert.deepEqual(merged.events.map(event=>event.id),['future-duplicate','future-new','recent-live']);
  assert.equal(merged.retainedRecentlyStarted,1);
});

test('intercepts only the shared Bet365 catalog key',async()=>{
  const values=new Map([[CATALOG_CACHE_KEY,JSON.stringify({events:[{id:'live',startsAt:'2026-07-25T20:30:00.000Z'}]})]]);
  const store={async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);}};
  const wrapped=wrapCatalogStore(store,now);
  await wrapped.put(CATALOG_CACHE_KEY,JSON.stringify({events:[]}));
  assert.equal(JSON.parse(values.get(CATALOG_CACHE_KEY)).events[0].id,'live');
  await wrapped.put('other:key','plain');
  assert.equal(values.get('other:key'),'plain');
});
