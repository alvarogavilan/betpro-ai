const test = require('node:test');
const assert = require('node:assert/strict');

const { enrichWithBet365, scoreEventFromEvidence, preselectEventsByHistoricalModel, selectPriorityAndExplorationCandidates, MAX_PRESELECTION_EVIDENCE_CANDIDATES } = require('../src/ingestion/feed-pipeline');

function decisiveRows() {
  const kickoff = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const rows = [];
  for (const bookmaker of ['Peer One', 'Peer Two']) {
    for (const [selection, odd] of [['home', 2.2], ['draw', 3.2], ['away', 3.4]]) {
      rows.push({
        opportunityId: `${bookmaker}-${selection}`,
        eventId: 'evt-api-football-recovery',
        homeTeam: 'Alpha FC',
        awayTeam: 'Beta FC',
        kickoff,
        startTime: kickoff,
        market: 'match_winner',
        family: 'match_winner',
        period: 'full_match',
        selection,
        bookmaker,
        provider: bookmaker,
        odd,
        currentOdd: odd,
        entryOdd: odd,
        quoteTimestamp: new Date().toISOString(),
        radarState: 'ANALYZE',
        ruleStatus: 'PASSED'
      });
    }
  }
  return rows;
}

function nonDecisiveRows() {
  return decisiveRows().filter(row => row.bookmaker === 'Peer One');
}

function withFreshBet365References(rows) {
  const quoteTimestamp = new Date().toISOString();
  return rows.map(row => ({
    ...row,
    bet365Reference: {
      eventId: row.eventId,
      bookmaker: 'Bet365',
      market: row.market,
      family: row.family,
      period: row.period,
      line: null,
      team: null,
      player: null,
      selection: row.selection,
      decimalOdd: row.odd,
      quoteTimestamp,
      source: 'test_fresh_reference'
    }
  }));
}

test('API-Football selected PREMATCH enters governed Bet365 recovery for decisive missing-Bet365 consensus', async () => {
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: decisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, true);
  assert.equal(result.metrics.joined, 0);
  assert.equal(result.accepted.some(row => row.bet365Reference), false);
  assert.equal(subStages.some(stage => stage.name === 'bet365CandidatesFiltered'), true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
  assert.equal(result.metrics.diagnostics.fallback, 'odds_api_io_not_configured');
});

test('API-Football selected PREMATCH reuses fresh Bet365 references without remote recovery', async () => {
  let fetchCalls = 0;
  const rows = withFreshBet365References(decisiveRows());
  const result = await enrichWithBet365({
    accepted: rows,
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { fetchCalls += 1; throw new Error('must not be called'); }
  });

  assert.equal(fetchCalls, 0);
  assert.equal(result.metrics.requested, false);
  assert.equal(result.metrics.unmatched, 0);
  assert.equal(result.metrics.diagnostics.source, 'inline_provider_quote');
  assert.equal(result.metrics.diagnostics.remoteRequestAvoided, true);
  assert.equal(result.accepted.every(row => row.bet365Reference?.bookmaker === 'Bet365'), true);
});

