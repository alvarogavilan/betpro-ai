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

function simplePick(id,fixtureId){return{id,eventId:fixtureId};}
function verifiedLibraryEvidence(){return{model:'pick-library-evidence-v1',joined:true,matchedEntityCount:3,matchedTypes:['COMPETITION','TEAM'],entitiesByType:{TEAM:[{id:'team-alpha',name:'Alpha'},{id:'team-beta',name:'Beta'}]},citations:[{entityId:'team-alpha',sourceUrl:'https://example.test/alpha',retrievedAt:'2026-07-21T14:00:00.000Z',licence:'open'},{entityId:'team-beta',sourceUrl:'https://example.test/beta',retrievedAt:'2026-07-21T14:00:00.000Z',licence:'open'}],blockers:[],failClosed:true};}
function liveEvent(){return{
  fixtureId:777,competition:'Test League',homeTeam:'Alpha',awayTeam:'Beta',minute:64,scoreline:'0-0',libraryEvidence:verifiedLibraryEvidence(),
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
];return{ok:true,quotes,bookmakerCount:3,bet365:quotes[0],blockers:[]};}
function profiles(){return[{name:'Alpha',matches:20,form:{wins:12}},{name:'Beta',matches:18,form:{wins:7}}];}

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

test('requires Bet365 plus two distinct fresh peers for an exact live line',async()=>{
  const {fetchLiveConsensus}=await loadModule();
  const now='2026-07-21T15:00:00.000Z';
  const payload={updatedAt:now,bookmakers:{
    Bet365:[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:2}]}],
    SingBet:[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:2.04}]}],
    Unibet:[{name:'NEXT GOAL',updatedAt:now,odds:[{selection:'home',decimalOdd:1.98}]}]
  }};
  const three=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'test-key'},eventId:'event-1',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify(payload),{status:200})});
  assert.equal(three.ok,true);
  assert.equal(three.bookmakerCount,3);
  const twoPayload={...payload,bookmakers:{Bet365:payload.bookmakers.Bet365,SingBet:payload.bookmakers.SingBet}};
  const two=await fetchLiveConsensus({env:{BETPRO_ODDS_API_IO_KEY:'test-key'},eventId:'event-1',selected:{market:'next_goal',selection:'home'},nowMs:Date.parse(now),fetchImpl:async()=>new Response(JSON.stringify(twoPayload),{status:200})});
  assert.equal(two.ok,false);
  assert.equal(two.blockers.includes('THREE_BOOKMAKER_CONSENSUS_REQUIRED'),true);
});

test('builds a governed LIVE canonical pick only with verified provenance, profiles, live stats, Value, Bet365 and committee approval',async()=>{
  const {buildLiveCanonicalPick}=await loadModule();
  const built=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:profiles(),consensus:consensus()});
  assert.equal(built.ok,true);
  assert.equal(built.pick.fixture.live,true);
  assert.equal(built.pick.odds.referenceBookmaker,'Bet365');
  assert.equal(built.pick.availableOdds.length,3);
  assert.equal(built.pick.committee.approved,true);
  assert.equal(built.pick.dossier.evidence.historical.sampleSize,18);
  assert.equal(built.pick.dossier.evidence.historical.verifiedLibraryEvidence.joined,true);
  assert.equal(built.pick.dossier.evidence.historical.verifiedLibraryEvidence.citations.length,2);
  const proposal=proposalFromCanonicalPick(built.pick,{now:'2026-07-21T15:00:01.000Z'});
  assert.equal(proposal.ok,true);
  assert.equal(proposal.proposal.candidate.live,true);
  assert.equal(proposal.proposal.candidate.kickoff,'');
});

test('fails closed when LIVE verified provenance, historical profiles or the third bookmaker are missing',async()=>{
  const {buildLiveCanonicalPick}=await loadModule();
  const eventWithoutLibrary={...liveEvent(),libraryEvidence:{joined:false,matchedEntityCount:0,citations:[],blockers:['VERIFIED_LIBRARY_EVIDENCE_NOT_FOUND']}};
  const withoutLibrary=buildLiveCanonicalPick({event:eventWithoutLibrary,scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:profiles(),consensus:consensus()});
  assert.equal(withoutLibrary.ok,false);
  assert.equal(withoutLibrary.blockers.includes('VERIFIED_LIBRARY_EVIDENCE_REQUIRED'),true);
  assert.equal(withoutLibrary.blockers.includes('VERIFIED_LIBRARY_EVIDENCE_NOT_FOUND'),true);
  const withoutProfiles=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:[],consensus:consensus()});
  assert.equal(withoutProfiles.ok,false);
  assert.equal(withoutProfiles.blockers.includes('HOME_HISTORICAL_PROFILE_REQUIRED'),true);
  const withoutDepth=buildLiveCanonicalPick({event:liveEvent(),scan:{generatedAt:'2026-07-21T15:00:00.000Z'},profiles:profiles(),consensus:{ok:false,quotes:consensus().quotes.slice(0,2),bookmakerCount:2,bet365:consensus().quotes[0],blockers:['THREE_BOOKMAKER_CONSENSUS_REQUIRED']}});
  assert.equal(withoutDepth.ok,false);
  assert.equal(withoutDepth.blockers.includes('THREE_BOOKMAKER_CONSENSUS_REQUIRED'),true);
});

test('keeps prematch kickoff mandatory while permitting a fully governed LIVE observation without a fabricated kickoff',()=>{
  const builtPick={
    id:'live-1',eventId:'fixture-live',competition:'Test',fixture:{home:'Alpha',away:'Beta',kickoff:null,status:'LIVE',live:true,minute:64,scoreline:'0-0'},market:{name:'next_goal',selection:'home'},
    odds:{price:2,referenceBookmaker:'Bet365',referenceBookmakerOdd:2,referenceBookmakerOddTimestamp:'2026-07-21T15:00:00.000Z',referenceBookmakerVerified:true},
    intelligence:{modelProbability:0.64,edge:0.14,expectedValue:0.28},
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
