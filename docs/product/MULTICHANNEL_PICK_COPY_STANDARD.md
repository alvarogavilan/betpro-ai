# BetPro AI — Multichannel Professional Pick Copy Standard

Updated: 2026-07-18
Status: governed product contract

## Purpose

Define the minimum content quality and channel adaptations for every future BetPro AI pick. The same verified candidate is the source of truth for all channels; each channel receives a different presentation, never a different thesis, quote, confidence, risk or approval state.

This contract applies to prematch and live football picks and explicitly supports markets beyond 1X2.

## Immutable safety rules

- Bet365 verification remains mandatory.
- Prematch candidates must be within 24 hours.
- Live candidates require current live statistics.
- Historical, sporting and market evidence remain mandatory.
- The sporting thesis remains mandatory.
- Committee vetoes remain real.
- Human review remains mandatory before any publication.
- Shadow Ledger persistence precedes performance claims.
- Automatic betting and payments remain disabled.
- No channel may publish from an unapproved or incomplete candidate.

## Market policy

The system must not default to 1X2. It should select the best evidenced, Bet365-quoted market among the supported families.

Priority market families include:

- goals: match totals, team totals, both teams to score, next goal and period totals;
- handicap: Asian handicap, draw no bet and double chance where quoted exactly;
- corners: match, team, period and next-corner markets where live evidence supports them;
- cards: match, team and player-card markets where referee and match-state evidence are available;
- shots: player and team shots or shots on target where player participation is verified;
- players: scorer and other player props only when lineup, participation and exact Bet365 quote are verified;
- result markets only when they provide the strongest verified value.

A market may be selected only when its evidence is specific to that market. Generic match evidence must not be presented as proof for corners, cards, shots or player props.

## Canonical pick content

Every publishable candidate must expose one canonical content object containing:

- event, competition, date, kickoff and current minute/score when live;
- exact market and selection;
- exact Bet365 quote and quote timestamp;
- estimated probability, implied probability, edge and confidence where available;
- concise executive summary;
- sporting thesis;
- historical evidence;
- live or prematch statistical evidence;
- market evidence and comparison context;
- relevant verified news, lineup, injury, weather or referee context;
- principal risks;
- invalidation conditions;
- entry guidance for live picks;
- discarded alternative markets and reasons;
- committee result and vetoes;
- human-review and Shadow Ledger state;
- responsible-betting notice.

Missing information must be omitted or clearly marked unavailable. It must never be invented to make the copy look complete.

## Live-pick requirements

A live pick must explain the current match state rather than reuse a prematch paragraph. At minimum it should include:

- minute and score at observation;
- recent match momentum window;
- relevant live statistics for the selected market;
- tactical or game-state interpretation grounded in observable evidence;
- exact entry condition;
- explicit invalidation condition;
- quote freshness;
- warning not to enter if the quote or match state has materially changed.

Examples of acceptable entry guidance:

- enter only while Bet365 remains at or above the reviewed minimum quote;
- do not enter after a goal, red card, penalty, major injury or tactical change until revalidated;
- do not enter when the current minute exceeds the reviewed window;
- for corners or cards, invalidate when the observable pressure or disciplinary pattern disappears.

## Writing standard

The copy must sound like a professional sports analyst, not a generic bot.

Required characteristics:

- direct, specific Spanish;
- short paragraphs with a clear hierarchy;
- evidence before persuasion;
- no provider names, internal codes or raw model labels in public copy;
- no guaranteed-profit language;
- no artificial urgency;
- no unsupported superlatives;
- no repetition of the same fact in several sections;
- risks stated with the same clarity as the opportunity;
- market-specific terminology translated naturally.

Avoid generic statements such as "the model detects value" without explaining the observable basis.

## Channel adaptations

### Private human-review message

Purpose: allow Álvaro to approve or reject safely.

Must contain the complete evidence package, discarded markets, risks, invalidation conditions, committee details and approval controls. This is the longest format and remains private.

### Telegram free channel

Purpose: deliver a clear, useful pick after explicit approval.

Recommended structure:

1. match and live/prematch status;
2. exact market, selection and Bet365 quote;
3. two-to-four strongest reasons;
4. risk and invalidation warning;
5. responsible-betting notice.

It must be readable on a phone and avoid oversized blocks.

### Telegram premium channel

Purpose: provide the approved pick plus deeper decision support.

May include the full sporting thesis, key statistics, market comparison, entry guidance, invalidation conditions and post-pick tracking reference.

### X

Purpose: acquisition and transparent public positioning.

The X version must fit a concise post or bounded thread. It should lead with the match and market, include the strongest evidence and state that the quote is Bet365-verified at the observation time. It must not expose private operational details or imply guaranteed returns.

No X publication occurs without explicit approved controls and configured production credentials.

### Web and CEO interface

Purpose: provide the canonical auditable view.

The web version should expose the full structured pick, timestamps, evidence sections, committee decision, Shadow Ledger reference, approval status, CLV and settlement when available.

### Push notification

Purpose: alert, not replace the analysis.

It should contain only match, selection, quote, live minute/status and a link to the approved full analysis. It must never be the sole location of risks or invalidation conditions.

## Example live Telegram copy

> 🔴 LIVE — 67' | Equipo local 0-0 Equipo visitante
>
> Mercado: más de 0,5 goles del equipo local
> Cuota Bet365 verificada: 1.90
>
> El local ha incrementado de forma sostenida su presión en los últimos minutos y concentra el volumen ofensivo relevante para este mercado. La selección se apoya en tiros, tiros a puerta, entradas al área y recuperaciones altas observadas en la ventana de análisis; no únicamente en la posesión.
>
> Entrada válida solo mientras la cuota sea igual o superior a la revisada y el partido conserve el mismo patrón. No entrar después de gol, expulsión, penalti o cambio táctico relevante sin una nueva validación.
>
> Riesgo principal: que el rival reduzca el ritmo mediante posesiones largas o cambios defensivos.
>
> Revisión humana completada. Juega con responsabilidad.

This example is illustrative only. Production copy must use actual verified values and omit any unsupported metric.

## Validation checklist

A channel renderer is compliant only when tests prove that it:

- preserves the exact approved market, selection and Bet365 quote;
- distinguishes live from prematch;
- renders non-1X2 markets naturally;
- includes live entry and invalidation guidance when applicable;
- omits unavailable facts rather than inventing them;
- sanitizes provider and internal implementation labels;
- preserves human-review and responsible-betting notices;
- cannot publish an unapproved candidate;
- produces channel-specific length without changing the underlying thesis.

## Current production note

The verified live watcher is now targeting the intended deployed runtime. The latest confirmed run reached that runtime successfully but API-Football returned a quota-limit condition before live fixtures could be analyzed. This external blocker does not justify weakening mandatory live statistics or Bet365 verification. The live lane resumes only when valid provider evidence is available.
