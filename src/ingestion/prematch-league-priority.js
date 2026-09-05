const MAJOR_MARKET_REFERENCE_KEYS=new Set([
  'soccer_epl',
  'soccer_spain_la_liga',
  'soccer_germany_bundesliga',
  'soccer_italy_serie_a',
  'soccer_france_ligue_one',
  'soccer_uefa_champs_league'
]);

function clean(value){return String(value||'').trim();}
function sportKey(row={}){return clean(row?.sport?.key||row?.key);}
function isMajorMarketReference(row={}){return MAJOR_MARKET_REFERENCE_KEYS.has(sportKey(row));}
function numeric(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:0;}

// Discovery-cost heuristic only. Exact Bet365 overlap and target-competition relevance remain
// stronger signals. Final promotion still requires the unchanged quote/freshness/EV/evidence gates.
function comparePrematchDiscoveryRows(a={},b={}){
  return numeric(b?.overlap)-numeric(a?.overlap)
    || numeric(b?.targetScore)-numeric(a?.targetScore)
    || Number(isMajorMarketReference(a))-Number(isMajorMarketReference(b))
    || numeric(b?.events?.length)-numeric(a?.events?.length)
    || sportKey(a).localeCompare(sportKey(b));
}

// Preserve one broad-market calibration slot when the first request window would otherwise be
// entirely non-major. With the default 5-sport budget this yields up to 4 under-covered + 1 major
// in the no-overlap fallback, while exact-overlap/target relevance still ranks first.
function balancePrematchDiscoveryRows(rows=[],successTarget=5){
  const ranked=(Array.isArray(rows)?[...rows]:[]).sort(comparePrematchDiscoveryRows);
  const target=Math.max(1,Number(successTarget)||5);
  const first=ranked.slice(0,target);
  if(first.some(isMajorMarketReference))return ranked;
  const bestMajor=ranked.slice(target).find(isMajorMarketReference);
  if(!bestMajor||target<2)return ranked;
  const promoted=[...first.slice(0,target-1),bestMajor];
  const promotedKeys=new Set(promoted.map(sportKey));
  return [...promoted,...ranked.filter(row=>!promotedKeys.has(sportKey(row)))];
}

module.exports={MAJOR_MARKET_REFERENCE_KEYS,sportKey,isMajorMarketReference,comparePrematchDiscoveryRows,balancePrematchDiscoveryRows};
