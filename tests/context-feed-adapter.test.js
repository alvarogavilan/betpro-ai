const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/context-feed-adapter.js');

const env={ BETPRO_CONTEXT_FEED_URL:'https://context.example.test/feed',BETPRO_CONTEXT_ALLOWED_PUBLISHERS:'Reuters,Official Club',BETPRO_CONTEXT_FEED_TOKEN:'secret' };
const fixture={ fixtureId:'77',homeTeam:'Real Betis Balompié',awayTeam:'Sevilla FC' };

function response(payload,status=200){ return new Response(JSON.stringify(payload),{ status,headers:{ 'content-type':'application/json' } }); }

test('normalizes team names for exact fixture scoping',()=>{
  assert.equal(adapter.normalizeTeam('Real Betis Balompié'),'real betis');
  assert.equal(adapter.normalizeTeam('Sevilla FC'),'sevilla');
  assert.equal(adapter.fixtureMatches({ homeTeam:'Real Betis',awayTeam:'Sevilla' },fixture),true);
});

test('fetches only allowlisted, fixture-matched contextual signals',async()=>{
  let requestedUrl='';
  let auth='';
  const fetchImpl=async(url,options)=>{
    requestedUrl=url;
    auth=options.headers.authorization;
    return response({ signals:[
      { id:'a',type:'confirmed_injury',team:'Real Betis',player:'A',summary:'Officially ruled out',homeTeam:'Real Betis',awayTeam:'Sevilla',sources:[{ publisher:'Reuters',tier:'major_wire',publishedAt:'2026-07-15T20:00:00Z',url:'https://reuters.example/a' }] },
      { id:'b',type:'transfer_rumour',team:'Real Betis',player:'B',summary:'Unverified claim',homeTeam:'Real Betis',awayTeam:'Sevilla',sources:[{ publisher:'Unknown Blog',tier:'aggregator',publishedAt:'2026-07-15T20:00:00Z',url:'https://blog.example/b' }] },
      { id:'c',type:'suspension',team:'Other',summary:'Wrong fixture',homeTeam:'Other',awayTeam:'Another',sources:[{ publisher:'Reuters',tier:'major_wire',publishedAt:'2026-07-15T20:00:00Z',url:'https://reuters.example/c' }] }
    ] });
  };
  const result=await adapter.fetchContextSignals(env,fixture,fetchImpl);
  assert.equal(result.ok,true);
  assert.equal(result.received,3);
  assert.equal(result.accepted,1);
  assert.equal(result.signals[0].type,'confirmed_injury');
  assert.match(requestedUrl,/fixtureId=77/);
  assert.equal(auth,'Bearer secret');
  assert.equal(result.safety.externalEffectsExecuted,false);
});

test('fails closed without a publisher allowlist',async()=>{
  const result=await adapter.fetchContextSignals({ BETPRO_CONTEXT_FEED_URL:'https://context.example.test/feed' },fixture,async()=>response([]));
  assert.equal(result.ok,false);
  assert.equal(result.error,'context_feed_allowlist_required');
  assert.deepEqual(result.signals,[]);
});

test('fails closed on provider errors without leaking credentials',async()=>{
  const result=await adapter.fetchContextSignals(env,fixture,async()=>response({},401));
  assert.equal(result.ok,false);
  assert.equal(result.error,'CONTEXT_FEED_FETCH_FAILED');
  assert.match(result.detail,/context_feed_http_401/);
  assert.equal(result.detail.includes('secret'),false);
});
