const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?period=${sequence}`);}

const TIMESTAMP='2026-07-22T17:20:00.000Z';
function quote(bookmaker,period='1h',decimalOdd=2.05){return{bookmaker,market:'total_goals',period,selection:'over',line:0.5,timestamp:TIMESTAMP,decimalOdd};}
function candidate(period='1h'){return{market:'first_half_total_goals_live',selection:'over',period,line:0.5,modelProbability:0.62,edge:0.1322,expectedValue:0.271,opportunityScore:82,confidence:0.73,bet365Verified:true,selectionEligible:true};}
// 2026-09-02 (commit b4cf778e, "bind warehouse evidence to canonical team IDs"): a governed LIVE
// pick now requires homeTeamId/awayTeamId that resolve to the exact profile's own canonical
// team identity.
function event(){return{fixtureId:777,competition:'Test League',homeTeam:'Alpha',awayTeam:'Beta',homeTeamId:'501',awayTeamId:'502',minute:32,scoreline:'0-0',radar:{signalCount:5,dominantSide:'home',momentumScore:73,signals:['xg:home','shotsOnTarget:home','totalShots:home','corners:home','possession:home'],suggestedThesis:'Alpha presenta presión observable de primera parte.',values:{home:{xg:0.85,shotsOnTarget:4,totalShots:9,corners:4,possession:59},away:{xg:0.35,shotsOnTarget:1,totalShots:4,corners:1,possession:41}}}};}
function profiles(){return[{name:'Alpha',teamId:'501',matches:20,form:{wins:12}},{name:'Beta',teamId:'502',matches:18,form:{wins:7}}];}

test('LIVE market identity excludes full-time quotes from a first-half line',async()=>{
  const {exactLiveQuotes}=await loadModule();
  const quotes=[quote('Bet365','1h'),quote('Winamax FR','live',2.01)];
  const firstHalf=exactLiveQuotes(candidate('1h'),quotes);
  assert.deepEqual(firstHalf.map(item=>item.period),['1h']);
  assert.deepEqual(firstHalf.map(item=>item.bookmaker),['Bet365']);
});

// 2026-09-03 (issue #837, owner-authorized GLOBAL Bet365-only policy): exactLiveQuotes now
// discards every non-Bet365 row in addition to filtering by market/selection/line/period --
// SingBet's exact-period '1h' quote never survives either. Verified empirically.
test('exact LIVE quotes require market, selection, line and period, and Bet365 identity',async()=>{
  const {exactLiveQuotes}=await loadModule();
  const quotes=[quote('Bet365','1h'),quote('Winamax FR','live',2.02),quote('SingBet','1h',2.08),quote('William Hill','2h',2.1)];
  const matched=exactLiveQuotes(candidate('1h'),quotes);
  assert.deepEqual(matched.map(item=>item.bookmaker),['Bet365']);
  assert.equal(matched.every(item=>item.period==='1h'),true);
});

test('full-time peers do not count toward a first-half candidate, but exact Bet365 alone still clears the gate',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const result=evaluateLiveConsensusCandidate(candidate('1h'),[quote('Bet365','1h'),quote('Winamax FR','live'),quote('SingBet','live')]);
  assert.equal(result.ok,true);
  assert.equal(result.bookmakerCount,1);
  assert.deepEqual(result.blockers,[]);
});

// 2026-09-03 (issue #837, owner-authorized GLOBAL Bet365-only policy): Winamax FR/SingBet never
// survive into bookmakerCount even when they exactly match period/market/selection/line -- Bet365
// alone satisfies period-aware consensus. Verified empirically.
test('an exact first-half Bet365 quote alone satisfies period-aware consensus; peers never count',async()=>{
  const {evaluateLiveConsensusCandidate}=await loadModule();
  const result=evaluateLiveConsensusCandidate(candidate('1h'),[quote('Bet365','1h'),quote('Winamax FR','1h',2.02),quote('SingBet','1h',2.08)]);
  assert.equal(result.ok,true);
  assert.equal(result.bookmakerCount,1);
  assert.equal(result.bet365.bookmaker,'Bet365');
});

test('canonical LIVE pick persists the exact period throughout audit evidence',async()=>{
  const {buildLiveCanonicalPick}=await loadModule();
  const selected=candidate('1h');
  const quotes=[quote('Bet365','1h'),quote('Winamax FR','1h',2.02),quote('SingBet','1h',2.08)];
  const consensus={ok:true,selectedCandidate:selected,quotes,bookmakerCount:3,bet365:quotes[0],blockers:[],candidatesExamined:1};
  const built=buildLiveCanonicalPick({event:event(),scan:{generatedAt:TIMESTAMP},profiles:profiles(),consensus});
  assert.equal(built.ok,true);
  assert.equal(built.pick.market.period,'1h');
  assert.match(built.pick.id,/-1h-/);
  assert.equal(built.pick.source.opportunity.period,'1h');
  assert.equal(built.pick.source.opportunity.marketAnalysis.period,'1h');
  assert.equal(built.pick.availableOdds.every(item=>item.period==='1h'),true);
});
