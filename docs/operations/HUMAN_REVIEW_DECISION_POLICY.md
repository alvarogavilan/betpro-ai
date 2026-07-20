# Human review decision policy

## Purpose

A real candidate in `SHADOW_PENDING_HUMAN_REVIEW` must receive an explicit, attributable and durable human decision before it can leave the review state.

## Required decision evidence

Every decision requires:

- the immutable Shadow Ledger record ID;
- `APPROVE` or `REJECT`;
- a named reviewer;
- a non-empty reason;
- an ISO timestamp.

The first valid decision is stored under `betpro:shadow:human-review:<recordId>`. A repeated identical decision is idempotent. A contradictory overwrite is rejected.

## State transitions

- `SHADOW_PENDING_HUMAN_REVIEW` + `APPROVE` → `SHADOW_APPROVED`
- `SHADOW_PENDING_HUMAN_REVIEW` + `REJECT` → `SHADOW_REJECTED`

The original observation, odds, evidence and creation time are not rewritten. The decision is appended to the audit trail.

## External effects

Applying a human-review decision performs no public Telegram publication, X publication, betting or payment action. Those effects remain separate, explicitly controlled operations.

## Safety invariants

- Bet365 verification remains mandatory upstream.
- Committee approval and vetoes remain upstream requirements.
- Human review cannot be inferred from a Telegram delivery.
- A record that is no longer pending cannot be decided again.
- Missing KV persistence fails closed.
