# Bet365 preflight rate-limit policy

The production preflight is a quota-saving diagnostic, not the final pick gate.

- A confirmed Bet365 response opens the pipeline normally.
- HTTP 401, 403, missing configuration and non-rate-limit failures remain hard blockers.
- HTTP 429 and an active provider cooldown may defer capability confirmation to the governed pipeline.
- A deferred preflight never claims that Bet365 returned a quote.
- The downstream pipeline must still attach a fresh Bet365 quote within the normal freshness rules before probability, Value, committee approval or human review.
- Deferral never enables publication, Telegram fanout, X, betting or payments.
- No repeated preflight retries are allowed during a rate-limit incident.

This prevents the diagnostic probe from consuming the quota needed by the actual Bet365-first decision path while preserving every existing safety and evidence requirement.