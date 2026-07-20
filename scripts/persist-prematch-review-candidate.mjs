#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { persistLiveCandidate } from './persist-live-auto-candidate.mjs';
import { requestPrivateReviewTelegram } from './request-private-review-telegram.mjs';

const inputPath=process.argv[2]||'prematch-readiness.json';
const outputPath=process.argv[3]||'prematch-shadow-ledger.json';
const liveOutputPath='live-auto-delivery.json';
const base=String(process.env.BETPRO_WORKER_BASE_URL||'').trim().replace(/\/$/,'');
const adminToken=String(process.env.BETPRO_ADMIN_TOKEN||'').trim();

function finish(body,code=0){writeFileSync(outputPath,JSON.stringify(body,null,2));process.exit(code);}
async function responseJson(response){try{return await response.json();}catch{return {};}}

if(!base||!adminToken)finish({ok:false,error:'PROTECTED_CONFIGURATION_REQUIRED'},1);
let readiness;
try{readiness=JSON.parse(readFileSync(inputPath,'utf8'));}
catch(error){finish({ok:false,error:'PREMATCH_READINESS_INVALID',detail:String(error?.message||error)},1);}

let prematch={ok:true,skipped:true,reason:'NO_BEST_PICK'};
const proposal=readiness?.bestPick?.proposal??readiness?.bestPick??null;
if(proposal){
  if(proposal.status!=='PENDING_HUMAN_REVIEW')prematch={ok:true,skipped:true,reason:'BEST_PICK_NOT_PENDING_HUMAN_REVIEW',status:proposal.status??null};
  else{
    const response=await fetch(`${base}/api/admin/picks/shadow-ledger`,{method:'POST',headers:{'content-type':'application/json','x-admin-token':adminToken},body:JSON.stringify({proposal,humanReviewApproved:false})});
    const body=await responseJson(response);
    const duplicate=response.status===422&&Array.isArray(body?.blockers)&&body.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
    prematch=response.status===201||duplicate?{...body,ok:true,idempotent:duplicate||body?.idempotent===true,httpStatus:response.status}:{...body,ok:false,error:body?.error||'PREMATCH_SHADOW_LEDGER_PERSIST_FAILED',httpStatus:response.status};
    if(prematch.ok===true){
      const privateReview=await requestPrivateReviewTelegram({base,adminToken});
      prematch={...prematch,privateReview};
      if(privateReview.ok!==true)prematch={...prematch,ok:false,error:privateReview.error||'PREMATCH_PRIVATE_REVIEW_TELEGRAM_FAILED'};
    }
  }
}

const payloads=[];
for(const endpoint of ['best','top','debug-top']){
  try{
    const response=await fetch(`${base}/live/${endpoint}`);
    payloads.push({source:`live-${endpoint}`,payload:await responseJson(response)});
  }catch(error){payloads.push({source:`live-${endpoint}`,payload:null,error:String(error?.message||error)});}
}
const liveAuto=await persistLiveCandidate({base,adminToken,payloads});
writeFileSync(liveOutputPath,JSON.stringify(liveAuto,null,2));
console.log(JSON.stringify({prematchPrivateReviewOk:prematch?.privateReview?.ok??null,prematchPrivateReviewDuplicate:prematch?.privateReview?.duplicate===true,liveAutoOk:liveAuto.ok===true,liveAutoSkipped:liveAuto.skipped===true,liveAutoReason:liveAuto.reason??null,liveAutoSource:liveAuto.source??null,liveAutoHttpStatus:liveAuto.httpStatus??null,liveAutoIdempotent:liveAuto.idempotent===true,livePrivateReviewOk:liveAuto?.privateReview?.ok??null}));
const result={...prematch,liveAuto};
finish(result,prematch.ok!==true||liveAuto.ok!==true?1:0);
