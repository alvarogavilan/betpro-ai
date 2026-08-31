const MAX_LIVE_PLAYER_PROP_AGE_MS=60*1000;
const MAX_PREMATCH_PLAYER_PROP_AGE_MS=900*1000;

const LINE_METRICS=new Set([
  'PLAYER_SHOTS','PLAYER_SHOTS_ON_TARGET','PLAYER_FOULS_COMMITTED','PLAYER_FOULS_DRAWN','PLAYER_TACKLES','GOALKEEPER_SAVES'
]);
const BINARY_METRICS=new Set([
  'PLAYER_TO_BE_CARDED','PLAYER_ANYTIME_GOALSCORER','PLAYER_FIRST_GOALSCORER','PLAYER_LAST_GOALSCORER','PLAYER_ASSISTS','PLAYER_SCORE_OR_ASSIST'
]);

function text(value){return String(value??'').trim();}
function number(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function canonicalBookmaker(value){const normalized=text(value).toUpperCase().replace(/\s+/g,' ');return normalized==='BET365'||normalized==='BET365 (NO LATENCY)'?'Bet365':null;}
function sourcePriority(value){return text(value).toUpperCase()==='BET365 (NO LATENCY)'?1:0;}
function normalizedLabel(value){return text(value).replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();}
function slug(value){return normalizedLabel(value).toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,80);}
function stripMarketSide(value){return normalizedLabel(value).replace(/^(HOME|AWAY)\s+/i,'').replace(/\s+TOTAL$/i,'').trim();}
function canonicalMetricFromText(value){
  const normalized=stripMarketSide(value).toUpperCase();
  if(!normalized)return null;
  if(/\bSHOTS?\s+ON\s+TARGET\b/.test(normalized))return'PLAYER_SHOTS_ON_TARGET';
  if(/\b(PLAYER\s+)?SHOTS?\b/.test(normalized)&&!/TARGET/.test(normalized))return'PLAYER_SHOTS';
  if(/\bFOULS?\s+COMMITTED\b/.test(normalized)||/\bCOMMITTED\s+FOULS?\b/.test(normalized))return'PLAYER_FOULS_COMMITTED';
  if(/\bTO\s+BE\s+FOULED\b/.test(normalized)||/\bFOULS?\s+(DRAWN|RECEIVED|SUFFERED)\b/.test(normalized)||/\b(DRAWN|RECEIVED|SUFFERED)\s+FOULS?\b/.test(normalized))return'PLAYER_FOULS_DRAWN';
  if(/\bTACKLES?\b/.test(normalized))return'PLAYER_TACKLES';
  if(/\bGOALKEEPER\s+SAVES?\b/.test(normalized)||/^SAVES?$/.test(normalized))return'GOALKEEPER_SAVES';
  if(/\bTO\s+BE\s+(CARDED|BOOKED)\b/.test(normalized)||/\bPLAYER\s+(CARDS?|BOOKINGS?)\b/.test(normalized)||/^CARDED$/.test(normalized)||/^BOOKED$/.test(normalized))return'PLAYER_TO_BE_CARDED';
  if(/\bFIRST\s+GOAL\s*SCORER\b/.test(normalized)||/\bFIRST\s+GOALSCORER\b/.test(normalized))return'PLAYER_FIRST_GOALSCORER';
  if(/\bLAST\s+GOAL\s*SCORER\b/.test(normalized)||/\bLAST\s+GOALSCORER\b/.test(normalized))return'PLAYER_LAST_GOALSCORER';
  if(/\bANYTIME\s+GOAL\s*SCORER\b/.test(normalized)||/\bANYTIME\s+GOALSCORER\b/.test(normalized)||/^GOALSCORER$/.test(normalized))return'PLAYER_ANYTIME_GOALSCORER';
  if(/\b(SCORE|SCORER|GOAL)\b.*\bASSIST\b|\bASSIST\b.*\b(SCORE|SCORER|GOAL)\b/.test(normalized))return'PLAYER_SCORE_OR_ASSIST';
  if(/\bPLAYER\s+ASSISTS?\b/.test(normalized)||/^ASSISTS?$/.test(normalized))return'PLAYER_ASSISTS';
  return null;
}
function marketMetric(marketName){return canonicalMetricFromText(marketName);}
function genericMetric(metricLabel){const label=normalizedLabel(metricLabel);if(!label||label.length<3)return null;const known=canonicalMetricFromText(label);if(known)return{metric:known,metricLabel:label,generic:false};const safeSlug=slug(label);if(!safeSlug||safeSlug==='PLAYER_PROPS'||safeSlug==='OTHER_PLAYER_PROPS'||safeSlug==='PLAYER_SINGLES')return null;return{metric:`PLAYER_PROP_OTHER:${safeSlug}`,metricLabel:label,generic:true};}
function splitPlayerMetric(label){
  const raw=normalizedLabel(label);if(!raw)return null;
  for(const pattern of[/^(.+?)\s+-\s+(.+)$/,/^(.+?)\s+—\s+(.+)$/,/^(.+?)\s+\|\s+(.+)$/,/^(.+?)\s*:\s*(.+)$/]){
    const match=raw.match(pattern);if(match)return{player:text(match[1]),metricLabel:text(match[2])};
  }
  return null;
}
function labelIdentity(label,marketName){
  const raw=normalizedLabel(label);if(!raw)return null;
  const separated=splitPlayerMetric(raw);
  if(separated){const parsed=genericMetric(separated.metricLabel)||genericMetric(marketName);return separated.player&&parsed?{player:separated.player,...parsed}:null;}
  const metric=marketMetric(marketName);if(!metric)return null;
  if(canonicalMetricFromText(raw))return null;
  return raw.length>=2?{player:raw,metric,metricLabel:stripMarketSide(marketName),generic:false}:null;
}
function timestampMs(value){if(value===null||value===undefined||value==='')return NaN;const numeric=Number(value);if(Number.isFinite(numeric))return numeric<10_000_000_000?numeric*1000:numeric;return Date.parse(value);}
function maxAgeMs(options={}){if(Number.isFinite(Number(options.maxAgeMs)))return Math.max(1000,Number(options.maxAgeMs));return text(options.mode).toLowerCase()==='prematch'?MAX_PREMATCH_PLAYER_PROP_AGE_MS:MAX_LIVE_PLAYER_PROP_AGE_MS;}
function freshTimestamp(row={},market={},payload={},nowMs=Date.now(),options={}){const source=row.updatedAt??row.timestamp??market.updatedAt??market.timestamp??payload.updatedAt??payload.timestamp??null;const parsed=timestampMs(source),ageMs=nowMs-parsed,limit=maxAgeMs(options);return Number.isFinite(parsed)&&ageMs>=0&&ageMs<=limit?{timestamp:new Date(parsed).toISOString(),ageMs,maxAgeMs:limit}:null;}
function rows(market={}){if(Array.isArray(market.odds))return market.odds;if(Array.isArray(market.selections))return market.selections;if(Array.isArray(market.values))return market.values;if(market.odds&&typeof market.odds==='object')return[market.odds];return[];}
function lineOf(row={}){return number(row.hdp??row.line??row.total??row.handicap);}
function rowLabel(row={}){return text(row.label??row.player??row.name??row.participant??row.value);}
function explicitPrice(row={},selection){return number(selection==='over'?(row.over??row.overOdds):(row.under??row.underOdds));}
function canonicalSelection(value){const normalized=text(value).toLowerCase().replace(/\s+/g,'_');const aliases={over:'over',under:'under',yes:'yes',no:'no',y:'yes',n:'no',true:'yes',false:'no'};return aliases[normalized]||null;}
function expandedSelections(row={},metric){
  const output=[];
  for(const selection of['over','under']){const decimalOdd=explicitPrice(row,selection);if(decimalOdd!==null&&decimalOdd>1)output.push({selection,decimalOdd});}
  if(output.length)return output;
  const explicit=canonicalSelection(row.selection??row.side??row.outcome),decimalOdd=number(row.decimalOdd??row.odds??row.price??row.odd);
  if(explicit&&decimalOdd!==null&&decimalOdd>1)return[{selection:explicit,decimalOdd}];
  const yesPrice=number(row.yes??row.yesOdds);if(yesPrice!==null&&yesPrice>1)output.push({selection:'yes',decimalOdd:yesPrice});
  const noPrice=number(row.no??row.noOdds);if(noPrice!==null&&noPrice>1)output.push({selection:'no',decimalOdd:noPrice});
  if(output.length)return output;
  if(BINARY_METRICS.has(metric)&&decimalOdd!==null&&decimalOdd>1)return[{selection:'yes',decimalOdd}];
  return[];
}
function ruleContext(row={},market={}){
  const output={};
  const fields={period:row.period??market.period,scope:row.scope??market.scope,rules:row.rules??market.rules,description:row.description??market.description,info:row.info??market.info,subOnPlay:row.subOnPlay??market.subOnPlay,includeExtraTime:row.includeExtraTime??market.includeExtraTime};
  for(const[key,value]of Object.entries(fields)){if(value===undefined||value===null||value==='')continue;if(typeof value==='boolean'||typeof value==='number')output[key]=value;else{const cleaned=text(value);if(cleaned)output[key]=cleaned.slice(0,500);}}
  return output;
}
function metricAcceptsLine(metric,line){if(LINE_METRICS.has(metric))return line!==null&&line>=0;if(BINARY_METRICS.has(metric))return line===null||line>=0;return line===null||line>=0;}
function dedupe(quotes=[]){const map=new Map();for(const quote of quotes){const key=[quote.player.toLowerCase(),quote.metric,quote.metricLabel||'',quote.line??'none',quote.selection].join('|'),existing=map.get(key);if(!existing||Date.parse(quote.timestamp)>Date.parse(existing.timestamp)||(quote.timestamp===existing.timestamp&&sourcePriority(quote.sourceBookmaker)>sourcePriority(existing.sourceBookmaker)))map.set(key,quote);}return[...map.values()];}
function isPlayerMarketName(value){const name=normalizedLabel(value);return /PLAYER/i.test(name)||/GOAL\s*SCORER|GOALSCORER|GOALKEEPER\s+SAVES?/i.test(name);}
function normalizeBet365PlayerPropQuotes(payload={},nowMs=Date.now(),options={}){
  const output=[];
  for(const[sourceBookmaker,markets]of Object.entries(payload?.bookmakers||{})){
    const bookmaker=canonicalBookmaker(sourceBookmaker);if(!bookmaker||!Array.isArray(markets))continue;
    for(const market of markets){
      const marketName=text(market?.name??market?.market),directMetric=marketMetric(marketName);
      if(!directMetric&&!isPlayerMarketName(marketName))continue;
      for(const row of rows(market)){
        const identity=labelIdentity(rowLabel(row),marketName),line=lineOf(row),fresh=freshTimestamp(row,market,payload,nowMs,options);
        if(!identity||!metricAcceptsLine(identity.metric,line)||!fresh)continue;
        const selections=expandedSelections(row,identity.metric);if(!selections.length)continue;
        for(const selection of selections)output.push({bookmaker:'Bet365',sourceBookmaker,player:identity.player,metric:identity.metric,metricLabel:identity.metricLabel||null,genericMetric:identity.generic===true,line,selection:selection.selection,decimalOdd:selection.decimalOdd,timestamp:fresh.timestamp,ageSeconds:Number((fresh.ageMs/1000).toFixed(3)),maxAgeSeconds:fresh.maxAgeMs/1000,marketLabel:marketName,ruleContext:ruleContext(row,market)});
      }
    }
  }
  return dedupe(output);
}
function playerPropDiagnostics(payload={},nowMs=Date.now(),options={}){
  const quotes=normalizeBet365PlayerPropQuotes(payload,nowMs,options),players=[...new Set(quotes.map(row=>row.player))].sort(),metrics=[...new Set(quotes.map(row=>row.metric))].sort();
  return{schemaVersion:'betpro-bet365-player-prop-quotes-v2',bookmakerPolicy:'BET365_ONLY',mode:text(options.mode).toLowerCase()==='prematch'?'prematch':'live',maxAgeSeconds:maxAgeMs(options)/1000,quotes:quotes.length,players:players.length,playerNames:players,metrics,knownMetrics:metrics.filter(metric=>!metric.startsWith('PLAYER_PROP_OTHER:')),unmappedMetrics:metrics.filter(metric=>metric.startsWith('PLAYER_PROP_OTHER:')),lines:[...new Set(quotes.map(row=>`${row.metric}:${row.line??'none'}`))].sort()};
}

module.exports={MAX_LIVE_PLAYER_PROP_AGE_MS,MAX_PREMATCH_PLAYER_PROP_AGE_MS,LINE_METRICS,BINARY_METRICS,canonicalMetricFromText,genericMetric,labelIdentity,normalizeBet365PlayerPropQuotes,playerPropDiagnostics};
