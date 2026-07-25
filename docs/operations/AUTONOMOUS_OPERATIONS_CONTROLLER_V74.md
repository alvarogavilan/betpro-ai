# Autonomous Operations Controller v74

## Objective

Keep BetPro AI moving without waiting for manual screenshots or chat context. The controller turns the sanitized Cloudflare production audit into one current, actionable GitHub work item.

## Runtime ownership

Cloudflare remains the sole recurring executor of provider calls and governed pick cycles. GitHub Actions does not call The Odds API, API-Football, Odds-API.io, Bet365 endpoints, Telegram, X, betting services or payment services.

## Cadence

The controller runs:

- after every push to `main`;
- at minutes 7, 22, 37 and 52 of every hour;
- manually through `workflow_dispatch`.

## Autonomous outputs

Each run:

1. reads `/live/production-audit`;
2. verifies that the response is sanitized and read-only;
3. classifies the nearest blocker;
4. updates issue `#254` with the current production truth;
5. creates or updates exactly one open issue named `Autonomous next action: first real pick`;
6. uploads the complete sanitized evidence for 30 days;
7. fails visibly when current production truth cannot be read.

## Blocker priority

1. Pick ready for human review.
2. Private Telegram review delivery or receipt.
3. Bet365 or exact market identity.
4. Provider or LIVE statistics.
5. Historical, sporting or market evidence join.
6. Probability or Value.
7. Committee veto.
8. Observability.
9. Unclassified current blocker.

## Safety invariants

The controller cannot relax or bypass:

- Bet365 verification;
- exact fixture, market, selection and line identity;
- LIVE statistics;
- historical, sporting and market evidence;
- probability and positive Value;
- committee vetoes;
- human review;
- Shadow Ledger traceability.

Automatic betting and payments remain disabled.

## Definition of success

The controller is working when issue `#254` and the single next-action issue are refreshed from the current Cloudflare runtime without manual intervention. The business milestone remains a real candidate in `PENDING_HUMAN_REVIEW`, followed by a verified private Telegram receipt and explicit human approval.
