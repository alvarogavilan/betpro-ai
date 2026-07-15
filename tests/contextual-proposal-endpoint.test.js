const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function load(){ sequence+=1; return import(`../src/operations/internal-pick-admin.js?contextEndpoint=${sequence}`); }

function request(body,token='secret'){
  return new Request('https://example.test/api/admin/picks/proposals/build-with-context',{
    method:'POST',headers:{'content-type':'application/json','x-admin-token':token},body:JSON.stringify(body)
  });
}

function baseBody(){
  return {
    now:'2026-07-15T20:00:00Z',
    candidate:{fixtureId:'fixture-1',homeTeam:'Alpha FC',awayTeam:'Beta FC',competitionId:'c1',liveMode:false,kickoffAt:'2026-07-15T22:00:00Z',observedAt:'2026-07-15T19:59:00Z',market:'match_winner',selection:'home',odds:2.1},
    sportsThesis:'Verified sporting thesis.',memories:[],dataQualityScore:100,providerAgreementScore:100,historicalQualityScore:100
  };
}

test('contextual proposal endpoint fails closed when feed is not configured',async()=>{
  const { handleInternalPickAdmin }=await load();
  const response=await handleInternalPickAdmin(request(baseBody()),{BETPRO_ADMIN_TOKEN:'secret'});
  const body=await response.json();
  assert.equal(response.status,424);
  assert.equal(body.error,'context_feed_not_configured');
  assert.equal(body.externalEffectsExecuted,false);
});

test('contextual proposal endpoint requires exact fixture identity',async()=>{
  const { handleInternalPickAdmin }=await load();
  const input=baseBody(); delete input.candidate.homeTeam;
  const response=await handleInternalPickAdmin(request(input),{BETPRO_ADMIN_TOKEN:'secret'});
  const body=await response.json();
  assert.equal(response.status,400);
  assert.equal(body.error,'fixture_identity_required');
});
