# BetPro AI — AI Control Plane v2

## Purpose

Coordinate Álvaro (CEO), ChatGPT (CTO) and Claude (Knowledge Director) through one durable, machine-readable project state in GitHub.

This replaces chat-only coordination. Chat may request work, but `docs/ai-hq/control-plane-state.json`, current `main`, PRs, issues, workflow evidence and production observer outputs are authoritative.

## Operating model

1. Read current `main`, open PRs and `control-plane-state.json` before starting.
2. Claim exactly one bounded task with an owner and expiry.
3. Do not duplicate an active unexpired claim unless the CEO explicitly requests parallel independent review.
4. Record the exact evidence used to identify a blocker.
5. Create a focused branch and PR only for a reproducible defect or a directly useful operational control.
6. Update the claim with branch, PR and result.
7. Re-read `main` after every merge and select the next nearest blocker.

## Roles

### CEO

Sets priority, resolves external commercial or credential actions, and performs mandatory human review.

### ChatGPT CTO

Owns architecture, provider coordination, production truth, CI/CD, decision integrity and final technical review. The CTO maintains the control-plane state.

### Claude Knowledge Director

Owns bounded independent analysis, football knowledge and evidence quality. Claude may implement focused fixes when explicitly claimed, but must record evidence and avoid overlapping the CTO claim.

## Claim contract

Every claim requires:

- stable `taskId`;
- owner;
- status;
- narrow scope;
- start and expiry timestamps;
- optional branch and PR;
- evidence-backed result before completion.

Expired claims may be reclaimed. A task is never completed merely because a report was written.

## Pick-critical priority

1. Obtain current production evidence.
2. PREMATCH exact Bet365 plus peer depth or governed `BET365_INDEPENDENT` path.
3. LIVE acquisition, statistics and exact fresh markets.
4. Historical, sporting and market evidence joins.
5. Probability, Value and committee.
6. Shadow Ledger.
7. `PENDING_HUMAN_REVIEW`.
8. Private Telegram receipt after human-review safeguards.

## Hard boundaries

The control plane must never:

- fabricate provider data, fixtures, odds, statistics or evidence;
- weaken Bet365, bookmaker depth, freshness, identity, evidence, Value or committee rules;
- bypass Shadow Ledger or human review;
- enable automatic betting or payments;
- treat documentation activity as pick progress.

## Agent handoff format

When handing work to the other agent, use only:

```text
TASK_ID:
MAIN_SHA:
CLAIM_OWNER:
OBJECTIVE:
EVIDENCE:
ALLOWED_SCOPE:
DO_NOT_CHANGE:
DELIVERABLE:
ACCEPTANCE_TEST:
```

The receiving agent must first confirm that the claim is current and non-conflicting.

## Definition of effectiveness

This system is effective only when it reduces duplicated work, exposes the same blocker to both agents, produces focused PRs and shortens the path to a real persisted `PENDING_HUMAN_REVIEW` candidate.
