# Interactive Bible and Autonomous Director

## Status

This document is part of the BetPro Bible and must be updated whenever the intelligence platform, employee permissions, execution policies or public-channel controls change.

## Interactive Bible

The Bible is the canonical, queryable memory of BetPro AI. It is not a static handbook.

Every meaningful architecture decision, permanent rule, operational policy, approved workflow and verified knowledge source must be represented in the Bible with:

- a stable section identifier;
- title and content;
- tags;
- source or repository references;
- last update date where available;
- an immutable change reference;
- the identity of the human approver for mutations.

The query engine must answer only from indexed Bible sections. When no supported answer exists, it must return a grounded no-match response rather than inventing content. Answers include ranked citations and excerpts.

## Autonomous Director

The Autonomous Director is the execution layer used by employees and internal directors. A user may express an objective in natural language; the intelligence platform converts it into an explicit action plan.

Safe internal actions may execute autonomously, including:

- querying the Bible;
- repository analysis;
- knowledge search;
- tests;
- branch, commit and pull-request preparation;
- Bible updates with traceability;
- reports;
- social drafts.

The following actions require explicit human approval:

- merging pull requests;
- production deployment;
- X publication;
- Telegram publication;
- pick approval.

The following actions are forbidden:

- placing bets;
- executing payments;
- automatically approving picks;
- bypassing Bet365;
- bypassing committee vetoes;
- deleting audit records.

## Pick priority

The permanent operational order remains:

1. Bet365 evidence.
2. Historical evidence.
3. Sporting evidence.
4. Market evidence.
5. Committee and real vetoes.
6. `PENDING_HUMAN_REVIEW`.
7. Shadow Ledger.
8. Human approval.
9. Controlled publication.

No employee request, model response or autonomous tool may bypass this order.

## Public channels

X and the free Telegram channel are permitted only through the controlled publication workflow. A publication requires:

- `PENDING_HUMAN_REVIEW` state;
- explicit human approval;
- approver identity;
- immutable approval reference;
- evidence or Shadow Ledger reference;
- configured provider credentials;
- an audit artifact.

Betting and payments remain disabled.

## Evolution target

BetPro Intelligence is intended to become the shared execution intelligence for the whole company. It will combine model routing, specialist agents, tools, retrieval, memory, evaluation and progressively proprietary components. Capability claims must be demonstrated by evaluations and production evidence, not marketing assertions.
