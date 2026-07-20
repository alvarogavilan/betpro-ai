# Matched Bet365 fixture fast recheck

## Objective

Reduce the time between a verified Bet365 live-event match and the next professional candidate evaluation without lowering any quality or safety gate.

## Proposed bounded behavior

- Keep the normal verified-live watcher cadence at 15 minutes.
- When a scan has at least one Bet365-matched fixture, no verified candidate, and no provider rate-limit signal, perform one additional scan inside the same workflow run after a short bounded delay.
- Never retry when API-Football or the market provider reports rate limiting.
- Never change Bet365 verification, live-statistics, evidence, committee, expected-value, momentum, human-review, dry-run, publication, betting or payment rules.
- Record whether the fast recheck ran and retain both raw scans as workflow artifacts.

## Acceptance evidence

- A matched fixture can receive one fresh evaluation before the next 15-minute scheduled run.
- At most two scans occur per workflow run.
- Provider cooldown and rate-limit handling remain fail-closed.
- Telegram public, X, betting and payments remain disabled.
- Private Telegram is used only for candidates that reach pending human review.
