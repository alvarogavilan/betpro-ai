const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {
  MAX_EXPLICIT_BOOKMAKERS,
  oddsSourceParams,
  fetchOddsForSport
}=require('../../src/ingestion/the-odds-api-active-football');

function quotedVar(source,name){
  const match=source.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"$`,'m'));
  return match?.[1]||null;
}

test('explicit bookmaker selection overrides regions, deduplicates and stays capped at ten',()=>{
  const params=oddsSourceParams({
    BETPRO_THE_ODDS_API_REGIONS:'eu,uk',
    BETPRO_THE_ODDS_API_BOOKMAKERS:'WilliamHill,williamhill,winamax_fr,pinnacle,unibet_uk,betway,betvictor,paddypower,ladbrokes_uk,betfred_uk,betclic_fr,matchbook'
  });
  assert.equal(params.regions,undefined);
  const bookmakers=params.bookmakers.split(',');
  assert.equal(bookmakers.length,MAX_EXPLICIT_BOOKMAKERS);
  assert.equal(bookmakers[0],'williamhill');
  assert.equal(new Set(bookmakers).size,bookmakers.length);
});

test('odds request sends explicit bookmakers and never the fallback regions',async()=>{
  let requestedUrl=null;
  const fetchImpl=async url=>{
    requestedUrl=new URL(url);
    return {ok:true,json:async()=>[]};
  };
  await fetchOddsForSport({
    sportKey:'soccer_uefa_champs_league',
    apiKey:'secret',
    env:{
      BETPRO_THE_ODDS_API_BOOKMAKERS:'williamhill,winamax_fr,pinnacle',
      BETPRO_THE_ODDS_API_REGIONS:'eu,uk',
      BETPRO_THE_ODDS_API_MARKETS:'h2h'
    },
    from:'2026-07-23T00:00:00.000Z',
    to:'2026-07-24T00:00:00.000Z',
    fetchImpl
  });
  assert.equal(requestedUrl.searchParams.get('bookmakers'),'williamhill,winamax_fr,pinnacle');
  assert.equal(requestedUrl.searchParams.has('regions'),false);
  assert.equal(requestedUrl.searchParams.get('markets'),'h2h');
  assert.equal(requestedUrl.searchParams.get('oddsFormat'),'decimal');
  assert.equal(requestedUrl.searchParams.get('commenceTimeFrom'),'2026-07-23T00:00:00.000Z');
  assert.equal(requestedUrl.searchParams.get('commenceTimeTo'),'2026-07-24T00:00:00.000Z');
});

test('production v16 keeps the ten-bookmaker acquisition basket and launches the insufficient-consensus recovery',()=>{
  const wrangler=fs.readFileSync('wrangler.toml','utf8');
  const bookmakers=quotedVar(wrangler,'BETPRO_THE_ODDS_API_BOOKMAKERS').split(',');
  assert.equal(bookmakers.length,10);
  assert.ok(bookmakers.includes('williamhill'));
  assert.ok(bookmakers.includes('winamax_fr'));
  assert.ok(bookmakers.includes('pinnacle'));
  assert.equal(quotedVar(wrangler,'BETPRO_THE_ODDS_API_MARKETS'),'h2h');
  assert.equal(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION'),'2026-07-23-insufficient-consensus-recovery-v16');
  assert.equal(quotedVar(wrangler,'BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS'),'3');
  assert.equal(quotedVar(wrangler,'BETPRO_CRON_DRY_RUN'),'true');
  assert.equal(quotedVar(wrangler,'BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED'),'true');
});
