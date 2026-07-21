const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {registry,selectProvider}=require('../../src/ingestion/provider-orchestrator');

class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)||null;}async put(key,value){this.map.set(key,value);}}
function tomlValue(source,key){const match=source.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`,'m'));return match?match[1]:'';}

test('production config selects API-Football first and retains The Odds API fallback',async()=>{
  const source=fs.readFileSync('wrangler.toml','utf8');
  const env={
    LIVE_KV:new MemoryKV(),
    BETPRO_FEED_PROVIDER_ENABLED:tomlValue(source,'BETPRO_FEED_PROVIDER_ENABLED'),
    BETPRO_FEED_PROVIDER:tomlValue(source,'BETPRO_FEED_PROVIDER'),
    BETPRO_PROVIDER_API_FOOTBALL_PRIORITY:tomlValue(source,'BETPRO_PROVIDER_API_FOOTBALL_PRIORITY'),
    BETPRO_API_FOOTBALL_KEY:'configured',
    BETPRO_THE_ODDS_API_KEY:'configured'
  };
  assert.equal(env.BETPRO_FEED_PROVIDER,'api-football');
  const selected=await selectProvider(env,'auto');
  assert.equal(selected.providerId,'api-football');
  const rows=await registry(env);
  const fallback=rows.find(row=>row.providerId==='the-odds-api');
  assert.equal(fallback.enabled,true);
  assert.equal(fallback.configured,true);
  assert.ok(selected.priority<fallback.priority);
});
