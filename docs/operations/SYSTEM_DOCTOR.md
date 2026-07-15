# BetPro System Doctor

## Mission

Detect, classify and safely recover from repeatable operational failures without weakening Bet365, live-statistics, thesis, committee or human-review requirements.

## Automatic actions allowed

- Bounded retries with exponential backoff.
- Safe-cache fallback only after freshness validation.
- Provider quarantine when credentials or contracts fail.
- Diagnostic evidence generation.
- Incident creation and escalation.
- Synthetic health checks for KV, API-Football, Bet365, context and the protected pick pipeline.

## Prohibited actions

- Inventing or changing credentials.
- Replacing Bet365.
- Using stale data as fresh.
- Relaxing committee vetoes.
- Disabling human review.
- Publishing, sending Telegram, placing bets or processing payments.

## Failure classes

- Recoverable: timeout, rate limit, temporary outage, safe stale-cache condition.
- Critical: missing/rejected credential, invalid provider contract, missing Bet365, missing live statistics.
- Unknown: fail closed and open an incident.

## Definition of healthy

All critical synthetic checks pass, no required provider is quarantined, readiness is green, and external effects remain disabled.
