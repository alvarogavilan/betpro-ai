const SAFE=Object.freeze({advisoryOnly:true,canApprovePick:false,canPublish:false,canBet:false,humanReviewRequired:true});
const TRUST=Object.freeze({OFFICIAL_CLUB:1,OFFICIAL_COMPETITION:.98,OFFICIAL_FEDERATION:.98,ACCREDITED_JOURNALIST:.8,REPUTABLE_MEDIA:.7,AGGREGATOR:.35,SOCIAL_RUMOUR:.1});
function text(v){return String(v??'').trim();}
function iso(v){const ms=Date.parse(v||'');return Number.isFinite(ms)?new Date(ms).toISOString():null;}
function list(v){return [...new Set((Array.isArray(v)?v:[]).map(text).filter(Boolean))];}
export function normalizeMediaEvidence(input={}){
 const blockers=[];const id=text(input.id),fixtureId=text(input.fixtureId),teamId=text(input.teamId),sourceType=text(input.sourceType).toUpperCase(),sourceRef=text(input.sourceRef),publishedAt=iso(input.publishedAt),observedAt=iso(input.observedAt),claimType=text(input.claimType).toUpperCase(),subjectId=text(input.subjectId),statement=text(input.statement);
 if(!id)blockers.push('EVIDENCE_ID_REQUIRED');if(!fixtureId)blockers.push('FIXTURE_REQUIRED');if(!teamId)blockers.push('TEAM_REQUIRED');if(!(sourceType in TRUST))blockers.push('UNSUPPORTED_SOURCE_TYPE');if(!sourceRef)blockers.push('SOURCE_REFERENCE_REQUIRED');if(!publishedAt)blockers.push('PUBLISHED_AT_REQUIRED');if(!observedAt)blockers.push('OBSERVED_AT_REQUIRED');if(!claimType)blockers.push('CLAIM_TYPE_REQUIRED');if(!subjectId)blockers.push('SUBJECT_REQUIRED');if(!statement)blockers.push('STATEMENT_REQUIRED');
 const trust=TRUST[sourceType]??0;const confirmed=input.confirmed===true;const retracted=input.retracted===true;const edited=input.edited===true;const corroboratingRefs=list(input.corroboratingRefs);
 if(retracted)blockers.push('SOURCE_RETRACTED');if(trust<.7&&!confirmed)blockers.push('UNCONFIRMED_LOW_TRUST_CLAIM');if(sourceType==='ACCREDITED_JOURNALIST'&&corroboratingRefs.length===0&&!confirmed)blockers.push('CORROBORATION_REQUIRED');
 return {valid:blockers.length===0,id,fixtureId,teamId,sourceType,sourceRef,publishedAt,observedAt,claimType,subjectId,statement,trust,confirmed,retracted,edited,corroboratingRefs,blockers};
}
export function classifyMediaEvidence(input={}){
 const evidence=normalizeMediaEvidence(input);if(!evidence.valid)return {usable:false,status:'REJECTED',evidence,blockers:evidence.blockers,safety:SAFE};
 const fact=evidence.confirmed||evidence.trust>=.98||evidence.corroboratingRefs.length>=2;
 const status=fact?'VERIFIED_FACT':'CREDIBLE_REPORT';
 return {usable:true,status,confidence:Math.min(1,evidence.trust+(evidence.confirmed?.05:0)+(evidence.corroboratingRefs.length>=2?.05:0)),evidence,blockers:[],safety:SAFE};
}
export function buildFixtureMediaBrief(input={}){
 const items=(Array.isArray(input.items)?input.items:[]).map(classifyMediaEvidence);const usable=items.filter(x=>x.usable);const rejected=items.filter(x=>!x.usable);
 const facts=usable.filter(x=>x.status==='VERIFIED_FACT');const reports=usable.filter(x=>x.status==='CREDIBLE_REPORT');const highImpact=facts.filter(x=>['INJURY','SUSPENSION','SQUAD_OMISSION','LINEUP_CONFIRMATION','COACH_DECLARATION'].includes(x.evidence.claimType));
 const blockers=[];if(!text(input.fixtureId))blockers.push('FIXTURE_REQUIRED');if(usable.length===0)blockers.push('NO_USABLE_MEDIA_EVIDENCE');
 return {ok:blockers.length===0,fixtureId:text(input.fixtureId),facts,reports,rejected,highImpact,requiresCommitteeExplanation:highImpact.length>0,blockers,safety:SAFE};
}
export default {normalizeMediaEvidence,classifyMediaEvidence,buildFixtureMediaBrief};