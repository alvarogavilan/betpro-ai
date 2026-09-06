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

// Discovery must not become a permanent major-league filter. Keep the strongest overlap/target rows
// first, but when the candidate pool contains non-major competitions reserve a bounded calibration
// share for them. This changes discovery coverage only: Bet365 exact identity, freshness, independent
// probability, positive EV, evidence, committee, Shadow Ledger and human review remain untouched.
function balancePrematchDiscoveryRows(rows=[],successTarget=5){
  const ranked=(Array.isArray(rows)?[...rows]:[]).sort(comparePrematchDiscoveryRows);
  const target=Math.max(1,Number(successTarget)||5);
  if(ranked.length<=1||target<2)return ranked;

  const first=ranked.slice(0,target);
  const nonMajor=ranked.filter(row=>!isMajorMarketReference(row));
  if(!nonMajor.length)return ranked;

  // Up to one third of the immediate request window is reserved for non-major rows when available.
  // With a 20-sport price window this gives at least six non-major opportunities instead of letting
  // a high-volume major-league block monopolize every cycle.
  const desiredNonMajor=Math.min(nonMajor.length,Math.max(1,Math.floor(target/3)));
  const currentNonMajor=first.filter(row=>!isMajorMarketReference(row)).length;
  if(currentNonMajor>=desiredNonMajor)return ranked;

  const keepCount=Math.max(0,target-desiredNonMajor);
  const kept=ranked.filter(isMajorMarketReference).slice(0,keepCount);
  const promotedNonMajor=nonMajor.slice(0,desiredNonMajor);
  const promoted=[...kept,...promotedNonMajor].sort(comparePrematchDiscoveryRows);
  const promotedKeys=new Set(promoted.map(sportKey));
  return [...promoted,...ranked.filter(row=>!promotedKeys.has(sportKey(row)))];
}

module.exports={MAJOR_MARKET_REFERENCE_KEYS,sportKey,isMajorMarketReference,comparePrematchDiscoveryRows,balancePrematchDiscoveryRows};
