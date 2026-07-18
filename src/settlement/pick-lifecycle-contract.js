function text(value){return String(value??'').trim();}
function number(value){if(value===null||value===undefined||text(value)==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function iso(value){const parsed=new Date(value);return Number.isNaN(parsed.getTime())?'':parsed.toISOString();}
function required(value,code,errors){if(!text(value))errors.push(code);}

export const PICK_RESULT={WON:'WON',LOST:'LOST',VOID:'VOID',PUSH:'PUSH',PENDING:'PENDING',MANUAL_REVIEW:'MANUAL_REVIEW'};

export function createPersistedPick(input={}){
  const errors=[];
  required(input.pickId,'PICK_ID_REQUIRED',errors);
  required(input.eventId,'EVENT_ID_REQUIRED',errors);
  required(input.homeTeam,'HOME_TEAM_REQUIRED',errors);
  required(input.awayTeam,'AWAY_TEAM_REQUIRED',errors);
  required(input.competition,'COMPETITION_REQUIRED',errors);
  required(input.kickoff,'KICKOFF_REQUIRED',errors);
  required(input.market,'MARKET_REQUIRED',errors);
  required(input.selection,'SELECTION_REQUIRED',errors);
  if(number(input.odds)===null)errors.push('ODDS_REQUIRED');
  if(input.bet365Verified!==true)errors.push('BET365_VERIFICATION_REQUIRED');
  if(number(input.telegramMessageId)===null)errors.push('TELEGRAM_MESSAGE_ID_REQUIRED');
  if(!text(input.telegramChatId))errors.push('TELEGRAM_CHAT_ID_REQUIRED');
  if(errors.length)return {ok:false,errors};
  const now=iso(input.createdAt||new Date());
  return {ok:true,record:{
    schemaVersion:1,
    pickId:text(input.pickId),
    eventId:text(input.eventId),
    competition:text(input.competition),
    country:text(input.country),
    homeTeam:text(input.homeTeam),
    awayTeam:text(input.awayTeam),
    kickoff:iso(input.kickoff),
    market:text(input.market),
    selection:text(input.selection),
    line:text(input.line),
    odds:number(input.odds),
    bookmaker:'Bet365',
    bet365Verified:true,
    modelProbability:number(input.modelProbability),
    confidence:number(input.confidence),
    status:'OPEN',
    result:PICK_RESULT.PENDING,
    finalScore:null,
    settledAt:null,
    settlementSource:null,
    settlementEvidence:null,
    telegram:{chatId:text(input.telegramChatId),messageId:number(input.telegramMessageId)},
    createdAt:now,
    updatedAt:now,
    learning:{eligible:false,features:input.features&&typeof input.features==='object'?input.features:{},label:null}
  }};
}

function parseScore(score){
  if(score&&typeof score==='object'){
    const home=number(score.home),away=number(score.away);
    return home===null||away===null?null:{home,away};
  }
  const match=text(score).match(/^(\d+)\s*[-:]\s*(\d+)$/);
  return match?{home:Number(match[1]),away:Number(match[2])}:null;
}

export function gradePick(record={},event={}){
  if(text(event.status).toUpperCase()!=='FINISHED')return {result:PICK_RESULT.PENDING,reason:'EVENT_NOT_FINISHED'};
  const score=parseScore(event.finalScore??event.score);
  if(!score)return {result:PICK_RESULT.MANUAL_REVIEW,reason:'FINAL_SCORE_REQUIRED'};
  const market=text(record.market).toLowerCase(),selection=text(record.selection).toLowerCase(),line=number(record.line);
  const total=score.home+score.away;
  let won=null;
  if(['match_winner','h2h','result'].includes(market)){
    const outcome=score.home>score.away?'home':score.away>score.home?'away':'draw';
    won=selection===outcome;
  }else if(['btts','both_teams_to_score'].includes(market)){
    const yes=score.home>0&&score.away>0;
    won=(selection==='yes'&&yes)||(selection==='no'&&!yes);
  }else if(['totals','over_under','total_goals'].includes(market)&&line!==null){
    if(total===line)return {result:PICK_RESULT.PUSH,reason:'TOTAL_EQUALS_LINE',score};
    won=selection==='over'?total>line:selection==='under'?total<line:null;
  }else{
    return {result:PICK_RESULT.MANUAL_REVIEW,reason:'MARKET_GRADER_NOT_IMPLEMENTED',score};
  }
  if(won===null)return {result:PICK_RESULT.MANUAL_REVIEW,reason:'SELECTION_NOT_SUPPORTED',score};
  return {result:won?PICK_RESULT.WON:PICK_RESULT.LOST,reason:'GRADED',score};
}

export function settlePersistedPick(record={},event={},options={}){
  const graded=gradePick(record,event);
  if(graded.result===PICK_RESULT.PENDING)return {ok:false,pending:true,graded};
  const settledAt=iso(options.settledAt||new Date());
  const finalScore=graded.score?`${graded.score.home}-${graded.score.away}`:text(event.finalScore??event.score);
  const updated={...record,status:graded.result===PICK_RESULT.MANUAL_REVIEW?'NEEDS_MANUAL_REVIEW':'SETTLED',result:graded.result,finalScore,settledAt,updatedAt:settledAt,settlementSource:text(options.source||event.source||'official_event_provider'),settlementEvidence:{eventStatus:text(event.status),providerEventId:text(event.id??record.eventId),reason:graded.reason},learning:{...(record.learning||{}),eligible:graded.result!==PICK_RESULT.MANUAL_REVIEW,label:graded.result}};
  return {ok:true,record:updated,telegramReply:buildSettlementReply(updated),learningSample:buildLearningSample(updated)};
}

export function buildSettlementReply(record={}){
  const icon={WON:'✅',LOST:'❌',VOID:'↩️',PUSH:'↔️',MANUAL_REVIEW:'⚠️'}[record.result]||'ℹ️';
  const label={WON:'ACERTADO',LOST:'FALLADO',VOID:'ANULADO',PUSH:'NULO',MANUAL_REVIEW:'REVISIÓN MANUAL'}[record.result]||record.result;
  return {
    chat_id:record.telegram?.chatId,
    reply_to_message_id:record.telegram?.messageId,
    text:[`${icon} *RESULTADO DEL PRONÓSTICO: ${label}*`,`🏟️ *PARTIDO:* ${record.homeTeam} ${record.finalScore||''} ${record.awayTeam}`.trim(),`🎯 *PRONÓSTICO:* ${record.selection}${record.line?` ${record.line}`:''}`,`💶 *CUOTA BET365:* ${record.odds}`,`🧠 Registro guardado para aprendizaje y control histórico.`].join('\n')
  };
}

export function buildLearningSample(record={}){
  return {pickId:record.pickId,eventId:record.eventId,competition:record.competition,market:record.market,selection:record.selection,line:record.line||null,odds:record.odds,modelProbability:record.modelProbability,confidence:record.confidence,result:record.result,finalScore:record.finalScore,settledAt:record.settledAt,features:record.learning?.features||{}};
}

export default {createPersistedPick,gradePick,settlePersistedPick,buildSettlementReply,buildLearningSample,PICK_RESULT};