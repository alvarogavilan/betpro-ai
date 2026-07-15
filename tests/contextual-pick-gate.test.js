const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function load(){ sequence+=1; return import(`../src/intelligence/auditable-pick-proposal.js?context=${sequence}`); }

function baseInput(){
  return {
    now:'2026-07-15T20:00:00Z',
    candidate:{
      fixtureId:'fixture-1',competitionId:'competition-1',liveMode:false,
      kickoffAt:'2026-07-15T22:00:00Z',observedAt:'2026-07-15T19:59:00Z',
      market:'match_winner',selection:'home',odds:2.1
    },
    sportsThesis:'Home side has the stronger verified sporting case.',
    memories:[],
    dataQualityScore:100,
    providerAgreementScore:100,
    historicalQualityScore:100
  };
}

test('unverified contextual rumours add a real proposal blocker',async()=>{
  const { buildAuditablePickProposal }=await load();
  const proposal=buildAuditablePickProposal({
    ...baseInput(),
    contextualSignals:[{
      type:'transfer_rumour',team:'Alpha',player:'A',summary:'Anonymous claim',
      sources:[{ tier:'social_unverified',publishedAt:'2026-07-15T19:00:00Z',publisher:'social',url:'https://example.test/social' }]
    }]
  });
  assert.equal(proposal.status,'BLOCKED');
  assert.ok(proposal.blockers.includes('UNVERIFIED_RUMOUR_PRESENT'));
  assert.equal(proposal.contextualIntelligence.guarantees.rumoursCanApprovePick,false);
});

test('documented rivalry remains context only and adds no blocker',async()=>{
  const { buildAuditablePickProposal }=await load();
  const proposal=buildAuditablePickProposal({
    ...baseInput(),
    contextualSignals:[{
      type:'rivalry',team:'Argentina',opponent:'England',summary:'Documented competitive history',
      meetings:14,decisiveMatches:4,historyYears:60,
      sources:[{ tier:'governing_body',publishedAt:'2000-01-01T00:00:00Z',publisher:'official',url:'https://example.test/history' }]
    }]
  });
  assert.equal(proposal.contextualIntelligence.contextOnly.length,1);
  assert.equal(proposal.blockers.includes('UNVERIFIED_RUMOUR_PRESENT'),false);
  assert.equal(proposal.contextualIntelligence.guarantees.rivalryCanApprovePick,false);
});