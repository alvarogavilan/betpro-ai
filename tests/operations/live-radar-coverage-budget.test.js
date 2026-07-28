const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/live-radar-verified-scan.js?coverage-budget=${sequence}`);}

function fixture(fixtureId,minute,status){
  return{fixtureId,minute,status,radar:{recommendedMarkets:[],signalCount:0,momentumScore:0}};
}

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

test('production BETPRO_LIVE_BET365_QUERY_LIMIT matches the code-level ceiling instead of drifting below it',()=>{
  const source=require('node:fs').readFileSync('wrangler.toml','utf8');
  assert.match(source,/^BETPRO_LIVE_BET365_QUERY_LIMIT\s*=\s*"8"$/m);
});

test('never increases the private review limit while widening fixture coverage',async()=>{
  const source=require('node:fs').readFileSync('wrangler.toml','utf8');
  assert.match(source,/^BETPRO_LIVE_SCAN_LIMIT\s*=\s*"20"$/m);
  assert.match(source,/^BETPRO_LIVE_BET365_QUERY_LIMIT\s*=\s*"8"$/m);
  assert.match(source,/^BETPRO_LIVE_PRIVATE_REVIEW_LIMIT\s*=\s*"8"$/m);
});