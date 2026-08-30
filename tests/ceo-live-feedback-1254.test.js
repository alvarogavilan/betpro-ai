const test=require('node:test');
const assert=require('node:assert/strict');

function fixtures(count,start='2026-01-01T12:00:00.000Z'){
  const base=Date.parse(start);
  return Array.from({length:count},(_,index)=>({data:{date:new Date(base+index*86400000).toISOString()}}));
}

const summary=(matches,wins,draws,losses)=>({
  matches,wins,draws,losses,goalsFor:wins*2+draws,goalsAgainst:losses*2+draws,
  goalsForPerMatch:1.6,goalsAgainstPerMatch:0.9,cleanSheetPct:42.5,bttsPct:48.2,over15Pct:71.4,over25Pct:55.6,
  recent10:{matches:10,wins:6,draws:2,losses:2,goalsFor:18,goalsAgainst:9},
  home:{matches:20,wins:13,draws:4,losses:3,goalsFor:38,goalsAgainst:16},
  away:{matches:20,wins:8,draws:6,losses:6,goalsFor:29,goalsAgainst:25}
});

test('CEO LIVE candidate exposes real fixture and deep dated evidence without becoming a pick',async()=>{
  const mod=await import('../src/operations/ceo-live-candidate-feedback.js');
  const snapshot={verifiedCandidates:[{
    fixtureId:9001,homeTeam:'Real Betis',awayTeam:'Athletic Club',competition:'LaLiga',minute:63,scoreline:'1-0',
    radar:{signalCount:7,momentumScore:72,dominantSide:'home',suggestedThesis:'El Betis mantiene presión sostenida y la línea conserva valor según el mercado verificado.',bestVerifiedMarket:{market:'totals',selection:'over',line:2.5,period:'live',modelProbability:0.61,expectedValue:0.085,edge:0.07,confidence:0.74},prefetchedConsensusQuotes:[{bookmaker:'Bet365',market:'totals',selection:'over',line:2.5,period:'live',decimalOdd:1.91,timestamp:'2026-08-30T20:59:30.000Z'}],blockers:['THREE_BOOKMAKER_CONSENSUS_REQUIRED']},
    liveHistoricalContext:{available:true,generatedAt:'2026-08-30T20:59:00.000Z',warehouse:{source:'betpro-private-football-warehouse'},blockers:[],homeFixtures:fixtures(40),awayFixtures:fixtures(36,'2026-02-01T12:00:00.000Z'),headToHead:fixtures(12,'2024-01-01T12:00:00.000Z'),summaries:{home:summary(40,23,9,8),away:summary(36,17,10,9),headToHead:{matches:12,homeTeam:summary(12,6,3,3),awayTeam:summary(12,3,3,6)}}},
    libraryEvidence:{joined:true,matchedEntityCount:6,matchedTypes:['PLAYER','REFEREE','STADIUM'],entitiesByType:{PLAYER:[{name:'Jugador Uno'},{name:'Jugador Dos'}],REFEREE:[{name:'Árbitro Verificado'}],STADIUM:[{name:'Estadio Verificado'}]},citations:[{retrievedAt:'2026-08-30T20:50:00.000Z'}],blockers:[]}
  }]};
  const candidate=mod.selectCeoLiveCandidate(snapshot,{nearestBlocker:'THREE_BOOKMAKER_CONSENSUS_REQUIRED'});
  assert.equal(candidate.homeTeam,'Real Betis');
  assert.equal(candidate.awayTeam,'Athletic Club');
  assert.equal(candidate.notAPick,true);
  assert.equal(candidate.historicalEvidence.home.fixtures,40);
  assert.equal(candidate.historicalEvidence.away.fixtures,36);
  assert.equal(candidate.historicalEvidence.headToHead.matches,12);
  assert.equal(candidate.historicalEvidence.registry.referees[0],'Árbitro Verificado');
  const message=mod.buildCeoCandidateMessage(candidate);
  assert.match(message,/Real Betis/);
  assert.match(message,/Athletic Club/);
  assert.match(message,/40 partidos/);
  assert.match(message,/36 partidos/);
  assert.match(message,/12 enfrentamientos/);
  assert.match(message,/Árbitro Verificado/);
  assert.match(message,/NO ES PICK OFICIAL/);
  assert.doesNotMatch(message,/Equipo A|Equipo B/);
});

test('CEO trace fallback still names the real fixture when market data is blocked upstream',async()=>{
  const mod=await import('../src/operations/ceo-live-candidate-feedback.js');
  const candidate=mod.selectCeoLiveCandidate({bet365PipelineTrace:[{fixtureId:77,homeTeam:'Club América',awayTeam:'Pumas UNAM',lostAt:'bet365_payload',reason:'BET365_LIVE_PAYLOAD_MISSING'}]},{nearestBlocker:'BET365_LIVE_PAYLOAD_MISSING'});
  assert.equal(candidate.homeTeam,'Club América');
  assert.equal(candidate.awayTeam,'Pumas UNAM');
  assert.equal(candidate.provisionalVerdict,'SIN_VEREDICTO_TECNICO');
  assert.match(mod.buildCeoCandidateMessage(candidate),/BET365_LIVE_PAYLOAD_MISSING/);
});

test('operational status Telegram is permanently suppressed while status persistence remains callable',async()=>{
  const mod=await import('../src/operations/pick-lane-operational-status.js');
  const result=await mod.notifyPickLaneOperationalStatus({},{});
  assert.equal(result.ok,true);
  assert.equal(result.notified,false);
  assert.equal(result.skipped,'CEO_STATUS_TELEGRAM_DISABLED');
});
