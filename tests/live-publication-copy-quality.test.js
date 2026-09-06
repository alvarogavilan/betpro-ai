const test=require('node:test');
const assert=require('node:assert/strict');

async function modules(){
  const manual=await import('../src/runtime/live-candidate-manual-publish.js');
  const privateLive=await import('../src/runtime/live-candidate-private-telegram.js');
  return{...manual,...privateLive};
}

const candidate={
  visible:true,
  fixtureId:'12345',
  homeTeam:'HNK Hajduk Split',
  awayTeam:'NK Lokomotiva Zagreb',
  competition:'HNL',
  minute:45,
  scoreline:'1-0',
  market:'asian_handicap_live',
  selection:'home',
  line:-0.75,
  bet365:{verified:true,price:1.68,ageSeconds:8,timestamp:'2026-08-31T18:20:00Z'},
  modelProbability:0.70,
  impliedProbability:1/1.68,
  fairOdds:1/0.70,
  edge:0.70-(1/1.68),
  expectedValue:(0.70*1.68)-1,
  stats:{
    coverageSufficient:true,
    home:{xg:1.25,totalShots:9,shotsOnTarget:4,corners:4},
    away:{xg:0.32,totalShots:3,shotsOnTarget:1,corners:1}
  },
  sportsEvidence:{thesis:'Hajduk sostiene la presión territorial y la producción ofensiva con ventaja clara en ocasiones.'},
  historicalEvidence:{
    available:true,
    analysedHomeFixtures:20,
    analysedAwayFixtures:20,
    analysedHeadToHead:0,
    home:{
      matches:20,wins:12,draws:5,losses:3,recent10:{matches:10,wins:7,draws:2,losses:1},
      winByOnePct:30,winByTwoPlusPct:30,goalsForPerMatch:1.75,goalsAgainstPerMatch:0.95,goalDifferencePerMatch:0.80,
      home:{matches:10,wins:8,draws:1,losses:1,winByOnePct:30,winByTwoPlusPct:50,goalsForPerMatch:2.0,goalsAgainstPerMatch:0.8,goalDifferencePerMatch:1.2}
    },
    away:{
      matches:20,wins:6,draws:5,losses:9,recent10:{matches:10,wins:3,draws:2,losses:5},
      lossByOnePct:20,lossByTwoPlusPct:25,
      away:{matches:10,wins:2,draws:3,losses:5,lossByOnePct:20,lossByTwoPlusPct:30}
    }
  },
  fixtureDetails:{country:'Croacia',competition:'HNL'}
};

test('X copy is compact, complete and social-ready',async()=>{
  const{xText}=await modules();
  const copy=xText(candidate);
  assert.ok(copy.length<=280,`X copy has ${copy.length} chars`);
  assert.match(copy,/PICK LIVE/i);
  assert.match(copy,/Hajduk/i);
  assert.match(copy,/-0\.75/);
  assert.match(copy,/Bet365 @1\.68/);
  assert.match(copy,/#FutbolEnDirecto/);
  assert.doesNotMatch(copy,/undefined|null/i);
});

test('CEO Telegram dossier is decision-first and contains no legacy/empty language',async()=>{
  const{buildPrivateLiveNearMissMessage}=await modules();
  const copy=buildPrivateLiveNearMissMessage(candidate,true);
  assert.match(copy,/🎯 <b>APUESTA<\/b>/);
  assert.match(copy,/Bet365 @1\.68/);
  assert.match(copy,/Modelo BetPro <b>70\.0%<\/b>/);
  assert.match(copy,/Bet365 implica/);
  assert.match(copy,/POR QUÉ TIENE SENTIDO/);
  assert.match(copy,/HISTÓRICO PROFUNDO/);
  assert.match(copy,/HNK Hajduk Split/);
  assert.match(copy,/local/);
  assert.match(copy,/ganó por 2\+/);
  assert.match(copy,/DG\/partido/);
  assert.match(copy,/Uso del histórico/);
  assert.doesNotMatch(copy,/formato de datos anterior|no disponible en este expediente|undefined|null/i);
  assert.equal((copy.match(/—/g)||[]).length,1);
});
