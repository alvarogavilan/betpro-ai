import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { handleXMarketingPublicStatus, xMarketingPublicStatus } from '../src/operations/x-marketing-admin.js';

class MemoryKV{
  constructor(entries={}){this.map=new Map(Object.entries(entries));}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

const QUEUE_KEY='betpro:marketing:x:queue:v1';
const ERROR_KEY='betpro:marketing:x:errors:v1';
const oauth={
  BETPRO_X_CONSUMER_KEY:'consumer-secret-value',
  BETPRO_X_CONSUMER_SECRET:'consumer-secret-value-2',
  BETPRO_X_ACCESS_TOKEN:'access-secret-value',
  BETPRO_X_ACCESS_TOKEN_SECRET:'access-secret-value-2'
};

function readyEnv(){
  const queue=[{
    id:'auto-published-1',
    state:'PUBLISHED',
    approvalMode:'AUTOMATIC_POLICY',
    automaticPolicyApproved:true,
    automaticPolicyReference:'betpro-x-automatic-policy:v1:2026-07-21',
    humanReviewApproved:false,
    evidenceReference:'betpro-bible:value:v1',
    content:'Private queue content must never be exposed.',
    publishedAt:'2026-07-21T00:01:00.000Z',
    result:{postId:'verified-x-post-123'}
  }];
  return{
    LIVE_KV:new MemoryKV({[QUEUE_KEY]:JSON.stringify(queue),[ERROR_KEY]:'[]'}),
    ...oauth,
    BETPRO_X_MARKETING_QUEUE_ENABLED:'true',
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',
    BETPRO_X_AUTOMATIC_DAILY_LIMIT:'4',
    BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES:'90'
  };
}

test('public X status exposes only readiness and verified automatic attribution',async()=>{
  const status=await xMarketingPublicStatus(readyEnv(),{nowMs:Date.parse('2026-07-21T00:02:00.000Z')});
  assert.equal(status.ok,true);
  assert.equal(status.automaticPublishing.ready,true);
  assert.deepEqual(status.automaticPublishing.blockers,[]);
  assert.equal(status.oauthConfigured,true);
  assert.equal(status.lastAutomaticPublication.verified,true);
  assert.equal(status.lastAutomaticPublication.postId,'verified-x-post-123');
  assert.equal(status.lastAutomaticPublication.totalPublished,1);
  assert.equal(status.policy.pickAutomaticPublishing,false);
  assert.equal(status.safety.readOnly,true);
  assert.equal(status.safety.externalEffectsExecuted,false);
  const serialized=JSON.stringify(status);
  assert.doesNotMatch(serialized,/Private queue content/);
  for(const value of Object.values(oauth))assert.doesNotMatch(serialized,new RegExp(value));
  for(const key of ['consumerKey','consumerSecret','accessToken','accessTokenSecret'])assert.equal(Object.hasOwn(status,key),false);
});

test('public X status collapses missing credential details into one safe blocker',async()=>{
  const env=readyEnv();
  delete env.BETPRO_X_ACCESS_TOKEN_SECRET;
  const status=await xMarketingPublicStatus(env,{nowMs:Date.parse('2026-07-21T00:02:00.000Z')});
  assert.equal(status.oauthConfigured,false);
  assert.equal(status.automaticPublishing.ready,false);
  assert.ok(status.automaticPublishing.blockers.includes('X_OAUTH_CREDENTIALS_INCOMPLETE'));
  for(const blocker of ['X_CONSUMER_KEY_REQUIRED','X_CONSUMER_SECRET_REQUIRED','X_ACCESS_TOKEN_REQUIRED','X_ACCESS_TOKEN_SECRET_REQUIRED'])assert.equal(status.automaticPublishing.blockers.includes(blocker),false);
});

test('public X status route is GET-only and precedes the admin route',async()=>{
  const getResponse=await handleXMarketingPublicStatus(new Request('https://example.test/api/marketing/x/status'),readyEnv());
  assert.equal(getResponse.status,200);
  const body=await getResponse.json();
  assert.equal(body.lastAutomaticPublication.postId,'verified-x-post-123');
  const postResponse=await handleXMarketingPublicStatus(new Request('https://example.test/api/marketing/x/status',{method:'POST'}),readyEnv());
  assert.equal(postResponse.status,405);
  assert.equal((await postResponse.json()).error,'method_not_allowed');
  const router=fs.readFileSync('src/runtime/worker-router-base.js','utf8');
  const publicRoute=router.indexOf("p === '/api/marketing/x/status'");
  const adminRoute=router.indexOf("p.startsWith('/api/admin/marketing/x/')");
  assert.ok(publicRoute>=0&&adminRoute>publicRoute);
});