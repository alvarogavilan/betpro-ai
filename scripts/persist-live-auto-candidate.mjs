#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function proposals(payload){
  if(!payload||typeof payload!=='object')return [];
  const verified=Array.isArray(payload?.verifiedCandidates)?payload.verifiedCandidates:[];
  return [payload?.bestPick?.proposal,payload?.bestPick,payload?.proposal,payload?.top?.[0]?.proposal,payload?.top?.[0],payload?.highValue?.[0]?.proposal,payload?.highValue?.[0],verified?.[0]?.proposal,verified?.[0]].filter((value)=>value&&typeof value==='object');
}
function isLiveProposal(proposal){const candidate=proposal?.candidate&&typeof proposal.candidate==='object'?proposal.candidate:{};return proposal.status==='PENDING_HUMAN_REVIEW'&&(candidate.live===true||String(candidate.status||'').toUpperCase().includes('LIVE'));}
async function json(response){try{return await response.json();}catch{return {};}}

export async function persistLiveCandidate({base,adminToken,fetchImpl=fetch,payloads=[]}={}){
  base=String(base||'').trim().replace(/\/$/,'');adminToken=String(adminToken||'').trim();
  if(!base||!adminToken)return {ok:false,error:'PROTECTED_CONFIGURATION_REQUIRED'};
  let proposal=null,source=null;
  for(const item of payloads){const match=proposals(item?.payload).find(isLiveProposal);if(match){proposal=match;source=item?.source||null;break;}}
  if(!proposal)return {ok:true,skipped:true,reason:'NO_VERIFIED_LIVE_PROPOSAL'};
  const response=await fetchImpl(`${base}/api/admin/picks/shadow-ledger`,{method:'POST',headers:{'content-type':'application/json','x-admin-token':adminToken},body:JSON.stringify({proposal,humanReviewApproved:false})});
  const body=await json(response);
  const duplicate=response.status===422&&Array.isArray(body?.blockers)&&body.blockers.includes('SHADOW_RECORD_ALREADY_EXISTS');
  if(response.status!==201&&!duplicate)return {...body,ok:false,source,error:body?.error||'LIVE_SHADOW_LEDGER_PERSIST_FAILED',httpStatus:response.status};
  const deliveryResponse=await fetchImpl(`${base}/api/admin/picks/live-auto-deliver`,{method:'POST',headers:{'content-type':'application/json','x-admin-token':adminToken},body:'{}'});
  const automaticDelivery=await json(deliveryResponse);
  if(!deliveryResponse.ok||automaticDelivery.ok!==true)return {...body,ok:false,source,idempotent:duplicate||body?.idempotent===true,httpStatus:response.status,automaticDelivery,error:automaticDelivery.error||'LIVE_AUTOMATIC_DELIVERY_FAILED'};
  return {...body,ok:true,source,idempotent:duplicate||body?.idempotent===true,httpStatus:response.status,automaticDelivery};
}

async function main(){
  const outputPath=process.argv[2]||'live-shadow-ledger.json';
  const inputPaths=process.argv.slice(3).length?process.argv.slice(3):['live-best.json','live-top.json','live-debug-top.json'];
  const payloads=inputPaths.map((source)=>{try{return {source,payload:JSON.parse(readFileSync(source,'utf8'))};}catch{return {source,payload:null};}});
  const result=await persistLiveCandidate({base:process.env.BETPRO_WORKER_BASE_URL,adminToken:process.env.BETPRO_ADMIN_TOKEN,payloads});
  writeFileSync(outputPath,JSON.stringify(result,null,2));
  process.exit(result.ok?0:1);
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])await main();
