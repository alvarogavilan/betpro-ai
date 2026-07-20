export async function publishApprovedLiveToPublicTelegram(){
  return {
    ok:false,
    blocked:true,
    privateOnly:true,
    attempted:false,
    blockers:['AUTOMATIC_TELEGRAM_PUBLICATION_DISABLED'],
    externalEffectsExecuted:false,
    results:[]
  };
}

export default {publishApprovedLiveToPublicTelegram};
