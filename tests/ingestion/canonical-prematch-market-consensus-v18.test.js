const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const {fetchSelectedBookmakerConsensus}=require('../../src/ingestion/odds-api-io-selected-consensus');

const {
  GOVERNED_PREMATCH_MARKETS,
  pipelineCanonicalQuote,
  normalizeAllGovernedMarkets,
  governedConsensusMarket,
  completeBookmakersForMarket,
  mergeConsensusOdds
}=adapter;

const nowMs=Date.parse('2026-07-23T00:30:00.000Z');
const fresh='2026-07-23T00:29:00.000Z';
function markets(home,draw,away,bttsYes,bttsNo,over,under){return[
  {name:'ML',updatedAt:fresh,odds:[{home,draw,away}]},
  {name:'BTTS',updatedAt:fresh,odds:[{yes:bttsYes,no:bttsNo}]},
  {name:'Total Goals',updatedAt:fresh,line:2.5,odds:[{over,under,line:2.5}]},
  {name:'Double Chance',updatedAt:fresh,odds:[{selection:'1X',decimalOdd:1.3}]}
];}
function btts(yes,no){return[{name:'BTTS',updatedAt:fresh,odds:[{yes,no}]}];}
function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}

test('maps internal market families to the exact feed-pipeline contract',()=>{
  assert.equal(pipelineCanonicalQuote({market:'btts',selection:'yes',decimalOdd:1.8}).market,'both_teams_to_score');
  assert.equal(pipelineCanonicalQuote({market:'total_goals',line:2.5,selection:'over',decimalOdd:1.9}).market,'total_goals_over_2_5');
  // 2026-09-12 (real production evidence, issue #837): a real Bet365 total_goals quote at any
  // OTHER real line (not just the historical fixed 2.5) previously never got a canonical mapping
  // at all here -- silently discarded before ever reaching odds-api.io Bet365-verified recovery,
  // a real contributor to `stale_quote` rejections since that line could then never be refreshed
  // through this path. It now survives as its own governed, line-grouped 'total_goals' family,
  // exactly like every other variable-line family (asian_handicap, total_corners, ...) --
  // total_goals_over_2_5's fixed-2.5 mapping above is completely unchanged.
  const otherLineGoals=pipelineCanonicalQuote({market:'total_goals',line:3.5,selection:'over',decimalOdd:2.1});
  assert.equal(otherLineGoals.market,'total_goals');
  assert.equal(otherLineGoals.line,3.5);
  assert.equal(pipelineCanonicalQuote({market:'total_goals',line:3.5,selection:'not_a_real_selection',decimalOdd:2.1}),null);
  assert.equal(pipelineCanonicalQuote({market:'total_goals',selection:'over',decimalOdd:2.1}),null);
  // 2026-08-03 (1X2-bias fix): double_chance (and draw_no_bet/asian_handicap/
  // european_handicap/total_corners/total_cards) are no longer discarded -- they were the
  // actual structural cause of 1X2 dominating every survivor, not merely a provider capacity
  // issue. A real, correctly-selected quote for a governed alternative family must pass
  // through unchanged.
  const doubleChance=pipelineCanonicalQuote({market:'double_chance',selection:'home_or_draw',decimalOdd:1.3});
  assert.equal(doubleChance.market,'double_chance');
  assert.equal(doubleChance.selection,'home_or_draw');
  assert.equal(pipelineCanonicalQuote({market:'double_chance',selection:'not_a_real_selection',decimalOdd:1.3}),null);
  const handicap=pipelineCanonicalQuote({market:'asian_handicap',selection:'home',line:-0.5,decimalOdd:1.95});
  assert.equal(handicap.market,'asian_handicap');
  assert.equal(handicap.line,-0.5);
  // A handicap with no line at all can never be identified against a specific line -- reject,
  // never default it to a fabricated value.
  assert.equal(pipelineCanonicalQuote({market:'asian_handicap',selection:'home',decimalOdd:1.95}),null);
  const cards=pipelineCanonicalQuote({market:'total_cards',selection:'over',line:4.5,decimalOdd:1.85});
  assert.equal(cards.market,'total_cards');
  assert.equal(cards.line,4.5);
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): normalizeAllGovernedMarkets and
// mergeConsensusOdds now discard any bookmaker that is not Bet365 at the point a payload is
// normalized (see the `canonicalBookmakerKey(bookmaker) !== 'bet365'` guards in both functions) --
// peer bookmaker rows never survive at all, not even as informational context. Bet365 alone must
// be complete for a market to count. Verified empirically against the current adapter.
test('normalizes governed markets from Bet365 alone; peer bookmakers never survive normalization',()=>{
  const payload={updatedAt:fresh,bookmakers:{
    Bet365:markets(2,3,4,1.75,1.95,1.9,1.9),
    'Winamax FR':markets(2.05,3.05,4.05,1.77,1.93,1.92,1.88),
    Pinnacle:markets(2.02,3.08,4.02,1.76,1.94,1.91,1.89)
  }};
  const odds=normalizeAllGovernedMarkets({},payload,nowMs);
  assert.equal(odds.some(row=>row.market==='btts'||row.market==='total_goals'),false);
  // double_chance is now a real, surfaced governed market -- no longer silently dropped.
  assert.equal(odds.some(row=>row.market==='double_chance'),true);
  // This fixture only exercises ML/BTTS/Totals/DoubleChance -- its produced markets are a
  // subset of the full governed set (which also covers draw_no_bet/asian_handicap/
  // european_handicap/total_corners/total_cards, not present in this particular fixture).
  for(const market of new Set(odds.map(row=>row.market)))assert.ok(GOVERNED_PREMATCH_MARKETS.has(market),`${market} must be a recognized governed market`);
  assert.ok(odds.every(row=>row.bookmaker==='Bet365'),'Winamax FR and Pinnacle rows must never survive normalization under Bet365-only policy');
  assert.equal(completeBookmakersForMarket(odds,'match_winner').size,1);
  assert.equal(completeBookmakersForMarket(odds,'both_teams_to_score').size,1);
  assert.equal(completeBookmakersForMarket(odds,'total_goals_over_2_5').size,1);
  // This fixture's Double Chance row only supplies one of the three real selections
  // (home_or_draw), so Bet365 itself is not "complete" for it here -- covered with a full
  // three-selection fixture in the dedicated test below instead.
  assert.equal(completeBookmakersForMarket(odds,'double_chance').size,0);
});

test('accepts a consensus purely from Bet365\'s own complete selections; peers are irrelevant',()=>{
  const complete=[
    ...['home','draw','away'].map(selection=>({bookmaker:'Bet365',market:'match_winner',selection,decimalOdd:2,timestamp:fresh})),
    ...['home','draw','away'].map(selection=>({bookmaker:'Winamax FR',market:'match_winner',selection,decimalOdd:2.1,timestamp:fresh})),
    ...['home','draw','away'].map(selection=>({bookmaker:'Pinnacle',market:'match_winner',selection,decimalOdd:2.2,timestamp:fresh}))
  ];
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],complete)).market,'match_winner');
  // Removing a PEER's row changes nothing -- Bet365's own selections are still complete.
  const peerIncomplete=complete.filter(row=>!(row.bookmaker==='Pinnacle'&&row.selection==='draw'));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],peerIncomplete)).market,'match_winner');
  // Removing one of BET365's OWN selections is what actually breaks consensus now.
  const bet365Incomplete=complete.filter(row=>!(row.bookmaker==='Bet365'&&row.selection==='draw'));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],bet365Incomplete)),null);
});

