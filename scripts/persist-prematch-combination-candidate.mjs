#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

function text(value){return String(value??'').trim();}
async function json(response){try{return await response.json();}catch{return {};}}
async function post(fetchImpl,url,adminToken,body){const response=await fetchImpl(url,{method:'POST',headers:{'content-type':'application/json','x-admin-token':adminToken},body:JSON.stringify(body)});return {response,body:await json(response)};}

export async function persistPrematchCombination({base,adminToken,accumulator,fetchImpl=fetch}={}){
  base=text(base).replace(/\/$/,'');adminToken=text(adminToken);
  if(!base||!adminToken)return {ok:false,error:'PROTECTED_CONFIGURATION_REQUIRED'};
  if(!accumulator||accumulator.skipped===true)return {ok:true,skipped:true,reason:accumulator?.reason||'NO_PREMATCH_COMBINATION_CANDIDATE'};
  const legs=Array.isArray(accumulator.legs)?accumulator.legs:[];
  if(legs.length<2)return {ok:false,error:'COMBINATION_REQUIRES_MULTIPLE_LEGS'};

  const records=[];
  for(const leg of legs){
    const proposal=leg?.proposal;
    const persisted=await post(fetchImpl,`${base}/api/admin/picks/shadow-ledger`,adminToken,{proposal,humanReviewApproved:false});
    const duplicate=persisted.response.status===422&&Array.isArray(persisted.body?.blockers)&&persisted.body.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
    if(persisted.response.status!==201&&!duplicate)return {ok:false,error:persisted.body?.error||'COMBINATION_LEG_PERSIST_FAILED',httpStatus:persisted.response.status,detail:persisted.body};
    const recordId=text(persisted.body?.record?.recordId);
    if(!recordId)return {ok:false,error:'COMBINATION_LEG_RECORD_ID_REQUIRED',detail:persisted.body};
    records.push({recordId,idempotent:duplicate||persisted.body?.idempotent===true});
  }

  const created=await post(fetchImpl,`${base}/api/admin/picks/combinations`,adminToken,{recordIds:records.map(item=>item.recordId)});
  if(created.response.status!==201)return {ok:false,error:created.body?.error||'COMBINATION_CREATE_FAILED',httpStatus:created.response.status,detail:created.body,records};
  const combinationId=text(created.body?.combination?.combinationId);
  const requested=await post(fetchImpl,`${base}/api/admin/picks/combinations/review`,adminToken,{action:'request',combinationId});
  if(!requested.response.ok||requested.body?.ok!==true)return {ok:false,error:requested.body?.error||'COMBINATION_PRIVATE_REVIEW_FAILED',httpStatus:requested.response.status,detail:requested.body,records,combination:created.body?.combination};
  return {ok:true,records,combination:created.body?.combination,privateReview:requested.body,idempotent:records.every(item=>item.idempotent)};
}

if(process.argv[1]&&process.argv[1].endsWith('persist-prematch-combination-candidate.mjs')){
  const input=process.argv[2]||'prematch-accumulator.json';
  const output=process.argv[3]||'prematch-combination-lifecycle.json';
  let accumulator={};
  try{accumulator=JSON.parse(readFileSync(input,'utf8'));}catch(error){writeFileSync(output,JSON.stringify({ok:false,error:'PREMATCH_ACCUMULATOR_INVALID',detail:String(error?.message||error)},null,2));process.exit(1);}
  const result=await persistPrematchCombination({base:process.env.BETPRO_WORKER_BASE_URL,adminToken:process.env.BETPRO_ADMIN_TOKEN,accumulator});
  writeFileSync(output,JSON.stringify(result,null,2));
  console.log(JSON.stringify({combinationOk:result.ok===true,skipped:result.skipped===true,combinationId:result.combination?.combinationId??null,privateReviewOk:result.privateReview?.ok??null,error:result.error??null}));
  process.exit(result.ok===true?0:1);
}
