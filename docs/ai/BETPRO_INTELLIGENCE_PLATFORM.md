# BetPro Intelligence Platform

Updated: 2026-07-17

## Purpose

Build BetPro AI's own internal intelligence layer without pretending to train a frontier foundation model from scratch before the company has the data, compute, evaluation evidence and budget to justify it.

The near-term product is an excellent company AI platform: specialist assistants, governed retrieval, memory, tools, model routing, evaluations and domain models. The long-term option is to fine-tune or train proprietary models when the evidence supports it.

## Architecture

### 1. BetPro Brain Gateway

A single governed entry point for internal AI requests. It selects the appropriate model or deterministic engine, attaches authorized context, enforces cost and safety limits, and records provenance.

### 2. Specialist agents

Initial specialists:

- Pick Analyst;
- Football Researcher;
- Market and Odds Analyst;
- Historical Evidence Analyst;
- Committee Assistant;
- Knowledge Librarian;
- Training Tutor;
- System Doctor;
- Marketing Strategist;
- Software and Cloud Engineer;
- Compliance and Rights Reviewer;
- CEO Copilot.

Agents are roles with constrained tools and evidence contracts, not fictional autonomous employees.

### 3. Retrieval and memory

The platform retrieves only authorized, traceable material from:

- the football knowledge base;
- the lawful knowledge library;
- production artifacts and Shadow Ledger;
- project documentation and the Bible;
- approved operational data.

Every answer must preserve source references, timestamps, licence constraints and confidence.

### 4. Model routing

Use the best available model for each task while keeping providers replaceable. Routing considers quality, latency, privacy, cost, context length and tool support. Deterministic code remains preferred for gates, calculations and external effects.

### 5. Evaluation laboratory

No specialist is promoted to operational use without tests covering:

- factual grounding;
- citation accuracy;
- refusal to invent unavailable evidence;
- football-domain usefulness;
- prompt-injection resistance;
- rights and privacy handling;
- cost and latency;
- regression against previous versions.

### 6. Proprietary intelligence path

Stages:

1. governed prompts and retrieval;
2. reusable specialist workflows;
3. curated evaluation and training datasets;
4. small open-model experiments in isolated environments;
5. fine-tuning or adapters for narrow BetPro tasks;
6. proprietary models only when measured gains exceed operational cost and risk.

## Pick-system boundary

The intelligence platform may explain, rank, summarize and propose. It may not bypass:

- Bet365 verification;
- the 24-hour prematch limit;
- mandatory live statistics;
- historical, sporting and market evidence;
- committee vetoes;
- human review;
- Shadow Ledger controls.

LLM output is never accepted as missing real-world evidence.

## First implementation milestones

1. Define the Brain Gateway request and response contract.
2. Register specialist capabilities and prohibited actions.
3. Connect read-only retrieval to the Bible and knowledge catalogue.
4. Create an evaluation dataset from verified historical project cases.
5. Add provider-neutral model adapters behind configuration flags.
6. Pilot the CEO Copilot and Knowledge Librarian without external effects.
7. Pilot Pick Analyst only as an evidence-bound assistant downstream of verified provider data.

## Success criteria

The platform is successful when it improves measured decision quality, research speed, code reliability or operational clarity while remaining auditable, provider-independent and incapable of weakening the pick safety gates.