// 2026-08-03 (1X2-bias fix): proves the actual objective -- the system can select non-1X2
// markets whenever Bet365 itself genuinely quotes a complete set of selections for them, using
// the same Bet365-mandatory rule match_winner already had. Nothing here relaxes that rule; it
// only stops discarding markets that already met it.
test('accepts a real double_chance consensus once Bet365 itself is genuinely complete',()=>{
  const complete=['home_or_draw','away_or_draw','home_or_away'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'double_chance',selection,decimalOdd:1.3,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'double_chance',selection,decimalOdd:1.32,timestamp:fresh},
    {bookmaker:'Pinnacle',market:'double_chance',selection,decimalOdd:1.31,timestamp:fresh}
  ]);
  const consensus=governedConsensusMarket(mergeConsensusOdds([],complete));
  assert.equal(consensus.market,'double_chance');
  // A missing PEER selection is irrelevant -- Bet365's own three selections are still complete.
  const peerIncomplete=complete.filter(row=>!(row.bookmaker==='Pinnacle'&&row.selection==='home_or_away'));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],peerIncomplete)).market,'double_chance');
  // A missing BET365 selection is what actually breaks consensus now.
  const bet365Incomplete=complete.filter(row=>!(row.bookmaker==='Bet365'&&row.selection==='home_or_away'));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],bet365Incomplete)),null);
});

