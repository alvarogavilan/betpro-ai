const text=value=>String(value??'').trim();
const number=value=>{const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;};
const timeMs=value=>{const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:null;};

function availableAt(row={}){
  return row.availableAt||row.observedAt||row.capturedAt||row.updatedAt||row.timestamp||null;
}

function canonical(value){
  if(Array.isArray(value))return `[${value.map(canonical).join(',')}]`;
  if(value&&typeof value==='object')return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function fingerprint(value){
  const input=canonical(value);
  let hash=2166136261;
  for(let i=0;i<input.length;i+=1){hash^=input.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return `fnv1a32:${(hash>>>0).toString(16).padStart(8,'0')}`;
}

function filterEvidenceAsOf(rows=[],replayClock){
  const cutoff=timeMs(replayClock);
  if(cutoff===null)throw new Error('replay_clock_invalid');
  const accepted=[],rejected=[];
  for(const row of Array.isArray(rows)?rows:[]){
    const at=availableAt(row),atMs=timeMs(at);
    if(atMs===null){rejected.push({row,reason:'EVIDENCE_TIMESTAMP_REQUIRED'});continue;}
    if(atMs>cutoff){rejected.push({row,reason:'FUTURE_EVIDENCE_REJECTED',availableAt:at});continue;}
    accepted.push(row);
  }
  accepted.sort((a,b)=>timeMs(availableAt(a))-timeMs(availableAt(b)));
  return {accepted,rejected,cutoff:new Date(cutoff).toISOString()};
}

function normalizedLine(value){
  if(value===null||value===undefined||value==='')return null;
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:text(value).toLowerCase();
}

function quoteIdentity(row={}){
  return {
    eventId:text(row.eventId||row.fixtureId),
    bookmaker:text(row.bookmaker||row.referenceBookmaker).toLowerCase(),
    market:text(row.market||row.marketName).toLowerCase(),
    selection:text(row.selection||row.outcome).toLowerCase(),
    line:normalizedLine(row.line)
  };
}

function sameQuoteIdentity(row={},target={}){
  const left=quoteIdentity(row),right=quoteIdentity(target);
  return left.eventId===right.eventId&&left.bookmaker===right.bookmaker&&left.market===right.market&&left.selection===right.selection&&left.line===right.line;
}

function selectHistoricalBet365Quote(quotes=[],target={},replayClock){
  const cutoff=timeMs(replayClock);
  if(cutoff===null)throw new Error('replay_clock_invalid');
  const wanted={...target,bookmaker:'bet365'};
  const exact=(Array.isArray(quotes)?quotes:[]).filter(row=>sameQuoteIdentity(row,wanted));
  const future=[],eligible=[];
  for(const row of exact){
    const at=availableAt(row),atMs=timeMs(at);
    if(atMs===null)continue;
    if(atMs>cutoff){future.push(row);continue;}
    const price=number(row.odd??row.odds??row.price??row.decimalOdd);
    if(price!==null&&price>1)eligible.push({...row,_atMs:atMs,_price:price});
  }
  eligible.sort((a,b)=>b._atMs-a._atMs);
  if(!eligible.length){
    return {
      ok:false,
      state:'UNPRICEABLE',
      reason:future.length?'NO_PRE_CUTOFF_EXACT_BET365_QUOTE':'EXACT_BET365_QUOTE_NOT_ARCHIVED',
      laterExactQuotes:future.length
    };
  }
  const selected=eligible[0];
  const { _atMs,_price,...raw }=selected;
  return {ok:true,state:'PRICED',quote:{...raw,bookmaker:'Bet365',price:_price,availableAt:availableAt(raw)}};
}

function buildReplayContext({replayClock,event={},evidence=[],quotes=[],target={},modelVersion=null,configVersion=null}={}){
  const cutoff=timeMs(replayClock);
  if(cutoff===null)throw new Error('replay_clock_invalid');
  const evidenceGate=filterEvidenceAsOf(evidence,replayClock);
  const quote=selectHistoricalBet365Quote(quotes,{eventId:target.eventId||event.eventId||event.fixtureId,market:target.market,selection:target.selection,line:target.line},replayClock);
  const context={
    schemaVersion:1,
    replayClock:new Date(cutoff).toISOString(),
    event:{eventId:text(event.eventId||event.fixtureId),homeTeam:text(event.homeTeam||event.home),awayTeam:text(event.awayTeam||event.away),kickoff:event.kickoff||event.startTime||event.startsAt||null},
    target:{market:text(target.market),selection:text(target.selection),line:target.line??null},
    modelVersion:modelVersion||null,
    configVersion:configVersion||null,
    evidence:evidenceGate.accepted,
    evidenceAudit:{accepted:evidenceGate.accepted.length,rejected:evidenceGate.rejected.map(item=>({reason:item.reason,availableAt:availableAt(item.row)}))},
    pricing:quote
  };
  return {...context,contextFingerprint:fingerprint(context)};
}

function freezeReplayDecision(context={},decision={}){
  if(!context?.replayClock)throw new Error('replay_context_required');
  const payload={
    schemaVersion:1,
    frozenAtReplayClock:context.replayClock,
    contextFingerprint:context.contextFingerprint||fingerprint(context),
    action:text(decision.action).toUpperCase()||'NO_PICK',
    probability:number(decision.probability),
    fairOdd:number(decision.fairOdd),
    expectedValue:number(decision.expectedValue),
    edge:number(decision.edge),
    confidence:number(decision.confidence),
    blockers:Array.isArray(decision.blockers)?decision.blockers.map(text).filter(Boolean):[],
    quote:context?.pricing?.ok===true?context.pricing.quote:null,
    priceState:context?.pricing?.state||'UNPRICEABLE'
  };
  if(payload.action==='PICK'&&payload.priceState!=='PRICED'){
    payload.action='NO_PICK';
    payload.blockers=[...new Set([...payload.blockers,'HISTORICAL_EXACT_BET365_QUOTE_REQUIRED'])];
  }
  return {...payload,decisionFingerprint:fingerprint(payload),settlement:null};
}

function settleFrozenReplay(frozen={},result={}){
  if(!frozen?.decisionFingerprint)throw new Error('frozen_replay_decision_required');
  const outcome=text(result.outcome).toUpperCase();
  const allowed=new Set(['WON','LOST','PUSH','VOID','NOT_SETTLEABLE']);
  if(!allowed.has(outcome))throw new Error('replay_settlement_outcome_invalid');
  return {...frozen,settlement:{outcome,settledAt:result.settledAt||null,resultRef:result.resultRef||null}};
}

module.exports={availableAt,canonical,fingerprint,filterEvidenceAsOf,quoteIdentity,sameQuoteIdentity,selectHistoricalBet365Quote,buildReplayContext,freezeReplayDecision,settleFrozenReplay};
