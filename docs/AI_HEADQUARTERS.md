# BetPro AI Headquarters

## Purpose

This directory defines the shared operating protocol for Álvaro (CEO), ChatGPT (CTO) and Claude (Knowledge Director).

GitHub is the only source of truth. Chat conversations are not authoritative project state.

## Roles

### CEO — Álvaro
- Sets business priorities.
- Approves strategic changes.
- Performs mandatory human review of real picks.

### CTO — ChatGPT
- Owns architecture, production, automation, CI/CD, providers, pipeline safety and technical integration.
- Reviews every contribution before merge.
- Keeps the critical path focused on the first real `PENDING_HUMAN_REVIEW` candidate.

### Knowledge Director — Claude
- Designs and expands football knowledge, schemas, documentation, statistics definitions and explanatory templates.
- Must not change decision thresholds, Bet365 requirements, committee vetoes, automatic betting controls or production secrets.
- Delivers small, reviewable proposals.

## Immutable safety rules

- Bet365 evidence remains mandatory.
- Prematch window remains limited to 24 hours.
- Live statistics remain mandatory for LIVE candidates.
- Sporting thesis remains mandatory.
- Committee vetoes remain real.
- Human review remains mandatory.
- Automatic betting, payments, X and Telegram publishing remain disabled unless explicitly and safely enabled through a reviewed change.

## Collaboration workflow

1. A task is registered in `docs/ai-hq/inbox/` using the handoff template.
2. The assigned AI prepares a bounded proposal.
3. Every proposal states what it changes and what it explicitly does not change.
4. Code or schema work is submitted through a dedicated branch and pull request.
5. The CTO reviews compatibility, tests and production risk.
6. Only verified changes are merged.
7. Completed handoffs are moved to `docs/ai-hq/completed/` in a later reviewed change.

## Priority order

1. Bet365 availability and matching.
2. Required live or prematch evidence.
3. Historical evidence.
4. Sporting evidence.
5. Market evidence.
6. Committee decision.
7. `PENDING_HUMAN_REVIEW`.
8. Private Telegram delivery after human-review safeguards are verified.
9. Shadow Ledger and post-match learning.
10. Knowledge and product expansion that directly improves decisions or maintainability.

## Current limitation

The Claude iPhone application and ChatGPT do not have a direct autonomous cross-platform conversation channel. This headquarters uses GitHub as the durable bridge. A future API-based dispatcher may automate task exchange once credentials, costs, permissions and security boundaries are explicitly approved.
