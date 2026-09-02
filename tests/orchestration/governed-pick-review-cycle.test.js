const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick}=require('../../src/orchestration/pick-review-handoff');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?test=${sequence}`);}

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

// 2026-08-31 (commit 8ab440a8, "remove peer-bookmaker veto and enforce 1.40 floor"): handoffLane
// now filters out any pick without a real reference-bookmaker price >= the 1.40 global floor
// (src/policy/live-policy.js LIVE_MINIMUM_DECIMAL_ODDS, unchanged) -- a bare {id,eventId} pick
// is correctly excluded, not a bug.
function simplePick(id,fixtureId){return{id,eventId:fixtureId,odds:{referenceBookmakerOdd:2,price:2}};}
function liveEvent(){return{
  fixtureId:777,competition:'Test League',homeTeam:'Alpha',awayTeam:'Beta',homeTeamId:'501',awayTeamId:'502',minute:64,scoreline:'0-0',
  radar:{
    bestVerifiedMarket:{market:'next_goal',selection:'home',line:null,modelProbability:0.64,edge:0.14,expectedValue:0.28,opportunityScore:84,confidence:0.76},
    signalCount:4,dominantSide:'home',momentumScore:72,signals:['xg:home','shotsOnTarget:home','totalShots:home','corners:home'],
    suggestedThesis:'Alpha presenta presión observable respaldada por cuatro señales estadísticas en directo.',
    values:{home:{xg:1.8,shotsOnTarget:7,totalShots:15,corners:8,possession:62},away:{xg:0.4,shotsOnTarget:2,totalShots:6,corners:2,possession:38}}
  }
};}
function consensus(){const timestamp='2026-07-21T15:00:00.000Z';const quotes=[
  {bookmaker:'Bet365',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:2},
  {bookmaker:'SingBet',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:2.04},
  {bookmaker:'Unibet',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:1.98}
];return{ok:true,quotes,bookmakerCount:3,bet365:quotes[0],peerDepthOptional:true,peerBookmakers:['SingBet','Unibet'],blockers:[]};}
function bet365OnlyConsensus(){const timestamp='2026-07-21T15:00:00.000Z';const quote={bookmaker:'Bet365',market:'next_goal',selection:'home',line:null,timestamp,decimalOdd:2};return{ok:true,quotes:[quote],bookmakerCount:1,bet365:quote,peerDepthOptional:true,peerBookmakers:[],blockers:[]};}
function profiles(){return[{name:'Alpha',teamId:'501',matches:20,form:{wins:12}},{name:'Beta',teamId:'502',matches:18,form:{wins:7}}];}

test('hands every cached governed prematch candidate to private review instead of only the best pick',async()=>{
  const {runGovernedPickReviewCycle,FEED_CACHE_KEY}=await loadModule();
  const picks=[simplePick('pick-1','fixture-1'),simplePick('pick-2','fixture-2'),simplePick('pick-3','fixture-3')];
  const LIVE_KV=new MemoryKV([[FEED_CACHE_KEY,JSON.stringify({picks})]]),seen=[];
  const result=await runGovernedPickReviewCycle({
    env:{LIVE_KV,BETPRO_PREMATCH_PRIVATE_REVIEW_LIMIT:'12',BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'false'},
    schedulerResult:{ok:true,skipped:false},
    dependencies:{handoff:async({bestPick})=>{seen.push(bestPick.id);return{ok:true,attempted:true,reviewRequested:true,recordId:`record-${bestPick.id}`,messageId:100+seen.length,chatId:'private'};}}
  });
  assert.deepEqual(seen,['pick-1','pick-2','pick-3']);
  assert.equal(result.prematch.length,3);
  assert.equal(result.metrics.prematchReviewsRequested,3);
  assert.equal(result.primaryReview.messageId,101);
});

test('requests one idempotent two-leg combination review from two distinct successful picks',async()=>{
  const {runGovernedPickReviewCycle,FEED_CACHE_KEY}=await loadModule();
  const picks=[simplePick('pick-1','fixture-1'),simplePick('pick-2','fixture-2')];
  const LIVE_KV=new MemoryKV([[FEED_CACHE_KEY,JSON.stringify({picks})]]),calls=[];
  const result=await runGovernedPickReviewCycle({
    env:{LIVE_KV,BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'true',BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'false'},
    schedulerResult:{ok:true,skipped:false},
    dependencies:{
      handoff:async({bestPick})=>({ok:true,attempted:true,reviewRequested:true,recordId:`record-${bestPick.id}`,messageId:1,chatId:'private'}),
      createCombination:async(_env,recordIds)=>{calls.push(['create',recordIds]);return{status:201,body:{ok:true,combination:{combinationId:'combo-fixed'}}};},
      requestCombination:async(_env,combinationId)=>{calls.push(['request',combinationId]);return{status:200,body:{ok:true,combination:{combinationId}}};}
    }
  });
  assert.deepEqual(calls,[['create',['record-pick-1','record-pick-2']],['request','combo-fixed']]);
  assert.equal(result.combination.ok,true);
  assert.equal(result.metrics.combinationReviewRequested,true);
});

// 2026-09-02 (commit bd047a92, "restore mandatory 3-bookmaker LIVE consensus"): Bet365 is
// mandatory but no longer sufficient on its own -- src/policy/live-policy.js now requires
// LIVE_MINIMUM_BOOKMAKERS_REQUIRED=3 distinct bookmakers with LIVE_PEER_DEPTH_OPTIONAL=false.
// This locks in the restored gate: Bet365-only and Bet365-plus-one-peer both stay blocked with
// THREE_BOOKMAKER_CONSENSUS_REQUIRED; only a genuine 3rd distinct bookmaker clears it.
test('LIVE requires Bet365 plus at least two peer bookmakers as the mandatory 3-bookmaker consensus gate',async()=>{
  const {fetchLiveConsensus}=await loadModule();
  const now='2026-07-21T15:00:00.000Z';
  const payload={updatedAt:now,bookmakers:{
    Bet365:[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:2}]}]
  }};
  const bet365Only=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'test-key'},eventId:'event-1',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify(payload),{status:200})});
  assert.equal(bet365Only.ok,false);
  assert.equal(bet365Only.bookmakerCount,1);
  assert.equal(bet365Only.bet365.bookmaker,'Bet365');
  assert.equal(bet365Only.peerDepthOptional,false);
  assert.deepEqual(bet365Only.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const withOnePeerPayload={...payload,bookmakers:{...payload.bookmakers,SingBet:[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:2.04}]}]}};
  const withOnePeer=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'test-key'},eventId:'event-1',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify(withOnePeerPayload),{status:200})});
  assert.equal(withOnePeer.ok,false);
  assert.equal(withOnePeer.bookmakerCount,2);
  assert.deepEqual(withOnePeer.blockers,['THREE_BOOKMAKER_CONSENSUS_REQUIRED']);

  const withTwoPeersPayload={...withOnePeerPayload,bookmakers:{...withOnePeerPayload.bookmakers,Unibet:[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:1.98}]}]}};
  const withTwoPeers=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'test-key'},eventId:'event-1',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify(withTwoPeersPayload),{status:200})});
  assert.equal(withTwoPeers.ok,true);
  assert.equal(withTwoPeers.bookmakerCount,3);
  assert.deepEqual(withTwoPeers.blockers,[]);
});

test('fetchLiveConsensus never fires an uncoordinated direct request while the shared odds-api.io cooldown is active',async()=>{
  const {fetchLiveConsensus}=await loadModule();
  const liveAdapter=require('../../src/ingestion/odds-api-io-bet365-live-adapter.js');
  const now='2026-07-21T15:00:00.000Z',nowMs=Date.parse(now);
  class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
  const LIVE_KV=new MemoryKV();
  await liveAdapter.writeCooldown({LIVE_KV},nowMs,{retryAfter:'120'});
  let fetchCalls=0;
  const result=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV},eventId:'event-1',selected:{market:'next_goal',selection:'home'},nowMs,fetchImpl:async()=>{fetchCalls+=1;return new Response(JSON.stringify({updatedAt:now,bookmakers:{}}),{status:200});}});
  assert.equal(fetchCalls,0);
  assert.equal(result.ok,false);
  assert.equal(result.providerRequests,0);
  assert.equal(result.blockers.includes('ODDS_API_IO_RATE_LIMITED'),true);
});

// 2026-09-02 (commit bd047a92): a real governed LIVE pick now requires the restored 3-bookmaker
// consensus (consensus() below), not the superseded Bet365-only assumption -- see the mandatory
// consensus gate test above.
test('LIVE builds a governed canonical pick and reaches PENDING_HUMAN_REVIEW when all evidence gates are valid',async()=>{
  const {buildLiveCanonicalPick}=await loadModule();
  const built=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:profiles(),consensus:consensus()});
  assert.equal(built.ok,true);
  assert.equal(built.pick.fixture.live,true);
  assert.equal(built.pick.odds.referenceBookmaker,'Bet365');
  assert.equal(built.pick.availableOdds.length,3);
  assert.equal(built.pick.committee.approved,true);
  assert.equal(built.pick.dossier.evidence.historical.sampleSize,18);
  const proposal=proposalFromCanonicalPick(built.pick,{now:'2026-07-21T15:00:01.000Z'});
  assert.equal(proposal.ok,true);
  assert.equal(proposal.proposal.status,'PENDING_HUMAN_REVIEW');
  assert.equal(proposal.proposal.candidate.live,true);
  assert.equal(proposal.proposal.candidate.kickoff,'');
});

test('fails closed when LIVE historical profiles or Bet365 are missing',async()=>{
  const {buildLiveCanonicalPick}=await loadModule();
  const withoutProfiles=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:[],consensus:bet365OnlyConsensus()});
  assert.equal(withoutProfiles.ok,false);
  assert.equal(withoutProfiles.blockers.includes('HOME_HISTORICAL_PROFILE_REQUIRED'),true);
  const peerOnly=consensus().quotes.slice(1);
  const withoutBet365=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:profiles(),consensus:{ok:false,quotes:peerOnly,bookmakerCount:2,bet365:null,peerDepthOptional:true,peerBookmakers:peerOnly.map(quote=>quote.bookmaker),blockers:['BET365_VERIFICATION_REQUIRED']}});
  assert.equal(withoutBet365.ok,false);
  assert.equal(withoutBet365.blockers.includes('BET365_VERIFICATION_REQUIRED'),true);
});

test('keeps prematch kickoff mandatory while permitting a fully governed LIVE observation without a fabricated kickoff',()=>{
  const builtPick={
    id:'live-1',eventId:'fixture-live',competition:'Test',fixture:{home:'Alpha',away:'Beta',kickoff:null,status:'LIVE',live:true,minute:64,scoreline:'0-0'},market:{name:'next_goal',selection:'home'},
    odds:{price:2,referenceBookmaker:'Bet365',referenceBookmakerOdd:2,referenceBookmakerOddTimestamp:'2026-07-21T15:00:00.000Z',referenceBookmakerVerified:true},
    intelligence:{modelProbability:0.64,edge:0.14,expectedValue:0.28,confidencePct:70,dataQualityPct:82},
    explanation:{grounded:{summary:'Selección home respaldada por presión estadística live, precio positivo y profundidad de mercado verificada.',risks:['El partido puede cambiar después de la observación.']}},
    committee:{approved:true,vetoes:[],risks:['El partido puede cambiar después de la observación.'],thesis:'Selección home respaldada por presión estadística live, precio positivo y profundidad de mercado verificada.'},
    dossier:{evidence:{historical:{sampleSize:10},sporting:{homeForm:{matches:10},awayForm:{matches:10}},market:{market:'next_goal',selection:'home',bet365Reference:{decimalOdd:2}},live:{minute:64,sampleSize:4}},committee:{approved:true,vetoes:[],risks:['El partido puede cambiar después de la observación.'],thesis:'Selección home respaldada por presión estadística live, precio positivo y profundidad de mercado verificada.'}},
    source:{opportunity:{eventId:'fixture-live',market:'next_goal',selection:'home',quoteTimestamp:'2026-07-21T15:00:00.000Z'}},generatedAt:'2026-07-21T15:00:00.000Z'
  };
  const live=proposalFromCanonicalPick(builtPick,{now:'2026-07-21T15:00:01.000Z'});
  assert.equal(live.ok,true);
  const prematch=proposalFromCanonicalPick({...builtPick,fixture:{...builtPick.fixture,live:false,status:'PRE_MATCH'}},{now:'2026-07-21T15:00:01.000Z'});
  assert.equal(prematch.ok,false);
  assert.equal(prematch.blockers.includes('KICKOFF_REQUIRED'),true);
});
