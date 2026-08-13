const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {resolveDiscoveryLimits,DEFAULT_ODDS_SPORT_LIMIT,MAX_GUIDED_ODDS_SPORT_LIMIT}=require('../../src/ingestion/the-odds-api-active-football');

test('production config uses the bounded governed The Odds API sport limit for direct PREMATCH',()=>{
  const wrangler=fs.readFileSync(path.join(__dirname,'../../wrangler.toml'),'utf8');
  const match=wrangler.match(/^BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT\s*=\s*"(\d+)"/m);
  assert.ok(match,'production must explicitly configure the guided odds sport limit');
  assert.equal(Number(match[1]),DEFAULT_ODDS_SPORT_LIMIT);
  assert.ok(DEFAULT_ODDS_SPORT_LIMIT<MAX_GUIDED_ODDS_SPORT_LIMIT,'production direct PREMATCH should stay below the technical guided maximum');
  const resolved=resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:match[1]},[{competition:'Liga Portugal'}]);
  assert.equal(resolved.guidedByBet365Catalog,true);
  assert.equal(resolved.oddsSportLimit,DEFAULT_ODDS_SPORT_LIMIT);
});
