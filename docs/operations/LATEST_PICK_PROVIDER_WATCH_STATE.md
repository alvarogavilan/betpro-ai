# Latest Pick, Provider and Watcher State

Updated: 2026-07-20

## Confirmed first real shadow pick

The first real production-safe prematch candidate already reached `PENDING_HUMAN_REVIEW` and was persisted in the immutable Shadow Ledger.

- Event: Londrina vs Botafogo.
- Competition: Brazil Série B.
- Selection: Londrina match winner.
- Bet365 reference: 3.00.
- Best observed quote: 3.25 Matchbook.
- Committee: approved with no veto.
- Shadow state: `SHADOW_PENDING_HUMAN_REVIEW`.
- External effects executed: false.
- Human approval remains mandatory.

## Existing protected controls

The repository already contains:

- immutable human-review decisions for shadow picks;
- authenticated approve/reject review APIs;
- auditable rejection and settlement actions;
- closing-odds and CLV settlement support;
- mandatory human review for prematch and LIVE candidates;
- fail-closed publication and automatic-betting controls.

These capabilities must be verified before adding replacements. Do not duplicate them.

## Prematch provider state

PR #429 propagates `odds_api_io_http_429` from Bet365 catalog, consensus and seed paths into provider health.

PR #430 adds regression coverage for the Bet365 catalog rate-limit path.

Production run `29750381727` confirmed the corrected classification:

- stage: `BET365_PROVIDER_GATE`;
- blocker: `BET365_PROVIDER_CAPABILITY_REQUIRED`;
- provider incident: `RATE_LIMITED`;
- HTTP status: `429`;
- operator action: verify provider quota or wait for reset.

This is an external provider-capability blocker. Do not weaken Bet365 requirements or fabricate opportunities.

## LIVE watcher state

Issue #254 currently exposes an older watcher run and must not be treated as current production evidence until a fresh run is published.

PR #431 refreshed the verified-live runtime revision to trigger a protected watcher execution without changing thresholds, evidence gates, committee behavior, human review or external effects.

A stale watcher issue is an observability problem, not proof that no current fixtures or Bet365 overlaps exist.

## Immediate operating order

1. Keep the confirmed shadow pick pending until an explicit protected human decision.
2. Verify the existing review API and immutable audit record before changing review code.
3. Record closing odds, CLV and result only through the existing settlement path and never mutate the original observation.
4. Continue searching for repeatable real candidates.
5. Treat Odds-API.io 429 as provider capability failure and respect cooldown/quota recovery.
6. Treat stale watcher issues as stale evidence; inspect fresh runs or artifacts before changing market logic.
7. Keep Bet365 mandatory, LIVE statistics mandatory, committee vetoes real, dry-run enabled and all automatic external effects disabled.