test('API-Football selected PREMATCH attempts Bet365 recovery without requiring peer-bookmaker depth', async () => {
  let fetchCalls = 0;
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: nonDecisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'api-football',
    fetchImpl: async () => { fetchCalls += 1; throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(fetchCalls, 0, 'missing credentials stop before network, but must not suppress Bet365 recovery admission');
  assert.equal(result.metrics.requested, true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
  assert.equal(result.metrics.diagnostics.apiFootball.skippedNoBet365Potential, 0);
  assert.equal(result.metrics.diagnostics.fallback, 'odds_api_io_not_configured');
  assert.equal(result.accepted.some(row => row.bet365Reference), false);
});

test('unknown remote provider remains outside Bet365 recovery admission', async () => {
  const subStages = [];
  const rows = decisiveRows();
  const result = await enrichWithBet365({
    accepted: rows,
    env: {},
    source: 'remote',
    selectedProvider: 'unknown-provider',
    fetchImpl: async () => { throw new Error('must not be called'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, false);
  assert.equal(result.accepted, rows);
  assert.deepEqual(subStages, []);
});

test('The Odds API selected PREMATCH retains existing Bet365 recovery admission', async () => {
  const subStages = [];
  const result = await enrichWithBet365({
    accepted: decisiveRows(),
    env: {},
    source: 'remote',
    selectedProvider: 'the-odds-api',
    fetchImpl: async () => { throw new Error('no provider credentials in regression'); },
    onSubStage: async (name, detail) => subStages.push({ name, detail })
  });

  assert.equal(result.metrics.requested, true);
  assert.equal(subStages.some(stage => stage.name === 'apiFootballBet365LookupStarting'), true);
});

// 2026-09-09 (P0, real production evidence): a real stage-progress snapshot showed
// totalRecoveryEvents:146 with only 8 ever selected and 138 permanently deferred every single
// cycle, because selection was a fixed, non-rotating sort -- the same top-N "most markets" events
// would win forever while the rest could never earn a turn. These prove the fix: the SAME real,
// bounded per-cycle budget (recoveryEventLimit) now rotates which window of the real priority
// ordering gets attempted, using a persisted KV cursor, so a second real cycle picks a genuinely
// different set instead of repeating the first.
class MemoryKV {
  constructor() { this.map = new Map(); }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
}
function manyDistinctUncoveredRows(count) {
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const kickoff = new Date(Date.now() + (60 + index) * 60 * 1000).toISOString();
    rows.push({
      opportunityId: `evt-${index}-home`,
      eventId: `evt-${index}`,
      homeTeam: `Home ${index}`,
      awayTeam: `Away ${index}`,
      kickoff,
      startTime: kickoff,
      market: 'match_winner',
      family: 'match_winner',
      period: 'full_match',
      selection: 'home',
      bookmaker: 'Peer One',
      provider: 'Peer One',
      odd: 2.1,
      currentOdd: 2.1,
      entryOdd: 2.1,
      quoteTimestamp: new Date().toISOString(),
      radarState: 'ANALYZE',
      ruleStatus: 'PASSED'
    });
  }
  return rows;
}

test('Bet365 recovery selection rotates across real cycles instead of repeating the same events forever', async () => {
  const kv = new MemoryKV();
  const env = { LIVE_KV: kv };
  const rows = manyDistinctUncoveredRows(20);

  const first = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });
  const second = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });

  const firstDiag = first.metrics.diagnostics, secondDiag = second.metrics.diagnostics;
  assert.equal(firstDiag.totalRecoveryEvents, 20);
  assert.equal(firstDiag.selectedRecoveryEvents, 8);
  assert.equal(firstDiag.deferredRecoveryEvents, 12);
  // 2026-09-10 (CTO review on #1448): with no historical evidence configured every event ties on
  // a neutral score, so the majority "priority" slots (6 of 8, EXPLORATION_SHARE=0.25 rounded)
  // resolve to the SAME stable tiebreak every cycle -- only the minority "exploration" slots (2 of
  // 8) rotate across the full pool, so the cursor now advances by that exploration count, not the
  // whole per-cycle budget.
  assert.equal(secondDiag.recoveryRotationCursor, firstDiag.recoveryRotationCursor + 2, 'cursor must advance by the exploration-only share of the per-cycle budget');

  const firstIds = new Set(firstDiag.selectedRecoveryEventIdsSample);
  const secondIds = new Set(secondDiag.selectedRecoveryEventIdsSample);
  assert.equal(firstIds.size, 8);
  assert.equal(secondIds.size, 8);
  const overlap = [...firstIds].filter(id => secondIds.has(id));
  assert.ok(overlap.length < 8, `second real cycle must not select the exact same 8 events as the first (overlap=${overlap.length})`);

  // Given 20 real candidates and an 8-per-cycle budget, a third real cycle's rotation must reach
  // into events the first two cycles never touched at all -- proving no candidate is permanently
  // deferred, only bounded per cycle.
  const third = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });
  const thirdIds = new Set(third.metrics.diagnostics.selectedRecoveryEventIdsSample);
  const everTouched = new Set([...firstIds, ...secondIds, ...thirdIds]);
  assert.ok(everTouched.size > 8, `three real cycles must collectively cover more than one cycle's own budget (covered=${everTouched.size})`);

  // 2026-09-10 (CTO review on #1448, the exact fairness gap flagged): even with a STABLE score tie
  // that permanently locks the same 6 events into the priority slots, enough real cycles of the
  // 2-per-cycle exploration rotation must eventually reach every one of the 14 remaining events --
  // proving no candidate is starved forever just because scores never change.
  const seen = new Set([...firstIds, ...secondIds, ...thirdIds]);
  let cycles = 3;
  while (seen.size < 20 && cycles < 20) {
    const next = await enrichWithBet365({ accepted: rows, env, source: 'remote', selectedProvider: 'the-odds-api', fetchImpl: async () => { throw new Error('no provider credentials in regression'); } });
    for (const id of next.metrics.diagnostics.selectedRecoveryEventIdsSample) seen.add(id);
    cycles += 1;
  }
  assert.equal(seen.size, 20, `enough real cycles must eventually reach every candidate, even the ones never favored by score (covered=${seen.size} after ${cycles} cycles)`);
});