// The remaining safety property under Bet365-only pricing: a line-bearing family must be
// anchored on the EXACT line Bet365 itself quotes, and Bet365 must be complete on that exact
// line -- never a fabricated or default line, and never a peer's line (peers no longer survive
// normalization/merge at all, so they can neither help nor hurt this decision).
test('asian_handicap consensus is anchored on the exact line Bet365 itself quotes and requires Bet365 to be complete on it',()=>{
  const incompleteOnBet365Line=[{bookmaker:'Bet365',market:'asian_handicap',selection:'home',line:-0.5,decimalOdd:1.9,timestamp:fresh}];
  // Peer rows on any line (same or different) are discarded entirely and cannot contribute.
  const peerNoise=['home','away'].map(selection=>({bookmaker:'Pinnacle',market:'asian_handicap',selection,line:-0.5,decimalOdd:2.05,timestamp:fresh}));
  const insufficient=governedConsensusMarket(mergeConsensusOdds([],[...incompleteOnBet365Line,...peerNoise]));
  assert.equal(insufficient,null,'Bet365 alone is missing the away selection on -0.5, so no consensus forms even though peers quote both selections');
  // Once Bet365 itself genuinely quotes both selections on -0.5, consensus forms on that exact line.
  const completeOnBet365Line=['home','away'].map(selection=>({bookmaker:'Bet365',market:'asian_handicap',selection,line:-0.5,decimalOdd:1.9,timestamp:fresh}));
  const accepted=governedConsensusMarket(mergeConsensusOdds([],[...completeOnBet365Line,...peerNoise]));
  assert.equal(accepted.market,'asian_handicap');
  assert.equal(accepted.line,-0.5);
});

test('draw_no_bet and total_corners also produce valid canonical quotes eligible for real consensus',()=>{
  const drawNoBet=['home','away'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'draw_no_bet',selection,decimalOdd:1.75,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'draw_no_bet',selection,decimalOdd:1.77,timestamp:fresh},
    {bookmaker:'Pinnacle',market:'draw_no_bet',selection,decimalOdd:1.76,timestamp:fresh}
  ]);
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],drawNoBet)).market,'draw_no_bet');
  const corners=['over','under'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'total_corners',selection,line:9.5,decimalOdd:1.9,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'total_corners',selection,line:9.5,decimalOdd:1.92,timestamp:fresh},
    {bookmaker:'Pinnacle',market:'total_corners',selection,line:9.5,decimalOdd:1.88,timestamp:fresh}
  ]);
  const cornersConsensus=governedConsensusMarket(mergeConsensusOdds([],corners));
  assert.equal(cornersConsensus.market,'total_corners');
  assert.equal(cornersConsensus.line,9.5);
});

