import bet365Normalizer from './bet365-live-quote-normalizer.js';

const { MAX_LIVE_QUOTE_AGE_MS, canonicalMarket, canonicalSelection }=bet365Normalizer;
const API_BASE='https://v3.football.api-sports.io';
const MIN_BOOKMAKERS=3;
const MAX_CONSENSUS_STDDEV_PCT=8;
const MAX_CONSENSUS_RANGE_PCT=15;

function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function timestamp(value){
  const numeric=Number(value);
  if(Number.isFinite(numeric)&&numeric>0)return numeric<10_000_000_000?numeric*1000:numeric;
  const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:null;
}
function normalizeBookmaker(value){return text(value).toLowerCase().replace(/[^a-z0-9]+/g,'');}
function candidateMarket(value){const aliases={total_goals_live:'total_goals',btts_live:'btts',corners_live:'total_corners',cards_live:'total_cards',shots_live:'total_shots',asian_handicap_live:'asian_handicap'};return aliases[value]||value||null;}
function teamSelection(value,homeTeam,awayTeam){
  const raw=text(value).toLowerCase();
  const canonical=canonicalSelection(raw);
  if(['home','away','draw','yes','no','over','under','none'].includes(canonical))return canonical;
  const normalized=name=>text(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const target=normalized(raw),home=normalized(homeTeam),away=normalized(awayTeam);
  if(target&&home&&(target===home||target.includes(home)||home.includes(target)))return'home';
  if(target&&away&&(target===away||target.includes(away)||away.includes(target)))return'away';
  if(/\bhome\b|^1\b/.test(raw))return'home';
  if(/\baway\b|^2\b/.test(raw))return'away';
  if(/\bdraw\b|^x\b/.test(raw))return'draw';
  return canonical||null;
}
function valueSelection(value={},homeTeam,awayTeam){
  const raw=text(value?.value??value?.name??value?.selection??value?.label);
  const lower=raw.toLowerCase();
  const overUnder=lower.match(/\b(over|under)\b\s*([+-]?\d+(?:\.\d+)?)?/i);
  if(overUnder)return{selection:overUnder[1].toLowerCase(),line:finite(overUnder[2]??value?.handicap??value?.line??value?.total)};
  const lineMatch=lower.match(/([+-]?\d+(?:\.\d+)?)(?!.*\d)/);
  return{selection:teamSelection(raw,homeTeam,awayTeam),line:finite(value?.handicap??value?.line??value?.total??lineMatch?.[1])};
}
function freshIso(value,nowMs){const parsed=timestamp(value),age=parsed===null?null:nowMs-parsed;return parsed!==null&&age>=0&&age<=MAX_LIVE_QUOTE_AGE_MS?new Date(parsed).toISOString():null;}
function normalizeApiFootballLiveQuotes(payload={},fixture={},nowMs=Date.now()){
  const rows=Array.isArray(payload?.response)?payload.response:Array.isArray(payload)?payload:[];
  const quotes=[];
  for(const row of rows){
    if(row?.finished===true)continue;
    const homeTeam=row?.teams?.home?.name||fixture?.homeTeam||fixture?.home;
    const awayTeam=row?.teams?.away?.name||fixture?.awayTeam||fixture?.away;
    const rowTime=row?.update||row?.updatedAt||row?.timestamp||payload?.update||payload?.updatedAt;
    for(const bookmaker of Array.isArray(row?.bookmakers)?row.bookmakers:[]){
      const bookmakerName=text(bookmaker?.name||bookmaker?.bookmaker);
      if(!bookmakerName||bookmaker?.blocked===true||bookmaker?.stopped===true)continue;
      for(const bet of Array.isArray(bookmaker?.bets)?bookmaker.bets:[]){
        const market=canonicalMarket(bet?.name||bet?.market);
        if(!market||bet?.blocked===true||bet?.stopped===true)continue;
        for(const value of Array.isArray(bet?.values)?bet.values:[]){
          if(value?.blocked===true||value?.stopped===true)continue;
          const decimalOdd=finite(value?.odd??value?.odds??value?.price??value?.decimalOdd);
          const parsed=valueSelection(value,homeTeam,awayTeam);
          const quoteTime=freshIso(value?.update||value?.updatedAt||bet?.update||bookmaker?.update||rowTime,nowMs);
          if(!parsed.selection||decimalOdd===null||decimalOdd<=1||!quoteTime)continue;
          quotes.push({bookmaker:bookmakerName,market,selection:parsed.selection,line:parsed.line,decimalOdd,timestamp:quoteTime,source:'api-football-live'});
        }
      }
    }
  }
  return quotes;
}
function lineMatches(expected,actual){const left=finite(expected),right=finite(actual);return left===null?right===null:left!==null&&right!==null&&Math.abs(left-right)<0.000001;}
function exactPeerQuotes(candidate={},quotes=[]){
  const market=candidateMarket(candidate.market),selection=canonicalSelection(candidate.selection),line=finite(candidate.line),byBook=new Map();
  for(const quote of Array.isArray(quotes)?quotes:[]){
    if(quote.market!==market||quote.selection!==selection||!lineMatches(line,quote.line))continue;
    if(normalizeBookmaker(quote.bookmaker)==='bet365')continue;
    const key=normalizeBookmaker(quote.bookmaker),previous=byBook.get(key);
    if(!key||previous&&Date.parse(previous.timestamp)>=Date.parse(quote.timestamp))continue;
    byBook.set(key,quote);
  }
  return[...byBook.values()].sort((a,b)=>Number(b.decimalOdd)-Number(a.decimalOdd)||a.bookmaker.localeCompare(b.bookmaker));
}
function mean(values){return values.reduce((sum,value)=>sum+value,0)/(values.length||1);}
function standardDeviation(values){const average=mean(values);return Math.sqrt(mean(values.map(value=>(value-average)**2)));}
function buildLiveConsensus(candidate={},apiQuotes=[],nowMs=Date.now()){
  const reference=candidate?.bet365Quote;
  const referenceOdd=finite(reference?.decimalOdd??reference?.price);
  const referenceTimestamp=freshIso(reference?.timestamp||reference?.updatedAt,nowMs);
  const peers=exactPeerQuotes(candidate,apiQuotes).slice(0,2);
  const quotes=[];
  if(referenceOdd!==null&&referenceOdd>1&&referenceTimestamp)quotes.push({bookmaker:'Bet365',market:candidateMarket(candidate.market),selection:canonicalSelection(candidate.selection),line:finite(candidate.line),decimalOdd:referenceOdd,timestamp:referenceTimestamp,source:'odds-api-io'});
  quotes.push(...peers);
  const odds=quotes.map(item=>Number(item.decimalOdd));
  const average=odds.length?mean(odds):null,stddev=odds.length?standardDeviation(odds):null,min=odds.length?Math.min(...odds):null,max=odds.length?Math.max(...odds):null;
  const stddevPct=average&&stddev!==null?stddev/average*100:null,rangePct=average&&min!==null&&max!==null?(max-min)/average*100:null;
  const blockers=[];
  if(!quotes.some(item=>normalizeBookmaker(item.bookmaker)==='bet365'))blockers.push('BET365_LIVE_QUOTE_REQUIRED');
  if(quotes.length<MIN_BOOKMAKERS)blockers.push('LIVE_THREE_BOOKMAKER_CONSENSUS_REQUIRED');
  if(stddevPct!==null&&stddevPct>MAX_CONSENSUS_STDDEV_PCT)blockers.push('LIVE_CONSENSUS_STDDEV_TOO_HIGH');
  if(rangePct!==null&&rangePct>MAX_CONSENSUS_RANGE_PCT)blockers.push('LIVE_CONSENSUS_RANGE_TOO_HIGH');
  return{complete:blockers.length===0,blockers,quotes,bookmakers:quotes.map(item=>item.bookmaker),bookmakerCount:quotes.length,averageOdd:average,stddevPct,rangePct,bestQuote:quotes.reduce((best,item)=>!best||item.decimalOdd>best.decimalOdd?item:best,null),market:candidateMarket(candidate.market),selection:canonicalSelection(candidate.selection),line:finite(candidate.line),freshnessMs:MAX_LIVE_QUOTE_AGE_MS};
}
async function fetchApiFootballLiveConsensus(env={},event={},options={}){
  const fixtureId=event?.fixtureId||event?.fixture?.id,candidate=event?.radar?.bestVerifiedMarket,apiKey=text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY),fetchImpl=options.fetchImpl||globalThis.fetch,nowMs=Number.isFinite(options.nowMs)?options.nowMs:Date.now();
  const diagnostics={attempted:false,fixtureId:fixtureId??null,rowsReceived:0,quotesReceived:0,bookmakersReceived:[],rateLimited:false,error:null};
  if(!fixtureId||!candidate)return{ok:false,consensus:buildLiveConsensus(candidate||{},[],nowMs),diagnostics:{...diagnostics,error:'LIVE_FIXTURE_AND_CANDIDATE_REQUIRED'}};
  if(!apiKey)return{ok:false,consensus:buildLiveConsensus(candidate,[],nowMs),diagnostics:{...diagnostics,error:'API_FOOTBALL_KEY_REQUIRED'}};
  diagnostics.attempted=true;
  const response=await fetchImpl(`${API_BASE}/odds/live?fixture=${encodeURIComponent(fixtureId)}`,{headers:{'x-apisports-key':apiKey}});
  let payload={};try{payload=await response.json();}catch{}
  const errors=payload?.errors&&Object.keys(payload.errors).length?JSON.stringify(payload.errors):null;
  if(!response?.ok||errors){diagnostics.rateLimited=Number(response?.status)===429||/too many requests|rate.?limit|requests per minute/i.test(errors||'');diagnostics.error=diagnostics.rateLimited?'API_FOOTBALL_RATE_LIMITED':`API_FOOTBALL_LIVE_ODDS_HTTP_${Number(response?.status||0)||'UNKNOWN'}`;return{ok:false,consensus:buildLiveConsensus(candidate,[],nowMs),diagnostics};}
  diagnostics.rowsReceived=Array.isArray(payload?.response)?payload.response.length:0;
  const quotes=normalizeApiFootballLiveQuotes(payload,event,nowMs);
  diagnostics.quotesReceived=quotes.length;diagnostics.bookmakersReceived=[...new Set(quotes.map(item=>item.bookmaker))];
  const consensus=buildLiveConsensus(candidate,quotes,nowMs);
  return{ok:consensus.complete,consensus,diagnostics};
}

export{API_BASE,MIN_BOOKMAKERS,MAX_CONSENSUS_STDDEV_PCT,MAX_CONSENSUS_RANGE_PCT,candidateMarket,valueSelection,normalizeApiFootballLiveQuotes,exactPeerQuotes,buildLiveConsensus,fetchApiFootballLiveConsensus};
export default{fetchApiFootballLiveConsensus};