// Same real bug, same fix pattern, applied to the EARLIER API-Football primary-recovery cap
// (decisiveEventCandidates.slice(0,12)) -- with more than 12 real decisive candidates in a cycle,
// a plain slice would attempt the exact same leading 12 every single cycle forever.
test('API-Football primary recovery candidate selection also rotates across real cycles',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const rows=manyDistinctUncoveredRows(30);
  const first=await enrichWithBet365({accepted:rows,env,source:'remote',selectedProvider:'api-football',fetchImpl:async()=>{throw new Error('no provider credentials in regression');}});
  const second=await enrichWithBet365({accepted:rows,env,source:'remote',selectedProvider:'api-football',fetchImpl:async()=>{throw new Error('no provider credentials in regression');}});
  const firstIds=new Set(first.metrics.diagnostics.apiFootball.decisiveEventCandidateIdsSample);
  const secondIds=new Set(second.metrics.diagnostics.apiFootball.decisiveEventCandidateIdsSample);
  assert.equal(firstIds.size,12);
  assert.equal(secondIds.size,12);
  const overlap=[...firstIds].filter(id=>secondIds.has(id));
  assert.ok(overlap.length<12,`second real cycle must not attempt the exact same 12 candidates as the first (overlap=${overlap.length})`);
});

// 2026-09-10 (P0, CTO directive): the Bet365 clone/mirror plus BetPro's own historical/sporting
// model must act as a PRESELECTION engine -- ranking candidates by real historical signal BEFORE
// any scarce fresh-Bet365-quote recovery slot is spent -- instead of the scarce slots going purely
// to whichever event happens to carry the most raw market rows. These tests prove the real scoring
// function and its wiring into the recovery selection, without needing a live API-Football call.
function lopsidedSportingAnalysis(){
  return{
    homeForm:{matches:10,averageGoalsFor:2.8,averageGoalsAgainst:0.4},
    awayForm:{matches:10,averageGoalsFor:0.3,averageGoalsAgainst:2.5}
  };
}
function lopsidedHistoricalContext(){
  return{headToHead:{matches:4,averageTotalGoals:3.0}};
}

test('scoreEventFromEvidence: no usable historical sample falls back to a neutral, kickoff-aware score',()=>{
  const soonKickoff=new Date(Date.now()+60*60*1000).toISOString();
  const result=scoreEventFromEvidence({eventId:'evt-1',kickoff:soonKickoff,family:'match_winner',selection:'home'});
  assert.equal(result.evidenceAvailable,false);
  assert.ok(result.score>0&&result.score<0.6,`neutral score must stay bounded and low, got ${result.score}`);
});

test('scoreEventFromEvidence: a real lopsided historical matchup scores far higher than a neutral one',()=>{
  const kickoff=new Date(Date.now()+60*60*1000).toISOString();
  const strong=scoreEventFromEvidence({eventId:'evt-strong',kickoff,family:'match_winner',selection:'home',sportingAnalysis:lopsidedSportingAnalysis(),historicalContext:lopsidedHistoricalContext()});
  const neutral=scoreEventFromEvidence({eventId:'evt-weak',kickoff,family:'match_winner',selection:'home'});
  assert.equal(strong.evidenceAvailable,true);
  assert.ok(strong.sampleSize>=20,`expected a real sample size, got ${strong.sampleSize}`);
  assert.ok(strong.score>neutral.score,`a real historical edge (${strong.score}) must outrank a neutral guess (${neutral.score})`);
});

test('preselectEventsByHistoricalModel: fails safe (neutral scores, no crash) when evidence lookup throws',async()=>{
  const rows=[{eventId:'evt-1',kickoff:new Date(Date.now()+60*60*1000).toISOString()},{eventId:'evt-2',kickoff:new Date(Date.now()+90*60*1000).toISOString()}];
  const throwingJoin=async()=>{throw new Error('network_down');};
  const result=await preselectEventsByHistoricalModel({},async()=>{throw new Error('must not be called');},Date.now(),rows,throwingJoin);
  assert.equal(result.evidenceRequested,false);
  assert.equal(result.scoresByEventId.size,2);
  for(const score of result.scoresByEventId.values())assert.equal(score.evidenceAvailable,false);
});