// 2026-09-12 (real production evidence, issue #837): total_goals at any real Bet365-quoted line
// other than 2.5 now reaches real consensus exactly like every other variable-line family --
// it previously could never survive pipelineCanonicalQuote() at all, so a genuine, complete
// Bet365 quote at (say) 3.5 total goals was silently discarded before ever being evaluated.
test('total_goals at a non-2.5 real Bet365 line reaches consensus, anchored on that exact line',()=>{
  const goals35=['over','under'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'total_goals',selection,line:3.5,decimalOdd:1.85,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'total_goals',selection,line:3.5,decimalOdd:1.87,timestamp:fresh}
  ]);
  const consensus=governedConsensusMarket(mergeConsensusOdds([],goals35));
  assert.equal(consensus.market,'total_goals');
  assert.equal(consensus.line,3.5);
  // Bet365 missing one of its own selections on this line still fails closed.
  const bet365Incomplete=goals35.filter(row=>!(row.bookmaker==='Bet365'&&row.selection==='under'));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],bet365Incomplete)),null);
  // A Bet365 quote complete on 3.5 must never be conflated with a different real line (1.5) --
  // each line is a distinct market, per LINE_GROUPED_MARKETS.
  const onlyOnDifferentLine=['over','under'].map(selection=>({bookmaker:'Bet365',market:'total_goals',selection,line:1.5,decimalOdd:1.6,timestamp:fresh}));
  assert.equal(completeBookmakersForMarket(mergeConsensusOdds([],onlyOnDifferentLine),'total_goals',3.5).size,0);
  // The historical fixed-2.5 mapping is completely unaffected by total_goals now also being a
  // LINE_GROUPED_MARKETS entry -- it still becomes total_goals_over_2_5, never plain total_goals.
  const goals25=['over','under'].map(selection=>({bookmaker:'Bet365',market:'total_goals',selection,line:2.5,decimalOdd:1.9,timestamp:fresh}));
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],goals25)).market,'total_goals_over_2_5');
});

// 2026-09-12 (explicit CEO request: "asegúrate que el prematch cubre todo lo que hay, tiros,
// córners, tarjetas y todas las variables de cada evento") -- widened GOVERNED_PREMATCH_MARKETS
// from a small hand-duplicated subset to every family prematch-market-taxonomy.js's own
// AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES considers real and deliverable. Non-team-scoped,
// line-bearing families (shots) work exactly like the already-proven total_corners/total_cards.
test('total_shots and shots_on_target (real shot-volume markets) reach consensus like any other line-grouped family',()=>{
  const shots=['over','under'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'total_shots',selection,line:22.5,decimalOdd:1.9,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'total_shots',selection,line:22.5,decimalOdd:1.88,timestamp:fresh}
  ]);
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],shots)).market,'total_shots');
  const onTarget=['over','under'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'shots_on_target',selection,line:8.5,decimalOdd:1.95,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'shots_on_target',selection,line:8.5,decimalOdd:1.9,timestamp:fresh}
  ]);
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],onTarget)).market,'shots_on_target');
});

// A no-line, team-scoped family: yes/no anchored on a specific team.
test('clean_sheet and win_to_nil are anchored on the exact team Bet365 quotes them for, never conflated with the other team',()=>{
  const homeCleanSheet=[
    {bookmaker:'Bet365',market:'clean_sheet',selection:'yes',team:'home',decimalOdd:2.5,timestamp:fresh},
    {bookmaker:'Bet365',market:'clean_sheet',selection:'no',team:'home',decimalOdd:1.5,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'clean_sheet',selection:'yes',team:'home',decimalOdd:2.55,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'clean_sheet',selection:'no',team:'home',decimalOdd:1.48,timestamp:fresh},
    // Away side: Bet365 only ever quotes "yes" -- genuinely incomplete, must never borrow "no" from home.
    {bookmaker:'Bet365',market:'clean_sheet',selection:'yes',team:'away',decimalOdd:3.0,timestamp:fresh}
  ];
  const merged=mergeConsensusOdds([],homeCleanSheet);
  const homeConsensus=completeBookmakersForMarket(merged,'clean_sheet',null,'home');
  assert.equal(homeConsensus.has('bet365'),true);
  const awayConsensus=completeBookmakersForMarket(merged,'clean_sheet',null,'away');
  assert.equal(awayConsensus.has('bet365'),false,'away clean_sheet is genuinely incomplete and must not inherit the home side\'s "no" selection');
  const winToNil=['yes','no'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'win_to_nil',selection,team:'away',decimalOdd:2.0,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'win_to_nil',selection,team:'away',decimalOdd:2.02,timestamp:fresh}
  ]);
  const winToNilConsensus=governedConsensusMarket(mergeConsensusOdds([],winToNil));
  assert.equal(winToNilConsensus.market,'win_to_nil');
  assert.equal(winToNilConsensus.team,'away');
});

