export {
  SUPPORTED_FAMILIES,
  validatePrematchMarketCandidate,
  scorePrematchMarketCandidate,
  rankPrematchMarketCandidates,
  selectBestPrematchMarket
} from '../markets/prematch-multimarket-selector.js';

import canonicalPrematchSelector from '../markets/prematch-multimarket-selector.js';

export default canonicalPrematchSelector;
