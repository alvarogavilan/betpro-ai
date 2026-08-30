# BetPro AI — Video Intelligence cycle 2026-08-30 / 03

## Production truth checked first

- `main` at research start: `4692a47d348bfc3735bd44ddfb9178fc42fc3b39`.
- Cloudflare build/check for that SHA: successful; the repository remains in the LIVE recovery lane with Bet365 mandatory and no current pick claimed by this research cycle.
- The last unresolved LIVE stage remains provider-constrained Bet365 catalog/payload acquisition before statistics, market signals and governed candidate evaluation.

## Discovery and evidence gate

Public/legal video and conference material was reviewed only as discovery input around thundering-herd avoidance, football xG/shot quality, proper scoring rules and LIVE market movement. Generic retry/backoff and single-flight ideas remain either already implemented or unproven as the dominant current cause.

The actionable P0 survived only after independent corroboration from current Odds-API.io documentation.

## P0 finding — Bet365-filtered LIVE event discovery first

Authoritative Odds-API.io guidance recommends using the `bookmaker` filter on the events endpoint when only events available from a specific bookmaker matter. The current API reference supports `sport`, `status` and `bookmaker` together on `/v3/events`.

Repository verification found that BetPro still queried the unfiltered `/v3/events/live?sport=football` endpoint first, then only if no useful match was found queried `/v3/events?...&status=live&bookmaker=Bet365`. Because Bet365 is a hard requirement, the first call could consume quota or trigger a 429 before the provider request most relevant to the governed lane was attempted.

### Hypothesis

On a cold LIVE cycle without a usable matching catalog cache, querying `/v3/events?status=live&bookmaker=Bet365` first will:

1. remove one non-directed catalog request from the normal happy path;
2. avoid letting an unfiltered catalog 429 pre-empt Bet365-directed discovery;
3. reduce irrelevant events before conservative fixture matching;
4. reach the already-deployed multi-event odds batching stage with less provider pressure.

### Implementation

PR #1239 makes the Bet365-filtered events query the primary LIVE catalog request and preserves the existing participant-based conservative recovery when the filtered catalog still cannot match a fixture.

A focused regression asserts that the normal path makes exactly one catalog request, targets `/v3/events` with `sport=football`, `status=live`, `bookmaker=Bet365`, and does not call `/v3/events/live`.

Cloudflare independently compiled/deployed the PR preview successfully before promotion.

## Safety boundary

Unchanged:

- Bet365 mandatory;
- minimum 3 valid bookmakers;
- quote freshness <=900 seconds;
- exact fixture/market/selection/line identity;
- positive Value;
- historical/sporting/market evidence;
- committee vetoes;
- Shadow Ledger;
- human review;
- no automatic betting or payments.

## Promotion gate

This remains a `PRODUCTION_CANDIDATE` until a real post-deploy LIVE cycle confirms the Bet365-filtered catalog path executes and either reduces catalog request count or advances the funnel. No `PENDING_HUMAN_REVIEW` is claimed by this cycle.

## Downstream-only findings

xG/shot-quality features, XG+ pre-shot opportunity, red-card/substitution state, Brier/log-loss calibration and short-horizon price movement remain frozen experiments only. None may delay P0 provider recovery or change production without OOS/prospective validation.