test('odds-api.io recovery slots go to the historically strongest candidate even when it has fewer raw markets than its rivals',async()=>{
  const kv=new MemoryKV();
  const env={LIVE_KV:kv};
  const kickoff=new Date(Date.now()+90*60*1000).toISOString();
  function row(eventId,homeTeam,awayTeam,selection,extra={}){
    return{
      opportunityId:`${eventId}-${selection}`,eventId,homeTeam,awayTeam,kickoff,startTime:kickoff,
      market:'match_winner',family:'match_winner',period:'full_match',selection,
      bookmaker:'Peer One',provider:'Peer One',odd:2.1,currentOdd:2.1,entryOdd:2.1,
      quoteTimestamp:new Date().toISOString(),radarState:'ANALYZE',ruleStatus:'PASSED',...extra
    };
  }
  const strongRow=row('evt-strong','Alpha FC','Beta FC','home',{sportingAnalysis:lopsidedSportingAnalysis(),historicalContext:lopsidedHistoricalContext()});
  const fillerRows=[];
  for(let index=0;index<9;index+=1){
    // Every filler event carries 2 raw market rows (more than evt-strong's 1) and zero historical
    // evidence -- under the OLD raw-market-count sort these 9 fillers would fill all 8 recovery
    // slots and evt-strong (fewer rows) would never be attempted at all.
    fillerRows.push(row(`evt-filler-${index}`,`Filler Home ${index}`,`Filler Away ${index}`,'home'));
    fillerRows.push(row(`evt-filler-${index}`,`Filler Home ${index}`,`Filler Away ${index}`,'draw'));
  }
  const rows=[strongRow,...fillerRows];
  const result=await enrichWithBet365({accepted:rows,env,source:'remote',selectedProvider:'the-odds-api',fetchImpl:async()=>{throw new Error('no provider credentials in regression');}});
  const selected=result.metrics.diagnostics.selectedRecoveryEventIdsSample;
  assert.ok(selected.includes('evt-strong'),`the historically strongest candidate must claim one of the scarce recovery slots even with fewer raw markets, selected=${JSON.stringify(selected)}`);
});

// 2026-09-10 (CTO review on #1448): the priority/exploration split itself, tested directly as a
// pure function -- proves the majority share always reflects the current ranking while the
// minority share rotates the full pool excluding whatever the priority share already claimed.
test('selectPriorityAndExplorationCandidates: majority follows the ranking, minority rotates the untouched remainder',()=>{
  const pool=Array.from({length:10},(_,index)=>({eventId:`evt-${index}`}));
  const ranked=[...pool].reverse(); // evt-9 is the top-ranked candidate, evt-0 the lowest
  const capacity=4;
  const first=selectPriorityAndExplorationCandidates(pool,ranked,0,capacity);
  assert.equal(first.priorityCount,3,'75% of a 4-slot capacity rounds to 3 priority slots');
  assert.equal(first.explorationCount,1,'the remaining 25% is 1 exploration slot');
  assert.deepEqual(first.selected.slice(0,3).map(item=>item.eventId),['evt-9','evt-8','evt-7'],'priority slots must be the current top-ranked candidates');
  const priorityIds=new Set(first.selected.slice(0,3).map(item=>item.eventId));
  assert.equal(priorityIds.has(first.selected[3].eventId),false,'the exploration slot must not duplicate a priority slot');
  const second=selectPriorityAndExplorationCandidates(pool,ranked,1,capacity);
  assert.notEqual(second.selected[3].eventId,first.selected[3].eventId,'advancing the cursor must move the exploration slot to a different candidate');
});

// 2026-09-10 (CTO review on #1448, "keep it bounded/cache-first and expose request/cache-hit
// counts"): proves the preselection evidence pass never scales past a fixed bound regardless of
// how many candidates are handed to it, and that it surfaces the real evidence-source request and
// cache-hit counts so a real cycle can prove this never becomes a new cost bottleneck.
test('preselectEventsByHistoricalModel: bounded input and real request/cache-hit counts are exposed',async()=>{
  const manyRows=Array.from({length:MAX_PRESELECTION_EVIDENCE_CANDIDATES+40},(_,index)=>({eventId:`evt-${index}`,kickoff:new Date(Date.now()+60*60*1000).toISOString()}));
  let receivedCount=null;
  const fakeJoin=async(rows)=>{receivedCount=rows.length;return{opportunities:rows,metrics:{requested:true,joined:rows.length,requestedEvidenceCalls:rows.length,uniqueEvidenceCalls:rows.length,cacheHits:2,cacheMisses:rows.length-2,uniqueFixtures:rows.length}};};
  const result=await preselectEventsByHistoricalModel({},async()=>{throw new Error('must not be called');},Date.now(),manyRows,fakeJoin);
  assert.ok(receivedCount<=MAX_PRESELECTION_EVIDENCE_CANDIDATES,`the evidence join must never receive more than the bounded cap, received=${receivedCount}`);
  assert.equal(result.evidenceDiagnostics.candidatesConsidered,manyRows.length);
  assert.equal(result.evidenceDiagnostics.candidatesScored,receivedCount);
  assert.equal(result.evidenceDiagnostics.cacheHits,2);
  assert.ok(result.evidenceDiagnostics.uniqueFixtures>0,'real per-fixture request/cache metrics must be surfaced, not silently dropped');
});
