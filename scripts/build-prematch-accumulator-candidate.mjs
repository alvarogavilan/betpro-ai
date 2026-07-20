#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

function asArray(value){return Array.isArray(value)?value:[];}
function decimalOdd(pick){
  const values=[pick?.odds,pick?.decimalOdds,pick?.price,pick?.bet365Reference?.odds,pick?.marketEvidence?.bet365Odds,pick?.proposal?.odds,pick?.proposal?.decimalOdds];
  for(const value of values){const n=Number(value);if(Number.isFinite(n)&&n>1)return n;}
  return null;
}
function eventId(pick){return String(pick?.eventId??pick?.fixtureId??pick?.candidate?.eventId??pick?.candidate?.fixtureId??pick?.proposal?.eventId??pick?.proposal?.fixtureId??'').trim();}
function pendingPrematch(pick){
  const proposal=pick?.proposal&&typeof pick.proposal==='object'?pick.proposal:pick;
  const candidate=proposal?.candidate&&typeof proposal.candidate==='object'?proposal.candidate:{};
  const live=candidate.live===true||String(candidate.status||proposal?.status||'').toUpperCase().includes('LIVE');
  const status=String(proposal?.status||pick?.status||'').toUpperCase();
  return !live&&status==='PENDING_HUMAN_REVIEW'&&decimalOdd(proposal)!==null&&eventId(proposal);
}
function candidates(readiness={}){
  const raw=[...asArray(readiness.rankedPicks),...asArray(readiness.picks),...asArray(readiness.opportunities),readiness.bestPick,readiness.canonicalPick].filter(Boolean);
  const unique=[];const seen=new Set();
  for(const pick of raw){
    const proposal=pick?.proposal&&typeof pick.proposal==='object'?pick.proposal:pick;
    if(!pendingPrematch(proposal))continue;
    const id=eventId(proposal);if(seen.has(id))continue;seen.add(id);unique.push(proposal);
  }
  return unique;
}
export function buildPrematchAccumulator(readiness={}){
  const eligible=candidates(readiness);
  if(eligible.length<2)return {ok:true,skipped:true,reason:'ACCUMULATOR_REQUIRES_MULTIPLE_VALIDATED_PREMATCH_PICKS',eligibleLegs:eligible.length};
  const legs=eligible.slice(0,3).map((proposal)=>({eventId:eventId(proposal),proposal,decimalOdds:decimalOdd(proposal)}));
  const combinedOdds=Number(legs.reduce((total,leg)=>total*leg.decimalOdds,1).toFixed(2));
  return {ok:true,skipped:false,status:'PENDING_HUMAN_REVIEW',type:'PREMATCH_ACCUMULATOR',legs,legCount:legs.length,combinedOdds,bet365Required:true,humanReviewRequired:true,automaticPublishing:false};
}

if(process.argv[1]&&process.argv[1].endsWith('build-prematch-accumulator-candidate.mjs')){
  const input=process.argv[2]||'prematch-readiness.json';
  const output=process.argv[3]||'prematch-accumulator.json';
  let readiness={};
  try{readiness=JSON.parse(readFileSync(input,'utf8'));}catch(error){writeFileSync(output,JSON.stringify({ok:false,error:'PREMATCH_READINESS_INVALID',detail:String(error?.message||error)},null,2));process.exit(1);}
  const result=buildPrematchAccumulator(readiness);writeFileSync(output,JSON.stringify(result,null,2));console.log(JSON.stringify({accumulator:result.status??result.reason,legs:result.legCount??result.eligibleLegs??0,combinedOdds:result.combinedOdds??null}));
}
