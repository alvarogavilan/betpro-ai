function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }

function safeId(value){
  return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,'');
}

function publicationSnapshot(proposal,candidate){
  const committee=proposal?.committee&&typeof proposal.committee==='object'?proposal.committee:{};
  return {
    homeTeam:text(candidate.homeTeam),
    awayTeam:text(candidate.awayTeam),
    competition:text(candidate.competition||candidate.league),
    market:text(candidate.market),
    selection:text(candidate.selection),
    odds:number(candidate.odds),
    bookmaker:text(candidate.bookmaker||'Bet365'),
    sportsThesis:text(proposal.sportsThesis),
    bet365Verified:candidate.bet365Verified===true,
    committeeApproved:committee.approved===true
  };
}

export function buildShadowPickRecord(input = {}) {
  const proposal=input.proposal && typeof input.proposal==='object' ? input.proposal : {};
  const candidate=proposal.candidate && typeof proposal.candidate==='object' ? proposal.candidate : {};
  const status=text(proposal.status);
  const fixtureId=text(candidate.fixtureId);
  const market=text(candidate.market);
  const selection=text(candidate.selection);
  const observedAt=text(candidate.observedAt || input.observedAt);
  const odds=number(candidate.odds);
  const blockers=[];

  if(status!=='PENDING_HUMAN_REVIEW') blockers.push('PROPOSAL_NOT_PENDING_HUMAN_REVIEW');
  if(!fixtureId) blockers.push('FIXTURE_ID_REQUIRED');
  if(!market) blockers.push('MARKET_REQUIRED');
  if(!selection) blockers.push('SELECTION_REQUIRED');
  if(!observedAt || Number.isNaN(Date.parse(observedAt))) blockers.push('OBSERVED_AT_REQUIRED');
  if(odds===null || odds<=1) blockers.push('VALID_ODDS_REQUIRED');
  if(proposal?.safety?.humanReviewRequired===false || input.humanReviewApproved===true) blockers.push('HUMAN_REVIEW_MUST_REMAIN_PENDING');

  const recordId=safeId(input.recordId || `${fixtureId}:${market}:${selection}:${observedAt}`);
  if(!recordId) blockers.push('RECORD_ID_REQUIRED');

  return {
    ok:blockers.length===0,
    blockers,
    record:blockers.length===0?{
      schemaVersion:2,
      recordId,
      state:'SHADOW_PENDING_HUMAN_REVIEW',
      fixtureId,
      market,
      selection,
      odds,
      observedAt:new Date(observedAt).toISOString(),
      proposalStatus:status,
      evidenceHash:text(input.evidenceHash),
      publication:publicationSnapshot(proposal,candidate),
      createdAt:new Date(input.now || Date.now()).toISOString(),
      outcome:null,
      closingOdds:null,
      clv:null,
      externalEffectsExecuted:false,
      humanReviewRequired:true,
      humanReviewApproved:false,
      telegram:{sent:false}
    }:null,
    safety:{publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true}
  };
}

export async function persistShadowPickRecord(env = {}, input = {}) {
  const built=buildShadowPickRecord(input);
  if(!built.ok) return {...built,persisted:false};
  if(!env?.LIVE_KV || typeof env.LIVE_KV.put!=='function') {
    return {...built,ok:false,blockers:['LIVE_KV_REQUIRED'],persisted:false};
  }
  const key=`betpro:shadow:picks:${built.record.recordId}`;
  const existingRaw=typeof env.LIVE_KV.get==='function' ? await env.LIVE_KV.get(key) : null;
  if(existingRaw){
    let existing=null; try{existing=JSON.parse(existingRaw);}catch{}
    if(existing&&(!existing.publication||!existing.publication.homeTeam)&&built.record.publication.homeTeam){
      const enriched={...existing,schemaVersion:2,publication:built.record.publication,telegram:existing.telegram||{sent:false},humanReviewApproved:existing.humanReviewApproved===true};
      await env.LIVE_KV.put(key,JSON.stringify(enriched));
      return {...built,record:enriched,ok:true,blockers:[],persisted:false,enriched:true,key};
    }
    return {...built,record:existing||built.record,ok:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],persisted:false,key};
  }
  await env.LIVE_KV.put(key,JSON.stringify(built.record));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:built.record.recordId,createdAt:built.record.createdAt,state:built.record.state}));
  return {...built,persisted:true,key};
}

export default {buildShadowPickRecord,persistShadowPickRecord};
