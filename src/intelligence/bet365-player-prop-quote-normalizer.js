const MAX_LIVE_PLAYER_PROP_AGE_MS=60*1000;

function text(value){return String(value??'').trim();}
function number(value){if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function canonicalBookmaker(value){const normalized=text(value).toUpperCase().replace(/\s+/g,' ');return normalized==='BET365'||normalized==='BET365 (NO LATENCY)'?'Bet365':null;}
function sourcePriority(value){return text(value).toUpperCase()==='BET365 (NO LATENCY)'?1:0;}
function normalizedLabel(value){return text(value).replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();}
function canonicalMetricFromText(value){const normalized=normalizedLabel(value).toUpperCase();if(/\bSHOTS?\s+ON\s+TARGET\b/.test(normalized))return'PLAYER_SHOTS_ON_TARGET';if(/\bPLAYER\s+SHOTS?\b/.test(normalized)||/^SHOTS?$/.test(normalized))return'PLAYER_SHOTS';return null;}
function marketMetric(marketName){return canonicalMetricFromText(marketName);}
function labelIdentity(label,marketName){const raw=normalizedLabel(label);if(!raw)return null;const separator=raw.match(/^(.+?)\s+-\s+(.+)$/);if(separator){const player=text(separator[1]),metric=canonicalMetricFromText(separator[2])||marketMetric(marketName);return player&&metric?{player,metric}:null;}const metric=marketMetric(marketName);if(!metric)return null;if(/\b(shots?|target)\b/i.test(raw))return null;return raw.length>=2?{player:raw,metric}:null;}
function timestampMs(value){if(value===null||value===undefined||value==='')return NaN;const numeric=Number(value);if(Number.isFinite(numeric))return numeric<10_000_000_000?numeric*1000:numeric;return Date.parse(value);}
function freshTimestamp(row={},market={},payload={},nowMs=Date.now()){const source=row.updatedAt??row.timestamp??market.updatedAt??market.timestamp??payload.updatedAt??payload.timestamp??null;const parsed=timestampMs(source),ageMs=nowMs-parsed;return Number.isFinite(parsed)&&ageMs>=0&&ageMs<=MAX_LIVE_PLAYER_PROP_AGE_MS?{timestamp:new Date(parsed).toISOString(),ageMs}:null;}
function rows(market={}){if(Array.isArray(market.odds))return market.odds;if(Array.isArray(market.selections))return market.selections;if(market.odds&&typeof market.odds==='object')return[market.odds];return[];}
function lineOf(row={}){return number(row.hdp??row.line??row.total??row.handicap);}
function rowLabel(row={}){return text(row.label??row.player??row.name??row.participant);}
function explicitPrice(row={},selection){return number(selection==='over'?(row.over??row.overOdds):(row.under??row.underOdds));}
function expandedSelections(row={}){const output=[];for(const selection of['over','under']){const decimalOdd=explicitPrice(row,selection);if(decimalOdd!==null&&decimalOdd>1)output.push({selection,decimalOdd});}if(output.length)return output;const selection=text(row.selection??row.side).toLowerCase(),decimalOdd=number(row.decimalOdd??row.odds??row.price??row.odd);if((selection==='over'||selection==='under')&&decimalOdd!==null&&decimalOdd>1)output.push({selection,decimalOdd});return output;}
function dedupe(quotes=[]){const map=new Map();for(const quote of quotes){const key=[quote.player.toLowerCase(),quote.metric,quote.line,quote.selection].join('|'),existing=map.get(key);if(!existing||Date.parse(quote.timestamp)>Date.parse(existing.timestamp)||(quote.timestamp===existing.timestamp&&sourcePriority(quote.sourceBookmaker)>sourcePriority(existing.sourceBookmaker)))map.set(key,quote);}return[...map.values()];}
function normalizeBet365PlayerPropQuotes(payload={},nowMs=Date.now()){
  const output=[];
  for(const[sourceBookmaker,markets]of Object.entries(payload?.bookmakers||{})){
    const bookmaker=canonicalBookmaker(sourceBookmaker);if(!bookmaker||!Array.isArray(markets))continue;
    for(const market of markets){
      const marketName=text(market?.name??market?.market),directMetric=marketMetric(marketName);
      if(!directMetric&&!/PLAYER\s+PROPS?/i.test(marketName)&&!/OTHER\s+PLAYER\s+PROPS?/i.test(marketName))continue;
      for(const row of rows(market)){
        const identity=labelIdentity(rowLabel(row),marketName),line=lineOf(row),fresh=freshTimestamp(row,market,payload,nowMs);
        if(!identity||line===null||line<0||!fresh)continue;
        for(const selection of expandedSelections(row))output.push({bookmaker:'Bet365',sourceBookmaker,player:identity.player,metric:identity.metric,line,selection:selection.selection,decimalOdd:selection.decimalOdd,timestamp:fresh.timestamp,ageSeconds:Number((fresh.ageMs/1000).toFixed(3)),marketLabel:marketName});
      }
    }
  }
  return dedupe(output);
}
function playerPropDiagnostics(payload={},nowMs=Date.now()){
  const quotes=normalizeBet365PlayerPropQuotes(payload,nowMs),players=[...new Set(quotes.map(row=>row.player))].sort(),metrics=[...new Set(quotes.map(row=>row.metric))].sort();
  return{schemaVersion:'betpro-bet365-player-prop-quotes-v1',bookmakerPolicy:'BET365_ONLY',maxAgeSeconds:MAX_LIVE_PLAYER_PROP_AGE_MS,quotes:quotes.length,players:players.length,playerNames:players,metrics,lines:[...new Set(quotes.map(row=>`${row.metric}:${row.line}`))].sort()};
}

module.exports={MAX_LIVE_PLAYER_PROP_AGE_MS,canonicalMetricFromText,labelIdentity,normalizeBet365PlayerPropQuotes,playerPropDiagnostics};
