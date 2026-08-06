const test = require('node:test');
const assert = require('node:assert/strict');
const {
  mapWithConcurrency,
  fetchActiveTheOddsApiFootball,
  CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS
} = require('../../src/ingestion/the-odds-api-active-football');

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => data
  };
}

test('mapWithConcurrency preserves result order and respects the concurrency cap', async () => {
  let active = 0;
  let maxActive = 0;
  const result = await mapWithConcurrency([0, 1, 2, 3, 4, 5], 3, async value => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, value % 2 ? 2 : 5));
    active -= 1;
    return value * 2;
  });

  assert.deepEqual(result, [0, 2, 4, 6, 8, 10]);
  assert.ok(maxActive <= 3);
  assert.ok(maxActive > 1);
});

test('active discovery isolates event endpoint failures and still returns valid football odds', async () => {
  const now = Date.parse('2026-07-14T12:00:00.000Z');
  const kickoff = '2026-07-14T18:00:00.000Z';
  const sports = [
    { key:'soccer_alpha', group:'Soccer', active:true, has_outrights:false },
    { key:'soccer_beta', group:'Soccer', active:true, has_outrights:false },
    { key:'soccer_gamma', group:'Soccer', active:true, has_outrights:false }
  ];

  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v4/sports/') return response(sports);
    if (parsed.pathname === '/v4/sports/soccer_alpha/events') return response({}, 500);
    if (parsed.pathname === '/v4/sports/soccer_beta/events') return response([]);
    if (parsed.pathname === '/v4/sports/soccer_gamma/events') {
      return response([{ id:'g1', sport_key:'soccer_gamma', commence_time:kickoff, home_team:'Home', away_team:'Away' }]);
    }
    if (parsed.pathname === '/v4/sports/soccer_gamma/odds/') {
      return response([{
        id:'g1',
        sport_key:'soccer_gamma',
        sport_title:'Gamma League',
        commence_time:kickoff,
        home_team:'Home',
        away_team:'Away',
        bookmakers:[{
          key:'book',
          title:'Book',
          last_update:'2026-07-14T12:00:00.000Z',
          markets:[{
            key:'h2h',
            outcomes:[
              { name:'Home', price:2.1 },
              { name:'Draw', price:3.2 },
              { name:'Away', price:3.4 }
            ]
          }]
        }]
      }]);
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const out = await fetchActiveTheOddsApiFootball({
    BETPRO_THE_ODDS_API_KEY:'key',
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'3',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'1',
    BETPRO_THE_ODDS_API_DISCOVERY_CONCURRENCY:'3',
    BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1'
  }, fetchImpl, now, []);

  assert.equal(out.events.length, 1);
  assert.equal(out.events[0].homeTeam, 'Home');
  assert.equal(out.eventCandidates.length,1);
  assert.equal(out.eventCandidates[0].id,'g1');
  assert.equal(out.discovery.sportsScanned, 3);
  assert.equal(out.discovery.discoveryConcurrency, 3);
  assert.equal(out.discovery.eventRequestFailures.length, 1);
  assert.equal(out.discovery.eventRequestFailures[0].sportKey, 'soccer_alpha');
  assert.equal(out.discovery.requestMode, 'bounded_parallel_event_discovery_targeted_direct_odds_with_market_degradation');
});

test('preserves free event candidates when the quota-consuming odds endpoint returns 401', async()=>{
  const now=Date.parse('2026-07-14T12:00:00.000Z');
  const kickoff='2026-07-14T18:00:00.000Z';
  const sport={ key:'soccer_gamma',title:'Gamma League',group:'Soccer',active:true,has_outrights:false };
  const target={ id:'bet365-1',competition:'Gamma League',startsAt:kickoff,homeTeam:'Home',awayTeam:'Away' };
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v4/sports/') return response([sport]);
    if(parsed.pathname==='/v4/sports/soccer_gamma/events') return response([{ id:'g1',sport_key:'soccer_gamma',commence_time:kickoff,home_team:'Home',away_team:'Away' }]);
    if(parsed.pathname==='/v4/sports/soccer_gamma/odds/') return response({ message:'OUT_OF_USAGE_CREDITS' },401);
    throw new Error(`unexpected_url:${url}`);
  };
  const out=await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY:'key' },fetchImpl,now,[target]);
  assert.equal(out.events.length,0);
  assert.equal(out.eventCandidates.length,1);
  assert.deepEqual(out.eventCandidates[0],{
    id:'g1',sport:'football',competition:'Gamma League',startsAt:kickoff,homeTeam:'Home',awayTeam:'Away',status:'scheduled',odds:[]
  });
  assert.equal(out.discovery.eventCandidates,1);
  assert.equal(out.discovery.overlappingEvents,1);
  assert.equal(out.discovery.oddsRequestFailures[0].error,'provider_http_401');
});

