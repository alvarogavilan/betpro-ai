#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const outputPath=process.argv[2]||'live-shadow-ledger.json';
const inputPaths=process.argv.slice(3).length?process.argv.slice(3):['live-best.json','live-top.json','live-debug-top.json'];
const base=String(process.env.BETPRO_WORKER_BASE_URL||'').trim().replace(/\/$/,'');
const adminToken=String(process.env.BETPRO_ADMIN_TOKEN||'').trim();

function finish(body,code=0){
  writeFileSync(outputPath,JSON.stringify(body,null,2));
  process.exit(code);
}

function read(path){
  try{return JSON.parse(readFileSync(path,'utf8'));}
  catch{return null;}
}

function candidates(payload){
  if(!payload||typeof payload!=='object')return [];
  return [
    payload?.bestPick?.proposal,
    payload?.bestPick,
    payload?.proposal,
    payload?.top?.[0]?.proposal,
    payload?.top?.[0],
    payload?.highValue?.[0]?.proposal,
    payload?.highValue?.[0]
  ].filter((value)=>value&&typeof value==='object');
}

function isVerifiedLiveProposal(proposal){
  const candidate=proposal?.candidate&&typeof proposal.candidate==='object'?proposal.candidate:{};
  const live=candidate.live===true||String(candidate.status||'').toUpperCase().includes('LIVE');
  return proposal.status==='PENDING_HUMAN_REVIEW'&&live;
}

if(!base||!adminToken)finish({ok:false,error:'PROTECTED_CONFIGURATION_REQUIRED'},1);

let proposal=null,source=null;
for(const path of inputPaths){
  const payload=read(path);
  const match=candidates(payload).find(isVerifiedLiveProposal);
  if(match){proposal=match;source=path;break;}
}

if(!proposal)finish({ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_PROPOSAL',inputs:inputPaths});

const response=await fetch(`${base}/api/admin/picks/shadow-ledger`,{
  method:'POST',
  headers:{'content-type':'application/json','x-admin-token':adminToken},
  body:JSON.stringify({proposal,humanReviewApproved:false})
});
let body={};
try{body=await response.json();}catch{}
const duplicate=response.status===422&&Array.isArray(body?.blockers)&&body.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
if(response.status===201||duplicate){
  finish({...body,ok:true,source,idempotent:duplicate||body?.idempotent===true,httpStatus:response.status});
}
finish({...body,ok:false,source,error:body?.error||'LIVE_SHADOW_LEDGER_PERSIST_FAILED',httpStatus:response.status},1);