// A team-scoped family that ALSO carries a line -- the hardest real case: home and away can
// genuinely be quoted at different lines, and neither must ever be treated as complete using
// the other side's selections or line.
test('team_corners requires Bet365 complete on the exact team AND exact line, home and away never conflated',()=>{
  const rows=[
    ...['over','under'].map(selection=>({bookmaker:'Bet365',market:'team_corners',selection,team:'home',line:5.5,decimalOdd:1.9,timestamp:fresh})),
    ...['over','under'].map(selection=>({bookmaker:'Winamax FR',market:'team_corners',selection,team:'home',line:5.5,decimalOdd:1.88,timestamp:fresh})),
    // Away: Bet365 only quotes "over" at a DIFFERENT line (4.5) -- genuinely incomplete.
    {bookmaker:'Bet365',market:'team_corners',selection:'over',team:'away',line:4.5,decimalOdd:2.1,timestamp:fresh}
  ];
  const merged=mergeConsensusOdds([],rows);
  const consensus=governedConsensusMarket(merged);
  assert.equal(consensus.market,'team_corners');
  assert.equal(consensus.team,'home');
  assert.equal(consensus.line,5.5);
  assert.equal(completeBookmakersForMarket(merged,'team_corners',4.5,'away').has('bet365'),false);
  assert.equal(completeBookmakersForMarket(merged,'team_corners',5.5,'away').has('bet365'),false,'away must never borrow the home side\'s line or selections');
});

test('team_cards mirrors team_corners exact team+line anchoring',()=>{
  const rows=['over','under'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'team_cards',selection,team:'away',line:2.5,decimalOdd:1.85,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'team_cards',selection,team:'away',line:2.5,decimalOdd:1.82,timestamp:fresh}
  ]);
  const consensus=governedConsensusMarket(mergeConsensusOdds([],rows));
  assert.equal(consensus.market,'team_cards');
  assert.equal(consensus.team,'away');
  assert.equal(consensus.line,2.5);
});

// 3-way, no-line families (corner_winner/card_winner) share match_winner's shape.
test('corner_winner and card_winner reach consensus like match_winner once Bet365 is genuinely complete',()=>{
  const cornerWinner=['home','draw','away'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'corner_winner',selection,decimalOdd:2.3,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'corner_winner',selection,decimalOdd:2.35,timestamp:fresh}
  ]);
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],cornerWinner)).market,'corner_winner');
  const cardWinner=['home','draw','away'].flatMap(selection=>[
    {bookmaker:'Bet365',market:'card_winner',selection,decimalOdd:2.4,timestamp:fresh},
    {bookmaker:'Winamax FR',market:'card_winner',selection,decimalOdd:2.42,timestamp:fresh}
  ]);
  assert.equal(governedConsensusMarket(mergeConsensusOdds([],cardWinner)).market,'card_winner');
});

// A quote for a team-scoped family with no resolved team can never be identified as a specific
// real market -- must fail closed, never guess which side it was about.
test('a team-scoped quote with no resolved team is rejected outright, never guessed',()=>{
  const unresolved=pipelineCanonicalQuote({market:'team_corners',selection:'over',line:5.5,decimalOdd:1.9});
  assert.equal(unresolved,null);
  const resolved=pipelineCanonicalQuote({market:'team_corners',selection:'over',line:5.5,team:'home',decimalOdd:1.9});
  assert.equal(resolved.market,'team_corners');
  assert.equal(resolved.team,'home');
});

test('selected-account recovery accepts complete BTTS consensus without spending API-Football quota',async()=>{
  let apiFootballCalls=0;
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365','Winamax FR','Pinnacle']});
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds'))return response({updatedAt:fresh,bookmakers:{Bet365:btts(1.75,1.95),'Winamax FR':btts(1.77,1.93),Pinnacle:btts(1.76,1.94)}});
    if(parsed.hostname==='v3.football.api-sports.io')apiFootballCalls++;
    throw new Error(`unexpected_request:${url}`);
  };
  const result=await fetchSelectedBookmakerConsensus(adapter,{BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,nowMs,[{id:'event-1',startsAt:'2026-07-23T01:30:00.000Z',homeTeam:'Home',awayTeam:'Away',odds:[]}],['Bet365','Winamax FR','Pinnacle']);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].consensusMarket,'both_teams_to_score');
  assert.equal(result.discovery.acceptedMarket,'both_teams_to_score');
  assert.equal(result.discovery.apiFootballThirdSourceAttempts,0);
  assert.equal(apiFootballCalls,0);
});
