function round2(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function signed(value) {
  const number = round2(value);
  return `${number >= 0 ? '+' : ''}${number}%`;
}

function formSentence(label, form = {}) {
  const matches = Number(form.matches || 0);
  if (!matches) return null;
  return `${label}: ${Number(form.wins || 0)} victorias, ${Number(form.draws || 0)} empates y ${Number(form.losses || 0)} derrotas en ${matches} partidos; ${round2(form.averageGoalsFor)} goles a favor y ${round2(form.averageGoalsAgainst)} en contra por partido.`;
}

function buildPickExplanation({ event = {}, opportunity = {}, dossier = null, referenceQuote = null } = {}) {
  const historical = dossier?.evidence?.historical || null;
  const sporting = dossier?.evidence?.sporting || null;
  const market = dossier?.evidence?.market || null;
  const home = event.homeTeam || event.home || dossier?.homeTeam || 'Local';
  const away = event.awayTeam || event.away || dossier?.awayTeam || 'Visitante';
  const selection = opportunity.selection === 'home' ? home : opportunity.selection === 'away' ? away : opportunity.selection === 'draw' ? 'Empate' : opportunity.selection;

  const historicalFactors = [];
  const homeForm = formSentence(home, sporting?.homeForm);
  const awayForm = formSentence(away, sporting?.awayForm);
  if (homeForm) historicalFactors.push(homeForm);
  if (awayForm) historicalFactors.push(awayForm);
  if (historical?.headToHead?.matches > 0) {
    historicalFactors.push(`Enfrentamientos directos disponibles: ${historical.headToHead.matches}; ${home} ganó ${historical.headToHead.homeTeamWins}, hubo ${historical.headToHead.draws} empates y ${away} ganó ${historical.headToHead.awayTeamWins}.`);
  }

  const marketFactors = [];
  if (market) {
    marketFactors.push(`Consenso de ${Number(market.bookmakerCount || 0)} casas: probabilidad sin margen ${round2(market.consensusProbabilityPct)}% y cuota justa ${round2(market.fairOdd)}.`);
    marketFactors.push(`Valor calculado: EV ${signed(market.expectedValuePct)} y edge ${signed(market.expectedEdgePct)}.`);
  }
  if (referenceQuote) marketFactors.push(`Referencia obligatoria verificada: Bet365 @${Number(referenceQuote.decimalOdd)} (${referenceQuote.quoteTimestamp}).`);

  const risks = Array.isArray(dossier?.committee?.risks) ? dossier.committee.risks.filter(Boolean) : [];
  const thesis = dossier?.committee?.thesis || event.sportingThesis || event.thesis || null;

  return {
    model: 'evidence-grounded-pick-explanation-v1',
    recommendation: `${selection} en ${opportunity.market}`,
    summary: thesis || `${selection} supera el filtro de valor, evidencia y comité para revisión humana.`,
    historicalFactors,
    sportingFactors: [homeForm, awayForm].filter(Boolean),
    marketFactors,
    risks,
    trace: {
      fixtureId: historical?.fixtureId || sporting?.fixtureId || null,
      historicalSource: historical?.source || null,
      sportingSource: sporting?.source || null,
      marketSource: market?.source || null,
      bet365Verified: !!referenceQuote,
      committeeApproved: dossier?.committee?.approved === true
    }
  };
}

module.exports = { buildPickExplanation, formSentence, signed };
