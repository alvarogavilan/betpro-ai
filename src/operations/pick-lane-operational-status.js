export * from './pick-lane-operational-status-telemetry.js';
import * as telemetry from './pick-lane-operational-status-telemetry.js';

const STATUS_NOTIFICATION_DISABLED_REASON='CEO_STATUS_TELEGRAM_DISABLED';

export async function notifyPickLaneOperationalStatus(){
  return{ok:true,notified:false,idempotent:true,skipped:STATUS_NOTIFICATION_DISABLED_REASON,privateDestination:true};
}

export async function reportPickLaneOperationalCycle(env={},input={},options={}){
  const status=await telemetry.attachManualPrematchAudit(env,telemetry.buildPickLaneOperationalStatus(input));
  let persistence={ok:false,persisted:false,skipped:'NOT_ATTEMPTED'},notificationStatus=status;
  try{
    persistence=await telemetry.persistPickLaneOperationalStatus(env,status);
    if(persistence?.persisted===true){
      const merged=await telemetry.readPickLaneOperationalStatus(env);
      if(merged)notificationStatus=merged;
    }
  }catch(error){
    persistence={ok:false,persisted:false,error:'PICK_LANE_STATUS_PERSIST_FAILED',detail:String(error?.message||error).slice(0,160)};
  }
  const notification=await notifyPickLaneOperationalStatus(env,notificationStatus,options);
  return{status:notificationStatus,persistence,notification:{ok:true,notified:false,idempotent:true,skipped:notification.skipped,privateDestination:true,messageReceiptPresent:false,chatReceiptPresent:false,error:null}};
}

export{STATUS_NOTIFICATION_DISABLED_REASON};
export default{...telemetry.default,notifyPickLaneOperationalStatus,reportPickLaneOperationalCycle};
