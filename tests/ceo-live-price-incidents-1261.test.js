const test=require('node:test');
const assert=require('node:assert/strict');

const NOW=Date.parse('2026-08-30T22:15:00.000Z');

function quote(bookmaker,price=1.72,ageMs=20_000){return{bookmaker,market:'total_goals',selection:'over',line:3.5,period:'live',decimalOdd:price,timestamp:new Date(NOW-ageMs).toISOString()};}
function root(price=1.72,ageMs=20_000,bookmakers=['Bet365','Winamax FR','William Hill']){const quotes=bookmakers.map(name=>quote(name,price,ageMs));return{verifiedCandidates:[{fixtureId:'123',homeTeam:'Home',awayTeam:'Away',minute:61,radar:{bestVerifiedMarket:{market:'total_goals_live',selection:'over',line:3.5,period:'live',bet365Verified:true,selectionEligible:true,bet365Quote:quotes[0],edge:0.08,expectedValue:0.12},rankedVerifiedMarkets:[],prefetchedConsensusQuotes:quotes}}]};}

test('CEO LIVE preview suppresses trivial 1.16 price even with positive model value',async()=>{const mod=await import('../src/operations/ceo-live-candidate-gated-preview-v3.js');const result=mod.preflight(root(1.16),{},NOW);assert.equal(result.ok,false);assert.equal(result.reason,'CEO_LIVE_PRICE_BELOW_USEFUL_FLOOR');assert.equal(result.minimumOdds,1.4);});

test('CEO LIVE preview rejects exact Bet365 quote older than 60 seconds',async()=>{const mod=await import('../src/operations/ceo-live-candidate-gated-preview-v3.js');const result=mod.preflight(root(1.72,60_001),{},NOW);assert.equal(result.ok,false);assert.equal(result.reason,'BET365_QUOTE_OLDER_THAN_60S');});

test('CEO LIVE preview accepts exact fresh Bet365 with peers optional',async()=>{const mod=await import('../src/operations/ceo-live-candidate-gated-preview-v3.js');const result=mod.preflight(root(1.72,20_000,['Bet365']),{},NOW);assert.equal(result.ok,true);assert.equal(result.bookmakerCount,1);assert.equal(result.peerDepthOptional,false);assert.deepEqual(result.peerBookmakers,[]);});

test('CEO LIVE preview accepts useful exact fresh price with governed value',async()=>{const mod=await import('../src/operations/ceo-live-candidate-gated-preview-v3.js');const result=mod.preflight(root(),{},NOW);assert.equal(result.ok,true);assert.equal(result.bookmakerCount,3);assert.equal(result.price,1.72);assert.equal(result.peerDepthOptional,false);});

test('fresh red card and recent goal are elevated into incident summary',async()=>{const mod=await import('../src/operations/ceo-live-candidate-gated-preview-v3.js');const rows=[mod.normalizeIncident({time:{elapsed:58},team:{name:'Home'},player:{name:'Defender'},type:'Card',detail:'Red Card'}),mod.normalizeIncident({time:{elapsed:54},team:{name:'Away'},player:{name:'Striker'},type:'Goal',detail:'Normal Goal'}),mod.normalizeIncident({time:{elapsed:10},team:{name:'Home'},player:{name:'Old'},type:'Goal',detail:'Normal Goal'})];const summary=mod.incidentSummary(rows,61);assert.match(summary,/RED_CARD/);assert.match(summary,/Striker/);assert.doesNotMatch(summary,/Old/);});