// 2026-08-06 (issue #837, CEO funnel-analysis directive): real evidence -- two real scans 21
// minutes apart both returned an identical, stable HTTP 401 for exactly these four sport keys
// from this provider's own /odds endpoint, every single time, while other sport keys in the
// same scan either succeeded or hit a real (transient) 429. This proves the confirmed-bad sport
// keys are skipped without ever spending a real, doomed HTTP call on them, while sport keys not
// on that list are still queried normally in the same scan.
test('skips the odds request for confirmed-unauthorized sport keys without aborting other sport keys',async()=>{
  const now=Date.parse('2026-07-14T12:00:00.000Z');
  const kickoff='2026-07-14T18:00:00.000Z';
  const [firstUnauthorized]=[...CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS];
  const sports=[
    { key:firstUnauthorized,title:'Unauthorized League',group:'Soccer',active:true,has_outrights:false },
    { key:'soccer_healthy',title:'Healthy League',group:'Soccer',active:true,has_outrights:false }
  ];
  let oddsCallsForUnauthorized=0;
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v4/sports/') return response(sports);
    if(parsed.pathname===`/v4/sports/${firstUnauthorized}/events`) return response([{ id:'u1',sport_key:firstUnauthorized,commence_time:kickoff,home_team:'UHome',away_team:'UAway' }]);
    if(parsed.pathname==='/v4/sports/soccer_healthy/events') return response([{ id:'h1',sport_key:'soccer_healthy',commence_time:kickoff,home_team:'HHome',away_team:'HAway' }]);
    if(parsed.pathname===`/v4/sports/${firstUnauthorized}/odds/`){ oddsCallsForUnauthorized++; return response({},401); }
    if(parsed.pathname==='/v4/sports/soccer_healthy/odds/') return response([{
      id:'h1',sport_key:'soccer_healthy',sport_title:'Healthy League',commence_time:kickoff,home_team:'HHome',away_team:'HAway',
      bookmakers:[{ key:'book',title:'Book',last_update:'2026-07-14T12:00:00.000Z',markets:[{ key:'h2h',outcomes:[{ name:'Home',price:2.1 },{ name:'Draw',price:3.2 },{ name:'Away',price:3.4 }] }] }]
    }]);
    throw new Error(`unexpected_url:${url}`);
  };
  const out=await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY:'key',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'2',BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1' },fetchImpl,now,[]);
  assert.equal(oddsCallsForUnauthorized,0);
  assert.deepEqual(out.discovery.sportKeysSkippedByPersistent401,[firstUnauthorized]);
  assert.equal(out.discovery.oddsRequestFailures.length,0);
  assert.equal(out.discovery.successfulSportKeys.includes('soccer_healthy'),true);
  assert.equal(out.events.length,1);
  assert.equal(out.events[0].homeTeam,'HHome');
  // the skipped competition's real events are still surfaced for other providers to match against
  assert.equal(out.eventCandidates.some(candidate=>candidate.id==='u1'),true);
});