#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const inputPath=process.argv[2]||'prematch-readiness.json';
const outputPath=process.argv[3]||'prematch-shadow-ledger.json';
const base=String(process.env.BETPRO_WORKER_BASE_URL||'').trim().replace(/\/$/,'');
const adminToken=String(process.env.BETPRO_ADMIN_TOKEN||'').trim();

function finish(body,code=0){
  writeFileSync(outputPath,JSON.stringify(body,null,2));
  process.exit(code);
}

if(!base||!adminToken)finish({ok:false,error:'PROTECTED_CONFIGURATION_REQUIRED'},1);
let readiness;
try{readiness=JSON.parse(readFileSync(inputPath,'utf8'));}
catch(error){finish({ok:false,error:'PREMATCH_READINESS_INVALID',detail:String(error?.message||error)},1);}

const proposal=readiness?.bestPick?.proposal??readiness?.bestPick??null;
if(!proposal)finish({ok:true,skipped:true,reason:'NO_BEST_PICK'});
if(proposal.status!=='PENDING_HUMAN_REVIEW')finish({ok:true,skipped:true,reason:'BEST_PICK_NOT_PENDING_HUMAN_REVIEW',status:proposal.status??null});

const response=await fetch(`${base}/api/admin/picks/shadow-ledger`,{
  method:'POST',
  headers:{'content-type':'application/json','x-admin-token':adminToken},
  body:JSON.stringify({proposal,humanReviewApproved:false})
});
let body={};
try{body=await response.json();}catch{}
const duplicate=response.status===422&&Array.isArray(body?.blockers)&&body.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
if(response.status===201||duplicate){
  finish({...body,ok:true,idempotent:duplicate||body?.idempotent===true,httpStatus:response.status});
}
finish({...body,ok:false,error:body?.error||'PREMATCH_SHADOW_LEDGER_PERSIST_FAILED',httpStatus:response.status},1);
