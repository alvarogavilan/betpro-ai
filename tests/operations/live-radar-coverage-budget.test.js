const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/live-radar-verified-scan.js?coverage-budget=${sequence}`);}

function fixture(fixtureId,minute,status){
  return{fixtureId,minute,status,radar:{recommendedMarkets:[],signalCount:0,momentumScore:0}};
}
function configuredLimit(source,key){const match=source.match(new RegExp(`^${key}\\s*=\\s*"(\\d+)"$`,'m'));return match?Number(match[1]):null;}

test('acquires up to twenty LIVE fixtures while keeping the Bet365 query budget at eight',async()=>{
  const {liveScanLimit,bet365QueryLimit}=await loadModule();
  assert.equal(liveScanLimit({BETPRO_LIVE_SCAN_LIMIT:'20'},{limit:8}),20);
  assert.equal(liveScanLimit({BETPRO_LIVE_SCAN_LIMIT:'999'},{}),20);
  assert.equal(bet365QueryLimit({BETPRO_LIVE_BET365_QUERY_LIMIT:'8'},{}),8);
  assert.equal(bet365QueryLimit({BETPRO_LIVE_BET365_QUERY_LIMIT:'999'},{}),8);
});

test('prioritizes useful first- and second-half windows before querying Bet365',async()=>{
  const {prioritizedBet365Targets}=await loadModule();
  const events=[
    fixture(1,2,'1H'),
    fixture(2,89,'2H'),
    fixture(3,18,'1H'),
    fixture(4,35,'1H'),
    fixture(5,52,'2H'),
    fixture(6,68,'2H'),
    fixture(7,77,'2H'),
    fixture(8,44,'HT'),
    fixture(9,12,'1H'),
    fixture(10,25,'1H'),
    fixture(11,60,'2H'),
    fixture(12,83,'2H')
  ];
  const selected=prioritizedBet365Targets(events,8);
  assert.equal(selected.length,8);
  const ids=new Set(selected.map(item=>item.fixtureId));
  assert.equal(ids.has(1),false);
  assert.equal(ids.has(2),false);
  assert.equal(ids.has(3),true);
  assert.equal(ids.has(5),true);
});

// 2026-08-13 (CEO directive): odds-api.io LIVE was being rate-limited (429) by real per-cycle
// consumption, so the budget was cut to the top 2 radar-prioritized fixtures per cycle.
// 2026-09-12 (owner's own commit dbdc8c3c, "restore full football radar coverage without
// lowering gates"): the budget was deliberately restored to 8 (alongside BETPRO_LIVE_SCAN_LIMIT
// 12->20) once that rate-limit pressure eased -- this does not relax the exact Bet365 hard gate;
// peer-bookmaker depth remains optional in LIVE and this only bounds how many real fixtures
// compete for that budget per tick. The first test above already covers the current value at the
// function level (liveScanLimit/bet365QueryLimit); these two were missed when dbdc8c3c landed.
test('production BETPRO_LIVE_BET365_QUERY_LIMIT is budgeted to eight radar-prioritized fixtures per cycle',()=>{
  const source=require('node:fs').readFileSync('wrangler.toml','utf8');
  assert.match(source,/^BETPRO_LIVE_BET365_QUERY_LIMIT\s*=\s*"8"$/m);
});

test('production widens LIVE fixture acquisition without exceeding the budgeted Bet365 query limit or private-review capacity',()=>{
  const source=require('node:fs').readFileSync('wrangler.toml','utf8');
  const scan=configuredLimit(source,'BETPRO_LIVE_SCAN_LIMIT');
  const queries=configuredLimit(source,'BETPRO_LIVE_BET365_QUERY_LIMIT');
  const reviews=configuredLimit(source,'BETPRO_LIVE_PRIVATE_REVIEW_LIMIT');
  assert.equal(Number.isInteger(scan),true);
  assert.equal(Number.isInteger(queries),true);
  assert.equal(Number.isInteger(reviews),true);
  assert.ok(scan>=queries);
  assert.ok(scan<=20);
  assert.equal(queries,8);
  assert.equal(reviews,8);
});
