export async function publishApprovedLiveToPublicTelegram(){
  return {
    ok:false,
    blocked:true,
    blockers:['AUTOMATIC_TELEGRAM_PUBLICATION_DISABLED'],
    externalEffectsExecuted:false,
    results:[]
  };
}

export default {publishApprovedLiveToPublicTelegram};
