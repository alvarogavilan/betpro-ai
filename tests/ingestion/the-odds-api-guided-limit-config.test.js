const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {resolveDiscoveryLimits,MAX_GUIDED_ODDS_SPORT_LIMIT}=require('../../src/ingestion/the-odds-api-active-football');

test('production PREMATCH breadth resolves to the governed direct-odds hard cap',()=>{
  const wrangler=fs.readFileSync(path.join(__dirname,'../../wrangler.toml'),'utf8');
  const match=wrangler.match(/^BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT\s*=\s*"(\d+)"/m);
  assert.ok(match,'production must explicitly configure the guided odds sport limit');
  assert.ok(Number(match[1])>=MAX_GUIDED_ODDS_SPORT_LIMIT,'configured breadth must not silently undercut the governed hard cap');
  const resolved=resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:match[1]},[{competition:'Liga Portugal'}]);
  assert.equal(resolved.guidedByBet365Catalog,true);
  assert.equal(resolved.oddsSportLimit,MAX_GUIDED_ODDS_SPORT_LIMIT);
});
