# BetPro AI — Combination Pick Policy

Updated: 2026-07-20

## Purpose

Combination picks complement single prematch and LIVE picks. They are a separate governed product type and never replace the single-pick lanes.

## Initial operational scope

- Football only.
- Two to four legs.
- Every leg must already exist as an immutable Shadow Ledger pick record.
- Every leg must have a verified Bet365 quote.
- Every leg must have committee approval, sporting thesis and the required historical, sporting and market evidence inherited from its source record.
- Prematch legs remain limited to the existing 24-hour window.
- LIVE legs retain the existing live-statistics requirement.
- Legs from the same fixture are rejected in the initial version to avoid hidden correlation and misleading combined probability.

## Lifecycle

1. Eligible single-pick records are selected.
2. The protected combination endpoint validates every source record.
3. Combined decimal odds are calculated from the verified leg odds.
4. The combination is persisted as `COMBINATION_PENDING_HUMAN_REVIEW`.
5. A separate immutable human decision is required before any future delivery capability.
6. Settlement and CLV must be tracked per leg and for the combination before performance claims.

## Safety boundaries

- No automatic approval.
- No automatic publication.
- No automatic betting.
- Payments remain disabled.
- A failed, missing or unverified leg blocks the entire combination.
- Correlated same-fixture legs require a future dedicated correlation model and explicit governance before they can be considered.

## API foundation

`POST /api/admin/picks/combinations`

Protected by `BETPRO_ADMIN_TOKEN`. The request accepts `recordIds` containing two to four eligible Shadow Ledger record IDs. The created combination is stored under `betpro:shadow:combinations:<combinationId>` and the latest pointer under `betpro:shadow:combinations:latest`.

This foundation creates reviewable combination records only. It performs no external effects.
