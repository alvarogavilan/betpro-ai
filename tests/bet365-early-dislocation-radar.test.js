const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../src/intelligence/bet365-early-dislocation-radar.js?test=${sequence}`);}

function memoryStore(){const state=new Map();return{state,async get(key){return state.get(key)||null;},async put(key,value){state.set(key,value);}};}
function quote(bookmaker,decimalOdd,timestamp,{market='next_goal',selection='home',line=null,period='live'}={}){return{bookmaker,market,selection,line,period,decimalOdd,timestamp};}
function liveEvent(timestamp,{bet365Odd=2,peerOdds=[1.75,1.8],selectionEligible=true,line=null,modelProbability=0.6}={}){
  const bet365=quote('Bet365',bet365Odd,timestamp,{line});
  const peers=peerOdds.map((odd,index)=>quote(index===0?'Unibet':'SingBet',odd,timestamp,{line}));
  return{
    fixtureId:9001,competition:'Test League',homeTeam:'Alpha',awayTeam:'Beta',minute:61,
    liveHistoricalContext:{available:true,cacheHit:true,summaries:{home:{matches:30},away:{matches:28},headToHead:{matches:4}},warehouse:{source:'betpro-private-football-warehouse',hotPathProviderCalls:0}},
    radar:{
      prefetchedConsensusQuotes:[bet365,...peers],
      verifiedMarkets:[{market:'next_goal',selection:'home',line,period:'live',bet365Verified:true,bet365Quote:bet365,modelProbability,expectedValue:modelProbability*bet365Odd-1,selectionEligible}]
    }
  };
}

test('identifies a Bet365 exact-market dislocation using model plus two-peer consensus without provider calls',async()=>{
  const {detectBet365EarlyDislocations}=await loadModule();
  const store=memoryStore(),now=Date.UTC(2026,7,30,12,0,0),timestamp=new Date(now-10_000).toISOString();
  const result=await detectBet365EarlyDislocations(liveEvent(timestamp),{}, {store,nowMs:now});
  assert.equal(result.available,true);
  assert.equal(result.providerCallsExecuted,0);
  assert.equal(result.signals.length,1);
  assert.equal(result.bestSignal.level,'PICK_GATE_READY');
  assert.equal(result.bestSignal.peerCount,2);
  assert.ok(result.bestSignal.modelGap>0.09);
  assert.ok(result.bestSignal.peerGap>0.05);
  assert.equal(result.bestSignal.history.available,true);
  assert.equal(result.bestSignal.history.hotPathProviderCalls,0);
  assert.equal(result.tape.persisted,true);
});

test('second observation detects peers moving toward the selection while Bet365 remains behind',async()=>{
  const {detectBet365EarlyDislocations}=await loadModule();
  const store=memoryStore(),firstNow=Date.UTC(2026,7,30,12,0,0),firstTs=new Date(firstNow-10_000).toISOString();
  await detectBet365EarlyDislocations(liveEvent(firstTs,{bet365Odd:2,peerOdds:[1.9,1.9],selectionEligible:false}),{}, {store,nowMs:firstNow});
  const secondNow=firstNow+60_000,secondTs=new Date(secondNow-10_000).toISOString();
  const second=await detectBet365EarlyDislocations(liveEvent(secondTs,{bet365Odd:2,peerOdds:[1.68,1.7],selectionEligible:false}),{}, {store,nowMs:secondNow});
  const signal=second.bestSignal;
  assert.equal(second.tape.previousAvailable,true);
  assert.equal(signal.bet365ImpliedProbabilityMove,0);
  assert.ok(signal.peerImpliedProbabilityMove>0.06);
  assert.ok(signal.lagDelta>0.06);
  assert.ok(signal.persistenceSeconds>=60);
  assert.ok(signal.reasons.includes('BET365_LAGGING_PEER_MOVE'));
  assert.ok(signal.reasons.includes('DISLOCATION_PERSISTING'));
  assert.equal(signal.level,'CONFIRMED_DISLOCATION');
});

test('never borrows peer prices from a different exact line',async()=>{
  const {candidateSignals}=await loadModule();
  const now=Date.UTC(2026,7,30,12,0,0),timestamp=new Date(now-5_000).toISOString(),event=liveEvent(timestamp,{line:2.5,peerOdds:[]});
  event.radar.prefetchedConsensusQuotes.push(
    quote('Unibet',1.6,timestamp,{market:'total_goals',selection:'over',line:3.5,period:'live'}),
    quote('SingBet',1.62,timestamp,{market:'total_goals',selection:'over',line:3.5,period:'live'})
  );
  event.radar.verifiedMarkets=[{market:'total_goals_live',selection:'over',line:2.5,period:'live',bet365Verified:true,bet365Quote:quote('Bet365',2,timestamp,{market:'total_goals',selection:'over',line:2.5}),modelProbability:0.6,expectedValue:0.2,selectionEligible:true}];
  event.radar.prefetchedConsensusQuotes[0]=event.radar.verifiedMarkets[0].bet365Quote;
  const [signal]=candidateSignals(event,{},now);
  assert.equal(signal.peerCount,0);
  assert.equal(signal.peerGap,null);
  assert.notEqual(signal.level,'PICK_GATE_READY');
  assert.notEqual(signal.level,'CONFIRMED_DISLOCATION');
});

test('model-only edge becomes an early watch rather than a confirmed market dislocation',async()=>{
  const {detectBet365EarlyDislocations}=await loadModule();
  const store=memoryStore(),now=Date.UTC(2026,7,30,12,0,0),timestamp=new Date(now-5_000).toISOString();
  const result=await detectBet365EarlyDislocations(liveEvent(timestamp,{peerOdds:[],selectionEligible:false,modelProbability:0.53}),{}, {store,nowMs:now});
  assert.equal(result.bestSignal.peerCount,0);
  assert.equal(result.bestSignal.level,'EARLY_VALUE_WATCH');
  assert.equal(result.bestSignal.providerCallsExecuted,0);
  assert.equal(result.bestSignal.humanReviewRequired,true);
});