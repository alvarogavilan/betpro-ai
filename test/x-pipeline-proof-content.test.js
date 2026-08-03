import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProofContent, buildVerifiedPipelinePost, compactBlocker } from '../src/marketing/x-pipeline-proof-content.js';

const STATUS={
  observedAt:'2026-08-03T18:00:00.000Z',
  pickLanes:{
    prematch:{eventsReceived:3,opportunitiesAccepted:0,opportunitiesRejected:29,nearestBlocker:'INSUFFICIENT_BOOKMAKERS'},
    live:{fixturesReceived:1,opportunitiesAccepted:0,opportunitiesRejected:2,nearestBlocker:'API_FOOTBALL_RATE_LIMITED'}
  }
};

test('maps known blockers to readable Spanish without exposing internals',()=>{
  assert.equal(compactBlocker('INSUFFICIENT_BOOKMAKERS'),'faltan casas suficientes para contrastar el precio');
  assert.equal(compactBlocker('API_FOOTBALL_RATE_LIMITED'),'el proveedor LIVE está temporalmente limitado');
});

test('builds a concrete LIVE post from verified aggregate status',()=>{
  const post=buildProofContent(STATUS,18);
  assert.ok(post);
  assert.match(post.content,/RADAR LIVE REAL/);
  assert.match(post.content,/1 evento/);
  assert.match(post.content,/2 oportunidades ya descartadas/);
  assert.ok(post.content.length<=280);
  assert.match(post.evidenceReference,/betpro-runtime:live-status/);
});

test('builds a transparent daily close from aggregate counts',()=>{
  const post=buildProofContent(STATUS,21);
  assert.match(post.content,/4 eventos/);
  assert.match(post.content,/31/);
  assert.match(post.content,/aceptó 0/);
  assert.ok(post.content.length<=280);
});

test('reads the public endpoint and returns publishable verified content',async()=>{
  const result=await buildVerifiedPipelinePost({},18,{
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({...STATUS,observedAt:new Date().toISOString()})})
  });
  assert.equal(result.ok,true);
  assert.equal(result.strategy,'VERIFIED_PIPELINE_PROOF');
  assert.ok(result.content.length<=280);
});

test('fails closed when public status cannot be read',async()=>{
  const result=await buildVerifiedPipelinePost({},18,{fetchImpl:async()=>({ok:false,status:503})});
  assert.equal(result.ok,false);
  assert.equal(result.reason,'pick_status_http_error');
});
