import test from 'node:test';
import assert from 'node:assert/strict';
import { runPrivateVenueAltitudeBackfillStep, getPrivateVenueAltitudeBackfillState } from '../src/intelligence/private-venue-altitude-backfill.js';
import { ingestSeasonFixtures, readVenue } from '../src/intelligence/private-football-warehouse.js';
import { getPrivateStadiumContext } from '../src/intelligence/private-stadium-context.js';
import { CATALOG_KEY } from '../src/intelligence/private-football-warehouse-backfill.js';

function kv(seed={}){const data=new Map(Object.entries(seed));return{data,async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}
const fixtureRow=(id)=>({
  fixture:{id,date:'2026-01-01T20:00:00Z',status:{short:'FT'},venue:{id:556,name:'Estadio Hernando Siles',city:'La Paz'}},
  league:{id:10,name:'League',country:'Bolivia',season:2026},
  teams:{home:{id:1,name:'Alpha'},away:{id:2,name:'Beta'}},
  goals:{home:1,away:0},score:{fulltime:{home:1,away:0}}
});
const catalogSeed=JSON.stringify({competitions:[{id:10,name:'League',country:'Bolivia',seasons:[{year:2026,current:true}]}]});

function seededEnv(){
  return {LIVE_KV:kv({[CATALOG_KEY]:catalogSeed}),BETPRO_API_FOOTBALL_KEY:'secret',BETPRO_PRIVATE_VENUE_ALTITUDE_BACKFILL_ENABLED:'true'};
}

test('skips cleanly when disabled or the catalog is not ready yet',async()=>{
  const disabled=await runPrivateVenueAltitudeBackfillStep({LIVE_KV:kv()});
  assert.equal(disabled.skipped,true);
  assert.equal(disabled.reason,'PRIVATE_VENUE_ALTITUDE_BACKFILL_DISABLED');

  const noCatalog=await runPrivateVenueAltitudeBackfillStep({LIVE_KV:kv(),BETPRO_PRIVATE_VENUE_ALTITUDE_BACKFILL_ENABLED:'true'});
  assert.equal(noCatalog.skipped,true);
  assert.equal(noCatalog.reason,'WAREHOUSE_CATALOG_NOT_READY');
});

test('discovers a real venue from ingested fixtures, fetches its real metadata, geocodes its real city, and looks up real elevation', async()=>{
  const env=seededEnv();
  await ingestSeasonFixtures(env,[fixtureRow(2001)],{leagueId:10,season:2026});
  const calls=[];
  const requestRows=async({url})=>{
    calls.push(url);
    const parsed=new URL(url);
    assert.equal(parsed.pathname,'/venues');
    assert.equal(parsed.searchParams.get('id'),'556');
    return[{id:556,name:'Estadio Hernando Siles',address:'Av. Saavedra',city:'La Paz',country:'Bolivia',capacity:41143,surface:'grass',image:'https://example.test/venue.png'}];
  };
  const fetchImpl=async(url)=>{
    calls.push(String(url));
    if(String(url).includes('geocoding-api.open-meteo.com')){
      return{ok:true,json:async()=>({results:[{latitude:-16.5,longitude:-68.15,name:'La Paz',country:'Bolivia'}]})};
    }
    if(String(url).includes('api.open-elevation.com')){
      return{ok:true,json:async()=>({results:[{latitude:-16.5,longitude:-68.15,elevation:3640}]})};
    }
    throw new Error(`unexpected fetch ${url}`);
  };

  // Cycle 1: /venues (real API-Football) + geocode (real external call) -- budget 2.
  const first=await runPrivateVenueAltitudeBackfillStep(env,{nowMs:1,requestRows,fetchImpl,maxRequests:2});
  assert.equal(first.ok,true);
  assert.equal(first.requests,2);
  assert.equal(first.pendingVenues,1);
  assert.ok(calls.some(url=>url.includes('/venues?id=556')));
  assert.ok(calls.some(url=>url.includes('geocoding-api.open-meteo.com')));

  const venue=await readVenue(env,556);
  assert.equal(venue.name,'Estadio Hernando Siles');
  assert.equal(venue.capacity,41143);
  assert.equal(venue.surface,'grass');

  // Cycle 2: elevation lookup (real external call) -- budget 1.
  const second=await runPrivateVenueAltitudeBackfillStep(env,{nowMs:2,requestRows,fetchImpl,maxRequests:1});
  assert.equal(second.ok,true);
  assert.equal(second.pendingVenues,0);
  assert.equal(second.totalCompleted,1);
  assert.ok(calls.some(url=>url.includes('api.open-elevation.com')));

  const context=await getPrivateStadiumContext(env,556);
  assert.equal(context.elevationM,3640);
  assert.equal(context.physical.altitudeBand,'VERY_HIGH');
  assert.equal(context.city,'La Paz');

  // A venue already resolved must not be re-discovered/re-queued on a later cycle.
  const third=await runPrivateVenueAltitudeBackfillStep(env,{nowMs:3,requestRows,fetchImpl,maxRequests:2});
  assert.equal(third.pendingVenues,0);
  assert.equal(third.requests,0);
});

test('a venue whose city fails to geocode still records an honest, explicit "no coordinates" context -- never a fabricated elevation',async()=>{
  const env=seededEnv();
  await ingestSeasonFixtures(env,[fixtureRow(2002)],{leagueId:10,season:2026});
  const requestRows=async()=>[{id:556,name:'Estadio Hernando Siles',city:'La Paz',country:'Bolivia'}];
  const fetchImpl=async(url)=>{
    if(String(url).includes('geocoding-api.open-meteo.com'))return{ok:true,json:async()=>({results:[]})};
    throw new Error(`unexpected fetch ${url}`);
  };
  await runPrivateVenueAltitudeBackfillStep(env,{nowMs:1,requestRows,fetchImpl,maxRequests:2});
  const context=await getPrivateStadiumContext(env,556);
  assert.equal(context.elevationM,null);
  assert.equal(context.physical.altitudeBand,'UNKNOWN');
  assert.equal(context.physical.interpretation,'NO_ELEVATION_DATA');
});

test('a transient provider failure requeues the venue instead of dropping it',async()=>{
  const env=seededEnv();
  await ingestSeasonFixtures(env,[fixtureRow(2003)],{leagueId:10,season:2026});
  let attempts=0;
  const requestRows=async()=>{attempts+=1;if(attempts===1)throw new Error('temporary provider failure');return[{id:556,name:'Estadio Hernando Siles',city:'La Paz',country:'Bolivia'}];};
  const fetchImpl=async(url)=>{
    if(String(url).includes('geocoding-api.open-meteo.com'))return{ok:true,json:async()=>({results:[{latitude:-16.5,longitude:-68.15}]})};
    if(String(url).includes('api.open-elevation.com'))return{ok:true,json:async()=>({results:[{elevation:3640}]})};
    throw new Error(`unexpected fetch ${url}`);
  };
  const first=await runPrivateVenueAltitudeBackfillStep(env,{nowMs:1,requestRows,fetchImpl,maxRequests:1});
  assert.equal(first.requests,1);
  const state=await getPrivateVenueAltitudeBackfillState(env);
  assert.equal(state.queue.length,1);
  assert.equal(state.lastError.venueId,'api-football:venue:556');

  const second=await runPrivateVenueAltitudeBackfillStep(env,{nowMs:2,requestRows,fetchImpl,maxRequests:2});
  assert.equal(attempts,2);
  assert.equal(second.pendingVenues,1); // metadata call now succeeded, geocode stage still queued
});
