const future = '2099-08-12T18:00:00.000Z';
const started = '2020-01-01T18:00:00.000Z';

function buildFixtureFeed() {
  return {
    source: 'fixture',
    fetchedAt: '2026-07-12T00:00:00.000Z',
    events: [
      { id: 'fx-1001', sport: 'football', competition: 'La Liga', startsAt: future, homeTeam: 'Real Madrid', awayTeam: 'Valencia', status: 'scheduled', odds: [
        { market: 'match_winner', selection: 'Real Madrid', decimalOdd: 1.92, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:01.000Z', confidence: 88, expectedValue: 12, expectedEdge: 8, dataQuality: 92, risk: 24, radarState: 'OPPORTUNITY', projectedClosingOdd: 1.74, fairOdd: 1.70, modelProbabilityPct: 61 },
        { market: 'total_goals_over_2_5', selection: 'Over 2.5', line: 2.5, decimalOdd: 2.08, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:02.000Z', confidence: 76, expectedValue: 7, expectedEdge: 5, dataQuality: 86, risk: 36, radarState: 'ANALYZE', projectedClosingOdd: 1.98, fairOdd: 1.92, modelProbabilityPct: 54 },
        { market: 'match_winner', selection: 'Real Madrid', decimalOdd: 1.92, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:03.000Z', confidence: 88, expectedValue: 12, expectedEdge: 8, dataQuality: 92, risk: 24, radarState: 'OPPORTUNITY' }
      ]},
      { id: 'fx-1002', sport: 'football', competition: 'Premier League', startsAt: future, homeTeam: 'Arsenal', awayTeam: 'Chelsea', status: 'scheduled', odds: [
        { market: 'both_teams_to_score', selection: 'Yes', decimalOdd: 1.77, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:04.000Z', confidence: 73, expectedValue: 6, expectedEdge: 4, dataQuality: 80, risk: 38, radarState: 'WATCH', projectedClosingOdd: 1.71, fairOdd: 1.68, modelProbabilityPct: 58 },
        { market: 'match_winner', selection: 'Chelsea', decimalOdd: 0.98, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:05.000Z' }
      ]},
      { id: 'fx-1003', sport: 'football', competition: 'Serie A', startsAt: started, homeTeam: 'Inter', awayTeam: 'Milan', status: 'in_progress', odds: [
        { market: 'match_winner', selection: 'Inter', decimalOdd: 1.85, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:06.000Z', confidence: 84, expectedValue: 9, dataQuality: 88, risk: 25, ruleStatus: 'BLOCKED' }
      ]},
      { id: 'fx-1004', sport: 'football', competition: 'Bundesliga', startsAt: future, homeTeam: 'Bayern', awayTeam: '', status: 'scheduled', odds: [
        { market: 'match_winner', selection: 'Bayern', decimalOdd: 1.50, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:07.000Z' }
      ]},
      { id: 'fx-1005', sport: 'football', competition: 'Ligue 1', startsAt: future, homeTeam: 'PSG', awayTeam: 'Lyon', status: 'scheduled', odds: [
        { market: 'unknown_market', selection: 'PSG', decimalOdd: 1.66, bookmaker: 'FixtureBook', timestamp: '2026-07-12T00:00:08.000Z' }
      ]}
    ]
  };
}
module.exports = { buildFixtureFeed };
