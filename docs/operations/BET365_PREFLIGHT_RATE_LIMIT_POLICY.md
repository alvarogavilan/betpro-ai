# Bet365 preflight and quote-verification policy

The production preflight validates authorization and provider configuration. It is not the final Bet365 quote gate and performs zero upstream provider requests by default.

- The governed readiness pipeline owns the single production attempt to obtain and validate the real Bet365 quote.
- A candidate cannot reach probability, Value, committee approval, Shadow Ledger or Telegram review without a fresh Bet365 quote.
- The normal 15-minute quote-freshness rule and three-bookmaker consensus remain unchanged.
- Provider configuration is never represented as a confirmed quote: `keyAccepted` and `bet365Returned` remain unknown at the lightweight gate.
- An active rate-limit cooldown is reported but does not cause an additional diagnostic request before the pipeline.
- A network capability probe remains available only through an explicit `deepProbe` request for operator diagnostics.
- Deep probes still obey authentication, cooldowns, retries and plan-denial handling.
- Missing configuration and unauthorized requests remain hard blockers.
- The lightweight gate never enables publication, Telegram fanout, X, betting or payments.

This separation prevents diagnostic calls from consuming the quota required by the actual Bet365-first decision path while preserving every evidence, freshness, committee and human-review requirement.
