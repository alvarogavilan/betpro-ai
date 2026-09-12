import {readBet365MultisportMirrorEvent} from '../ingestion/bet365-multisport-raw-mirror.js';
import {normalizeRecord} from '../intelligence/rapid-sports-history-warehouse.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const lineEq=(a,b)=>{const x=num(a),y=num(b);if(x===null&&y===null)return true;if(x===null||y===null)return false;return Math.abs(x-y)<1e-9;};
const sportKey=s=>lower(s)==='table_tennis'?'table-tennis':lower(s);
function quoteEq(candidate={},quote={}){return lower(candidate.marketName)===lower(quote.marketName)&&lower(candidate.selection)===lower(quote.selection)&&lineEq(candidate.line,quote.line);}
async function verifyRapidSportsExactBet365Quote(env={},candidate={},options={}){
  const key=sportKey(candidate.sport),eventId=text(candidate.eventId),nowMs=Number(options.nowMs??Date.now()),maxAgeMs=Number(options.maxAgeMs??900000),allowSafeReprice=options.allowSafeReprice===true;
  if(!key||!eventId)return{ok:false,blockers:['RAPID_SPORT_OR_EVENT_ID_MISSING'],verified:null};
  const snap=await readBet365MultisportMirrorEvent(env,key,eventId);
  if(!snap)return{ok:false,blockers:['BET365_MIRROR_EVENT_NOT_FOUND'],verified:null};
  const rec=normalizeRecord(key==='table-tennis'?'table_tennis':'esports',snap),quote=(rec.markets||[]).find(q=>quoteEq(candidate,q));
  if(!quote)return{ok:false,blockers:['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND'],verified:null};
  const price=num(quote.odds),candidatePrice=num(candidate.odds),ts=Date.parse(quote.capturedAt||rec.capturedAt||snap.capturedAt||''),ageMs=Number.isFinite(ts)?nowMs-ts:Infinity;
  if(!Number.isFinite(ts)||ageMs<0||ageMs>maxAgeMs)return{ok:false,blockers:['BET365_EXACT_QUOTE_STALE'],verified:null,ageMs:Number.isFinite(ageMs)?ageMs:null,maxAgeMs};
  if(price===null||price<=1)return{ok:false,blockers:['BET365_EXACT_ODD_INVALID'],verified:null};
  const moved=candidatePrice!==null&&Math.abs(candidatePrice-price)>1e-9;
  if(moved&&!allowSafeReprice)return{ok:false,blockers:['BET365_EXACT_ODD_MISMATCH'],verified:{...quote,eventId,bookmaker:'Bet365',capturedAt:quote.capturedAt||rec.capturedAt||snap.capturedAt,ageMs},candidateOdd:candidatePrice,currentOdd:price};
  return{ok:true,blockers:[],repriced:moved,previousOdd:moved?candidatePrice:null,currentOdd:price,verified:{...quote,eventId,bookmaker:'Bet365',capturedAt:quote.capturedAt||rec.capturedAt||snap.capturedAt,ageMs}};
}
async function verifyRapidSportsCandidates(env={},candidates=[],options={}){const passed=[],failed=[];for(const candidate of candidates){const exact=await verifyRapidSportsExactBet365Quote(env,candidate,options);const row={...candidate,exactBet365:exact};if(exact.ok)passed.push({...row,status:'EXACT_BET365_VERIFIED_CANDIDATE'});else failed.push({...row,status:'BLOCKED_BY_EXACT_BET365_GATE'});}return{passed,failed};}
export{verifyRapidSportsExactBet365Quote,verifyRapidSportsCandidates};
export default{verifyRapidSportsExactBet365Quote,verifyRapidSportsCandidates};
