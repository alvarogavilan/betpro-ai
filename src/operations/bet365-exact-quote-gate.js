import { readBet365FootballMirrorIndex, readBet365FootballMirrorEvent } from '../ingestion/bet365-football-raw-mirror.js';
import normalizer from '../ingestion/bet365-market-normalizer.js';
import referenceJoiner from '../ingestion/bet365-reference-joiner.js';

const text=v=>String(v??'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const cleanTeam=v=>text(v).toLowerCase().replace(/[^a-z0-9]+/g,'');
const lineEq=(a,b)=>{const x=num(a),y=num(b);if(x===null&&y===null)return true;if(x===null||y===null)return false;return Math.abs(x-y)<1e-9;};
const sameText=(a,b)=>text(a).toLowerCase()===text(b).toLowerCase();

function candidateFixture(candidate={}){
  return {id:text(candidate.fixtureId),eventId:text(candidate.fixtureId),homeTeam:text(candidate.homeTeam),awayTeam:text(candidate.awayTeam),startsAt:candidate.kickoff||null,date:candidate.kickoff||null};
}
function fallbackSameFixture(a={},b={}){
  const sameTeams=cleanTeam(a.homeTeam)===cleanTeam(b.homeTeam)&&cleanTeam(a.awayTeam)===cleanTeam(b.awayTeam);
  if(!sameTeams)return false;
  const ax=Date.parse(a.startsAt||a.date||''),bx=Date.parse(b.startsAt||b.date||'');
  return Number.isFinite(ax)&&Number.isFinite(bx)?Math.abs(ax-bx)<=15*60*1000:true;
}
function matchesFixture(a,b){try{return referenceJoiner?.sameFixture?.(a,b)===true||fallbackSameFixture(a,b);}catch{return fallbackSameFixture(a,b);}}

function normalizedQuotes(snapshot={}){
  const markets=Array.isArray(snapshot.markets)?snapshot.markets:[];
  return normalizer.normalizeBet365MarketRows(markets,{bookmaker:'Bet365',timestamp:snapshot.payloadUpdatedAt||snapshot.capturedAt||null,context:{homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam}});
}
function quoteMatches(candidate={},quote={}){
  const market=text(candidate.market||candidate.family);
  const family=normalizer.canonicalFamily(market)||market;
  const period=text(candidate.period||'full_match')||'full_match';
  return sameText(quote.family||quote.market,family)&&sameText(quote.period||'full_match',period)&&sameText(quote.selection,candidate.selection)&&lineEq(quote.line,candidate.line);
}

async function resolveMirrorSnapshot(env={},candidate={}){
  const index=await readBet365FootballMirrorIndex(env);
  const rows=Array.isArray(index?.events)?index.events:[];
  const target=candidateFixture(candidate);
  let row=rows.find(r=>text(r.eventId)===text(candidate.fixtureId));
  if(!row){const matches=rows.filter(r=>matchesFixture(target,{eventId:r.eventId,homeTeam:r.homeTeam,awayTeam:r.awayTeam,startsAt:r.startsAt}));if(matches.length===1)row=matches[0];}
  if(!row)return null;
  return readBet365FootballMirrorEvent(env,row.eventId);
}

export async function verifyExactBet365Quote(env={},candidate={},options={}){
  const nowMs=Number(options.nowMs??Date.now()),maxAgeMs=Number(options.maxAgeMs??(candidate.live===true?60_000:900_000));
  const snapshot=await resolveMirrorSnapshot(env,candidate);
  if(!snapshot)return{ok:false,blockers:['BET365_MIRROR_FIXTURE_NOT_FOUND'],verified:null};
  const capturedMs=Date.parse(snapshot.capturedAt||''),ageMs=nowMs-capturedMs;
  if(!Number.isFinite(capturedMs)||ageMs<0||ageMs>maxAgeMs)return{ok:false,blockers:['BET365_MIRROR_QUOTE_STALE'],verified:null,ageMs:Number.isFinite(ageMs)?ageMs:null,maxAgeMs};
  const quotes=normalizedQuotes(snapshot),quote=quotes.find(q=>quoteMatches(candidate,q));
  if(!quote)return{ok:false,blockers:['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND'],verified:null,mirrorEventId:snapshot.eventId,marketCount:snapshot.marketCount};
  const price=num(quote.decimalOdd),candidatePrice=num(candidate.odds);
  if(price===null||price<=1)return{ok:false,blockers:['BET365_EXACT_ODD_INVALID'],verified:null};
  if(candidatePrice!==null&&Math.abs(price-candidatePrice)>1e-9)return{ok:false,blockers:['BET365_EXACT_ODD_MISMATCH'],verified:{...quote,capturedAt:snapshot.capturedAt,mirrorEventId:snapshot.eventId},candidateOdd:candidatePrice};
  return{ok:true,blockers:[],verified:{...quote,capturedAt:snapshot.capturedAt,mirrorEventId:snapshot.eventId,homeTeam:snapshot.homeTeam,awayTeam:snapshot.awayTeam}};
}

export default {verifyExactBet365Quote};
