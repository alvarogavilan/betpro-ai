const test=require('node:test');
const assert=require('node:assert/strict');
const {proposalFromCanonicalPick}=require('../../src/orchestration/pick-review-handoff');

function liveBttsPick(line=''){
  const observedAt='2026-08-31T06:25:00.000Z';
  const thesis='BTTS sí conserva valor positivo con presión ofensiva observable, evidencia histórica suficiente y una referencia Bet365 exacta y fresca.';
  const risks=['El ritmo ofensivo puede caer después de la observación live.'];
  const evidence={
    historical:{sampleSize:24,homeMatches:12,awayMatches:12},
    sporting:{liveMomentum:{signalCount:5,dominantSide:'home'}},
    market:{market:'btts',selection:'yes',bookmakers:1,bet365Reference:{decimalOdd:2.0}}
  };
  const committee={approved:true,vetoes:[],risks,thesis};
  return {
    id:'LIVE-777-btts-live-yes-none',
    eventId:'777',
    competition:'Test League',
    fixture:{home:'Alpha',away:'Beta',status:'LIVE',live:true,minute:64,scoreline:'1-0'},
    market:{name:'btts',selection:'yes',line:line===''?null:line,period:'live'},
    odds:{price:2.0,referenceBookmaker:'Bet365',referenceBookmakerOdd:2.0,referenceBookmakerOddTimestamp:observedAt,referenceBookmakerVerified:true},
    intelligence:{modelProbability:0.60,edge:0.10,expectedValue:0.20,fairOdds:1/0.60,confidencePct:68,riskPct:32,dataQualityPct:80},
    availableOdds:[{bookmaker:'Bet365',decimalOdd:2.0,quoteTimestamp:observedAt,period:'live'}],
    committee,
    dossier:{eventId:'777',competition:'Test League',evidence,committee},
    source:{opportunity:{eventId:'777',market:'btts',selection:'yes',line,quoteTimestamp:observedAt,sportingThesis:thesis,risks}},
    generatedAt:observedAt
  };
}

test('LIVE lineless market with blank upstream line reaches PENDING_HUMAN_REVIEW',()=>{
  const result=proposalFromCanonicalPick(liveBttsPick(''),{now:'2026-08-31T06:25:10.000Z'});
  assert.equal(result.ok,true);
  assert.equal(result.proposal.status,'PENDING_HUMAN_REVIEW');
  assert.equal(result.blockers.includes('LINE_NOT_APPLICABLE_TO_SELECTION'),false);
});

test('explicit numeric zero line on a lineless LIVE market remains hard-blocked',()=>{
  const result=proposalFromCanonicalPick(liveBttsPick(0),{now:'2026-08-31T06:25:10.000Z'});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('LINE_NOT_APPLICABLE_TO_SELECTION'),true);
});
