# API-Football quota cooldown design

Status: implementation contract

## Problem

API-Football can return a request-limit error inside an HTTP 200 response without quota headers or `retry-after`. The verified-live watcher currently performs a bounded 65-second retry, but scheduled runs continue attempting the same exhausted credential.

## Required behavior

- Persist a credential-scoped cooldown only after a confirmed API-Football rate-limit response.
- Do not classify authentication, malformed payloads or ordinary provider errors as quota exhaustion.
- During the cooldown, avoid upstream API-Football calls and avoid the bounded 65-second retry.
- Reuse a recent safe scan snapshot when one exists; never convert stale statistics into a publishable pick.
- Otherwise return zero fixtures with an explicit `API_FOOTBALL_COOLDOWN_ACTIVE` blocker and expiry diagnostics.
- Expire automatically and probe the provider again after the bounded cooldown.
- Keep Bet365, live-statistics, evidence, committee and human-review gates unchanged.

## Safety

No cached or stale event may reach `PENDING_HUMAN_REVIEW` unless all existing freshness, Bet365, evidence and committee requirements pass. Telegram, X, payments and betting remain disabled.
