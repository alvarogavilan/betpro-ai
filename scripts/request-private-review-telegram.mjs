export async function requestPrivateReviewTelegram({base,adminToken,fetchImpl=fetch}={}){
  base=String(base||'').trim().replace(/\/$/,'');
  adminToken=String(adminToken||'').trim();
  if(!base||!adminToken)return {ok:false,error:'PROTECTED_CONFIGURATION_REQUIRED'};
  const response=await fetchImpl(`${base}/api/admin/picks/review/request`,{
    method:'POST',
    headers:{'content-type':'application/json','x-admin-token':adminToken},
    body:'{}'
  });
  let body={};
  try{body=await response.json();}catch{}
  if(response.ok&&body?.ok===true)return {...body,httpStatus:response.status};
  return {...body,ok:false,error:body?.error||'PRIVATE_REVIEW_TELEGRAM_REQUEST_FAILED',httpStatus:response.status};
}
