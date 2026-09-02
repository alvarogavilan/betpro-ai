export const LIVE_POLICY_VERSION='2026-09-02-bet365-only-authorized-v1';
export const LIVE_REQUIRED_BOOKMAKER='Bet365';
export const LIVE_MINIMUM_BOOKMAKERS_REQUIRED=1;
export const LIVE_PEER_DEPTH_OPTIONAL=true;
export const LIVE_MINIMUM_DECIMAL_ODDS=1.40;
export const LIVE_CEO_MAX_QUOTE_AGE_SECONDS=60;

function normalize(value){return String(value??'').trim().toLowerCase();}

export function evaluateLiveBookmakerPolicy(quotes=[]){
  const rows=Array.isArray(quotes)?quotes:[];
  const bookmakers=[...new Set(rows.map(row=>normalize(row?.bookmaker)).filter(Boolean))];
  const bet365=rows.find(row=>normalize(row?.bookmaker)==='bet365')||null;
  const blockers=[];
  if(!bet365)blockers.push('BET365_VERIFICATION_REQUIRED');
  return Object.freeze({
    ok:blockers.length===0,
    pricingPolicy:'BET365_ONLY',
    bet365,
    bookmakerCount:bookmakers.length,
    minimumBookmakersRequired:LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
    peerDepthOptional:LIVE_PEER_DEPTH_OPTIONAL,
    peerBookmakers:rows.filter(row=>normalize(row?.bookmaker)!=='bet365').map(row=>row.bookmaker),
    blockers
  });
}

export default Object.freeze({
  version:LIVE_POLICY_VERSION,
  pricingPolicy:'BET365_ONLY',
  requiredBookmaker:LIVE_REQUIRED_BOOKMAKER,
  minimumBookmakersRequired:LIVE_MINIMUM_BOOKMAKERS_REQUIRED,
  peerDepthOptional:LIVE_PEER_DEPTH_OPTIONAL,
  minimumDecimalOdds:LIVE_MINIMUM_DECIMAL_ODDS,
  ceoMaxQuoteAgeSeconds:LIVE_CEO_MAX_QUOTE_AGE_SECONDS
});
