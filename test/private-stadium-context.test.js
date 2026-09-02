import test from 'node:test';
import assert from 'node:assert/strict';
import { standardPressureHpa, altitudeBand, upsertPrivateStadiumContext, getPrivateStadiumContext } from '../src/intelligence/private-stadium-context.js';

function kv(){const data=new Map();return{async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);}};}

test('stadium physical context derives pressure without claiming sporting causality',async()=>{
  assert.equal(standardPressureHpa(0),1013.3);
  assert.ok(standardPressureHpa(2500)<760);
  assert.equal(altitudeBand(2500),'VERY_HIGH');
  const env={LIVE_KV:kv()};
  const saved=await upsertPrivateStadiumContext(env,{venueId:99,name:'High Ground',lat:19.4,lon:-99.1,elevationM:2240,sources:[{provider:'Copernicus DEM',dataset:'GLO-90',observedAt:'2026-08-30T10:00:00Z'}]});
  assert.equal(saved.ok,true);
  assert.equal(saved.value.physical.interpretation,'PHYSICAL_CONTEXT_ONLY');
  assert.match(saved.value.physical.warning,/not proof/i);
  const loaded=await getPrivateStadiumContext(env,99);
  assert.equal(loaded.name,'High Ground');
  assert.equal(loaded.physical.altitudeBand,'HIGH');
});

test('an explicit null elevation (a real lookup that genuinely failed) never gets silently coerced into a fabricated 0m/LOW reading',async()=>{
  const env={LIVE_KV:kv()};
  const saved=await upsertPrivateStadiumContext(env,{venueId:101,name:'Unresolved Venue',city:'Nowhere',elevationM:null,sources:[]});
  assert.equal(saved.ok,true);
  assert.equal(saved.value.elevationM,null);
  assert.equal(saved.value.physical.elevationM,null);
  assert.equal(saved.value.physical.altitudeBand,'UNKNOWN');
  assert.equal(saved.value.physical.standardPressureHpa,null);
  assert.equal(saved.value.physical.interpretation,'NO_ELEVATION_DATA');
});