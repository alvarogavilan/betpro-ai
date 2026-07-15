function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function firstRecommendedMarket(event = {}) {
  const markets = Array.isArray(event?.radar?.recommendedMarkets)
    ? event.radar.recommendedMarkets
    : [];
  return markets[0] || null;
}

export function selectFirstVerifiedCandidate(scan = {}) {
  const candidates = Array.isArray(scan?.verifiedCandidates) ? scan.verifiedCandidates : [];
  return candidates.find((event) => {
    return text(event?.fixtureId) && text(event?.homeTeam) && text(event?.awayTeam) && firstRecommendedMarket(event);
  }) || null;
}

export function buildFirstPickProposalRequest(scan = {}) {
  const event = selectFirstVerifiedCandidate(scan);
  if (!event) {
    return {
      ok: false,
      blockers: ['NO_VERIFIED_LIVE_CANDIDATE'],
      request: null
    };
  }

  const market = firstRecommendedMarket(event);
  const request = {
    candidate: {
      fixtureId: text(event.fixtureId),
      homeTeam: text(event.homeTeam),
      awayTeam: text(event.awayTeam),
      competition: text(event.competition || event.league || event.leagueName),
      minute: Number.isFinite(Number(event.minute)) ? Number(event.minute) : null,
      score: event.score || null,
      market,
      radar: event.radar
    },
    source: 'verified-live-radar',
    dryRun: true,
    publish: false,
    autopublish: false,
    telegramSend: false,
    xPublish: false,
    betting: false,
    payments: false,
    humanReviewRequired: true
  };

  return {
    ok: true,
    blockers: [],
    request
  };
}

export default {
  selectFirstVerifiedCandidate,
  buildFirstPickProposalRequest
};
