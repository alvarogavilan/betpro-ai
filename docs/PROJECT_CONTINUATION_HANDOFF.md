# BetPro AI — Project Continuation Handoff

Updated: 2026-07-23
Repository: `alvarogavilan/betpro-ai`
Branch: `main`

Always read the exact `main` tip from GitHub immediately before work. Do not embed it permanently because merging this document changes that SHA.

## Source of truth

GitHub, Cloudflare production, protected workflow evidence, persisted KV state and real Telegram/X receipts are authoritative. Chat history is not.

Before any change inspect `main`, all open PRs, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435` and `#492`, the latest production observers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

Never claim pick delivery without real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable rules

- Bet365 mandatory.
- Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch kickoff within 24 hours.
- LIVE requires current statistics and fresh exact Bet365 quotes.
- Exact market, selection, line and period across the three bookmakers.
- Historical, sporting and market evidence mandatory.
- Probability, fair price, Value, risks, entry price and alternatives governed.
- Committee vetoes remain real.
- Shadow Ledger before private Telegram review.
- Human review mandatory.
- Automatic betting and payments disabled.
- No invented odds, statistics, evidence, receipts, post IDs, followers or performance.

## Seven CEO lanes

1. Picks and Telegram: LIVE, prematch and two-leg combinations.
2. Football data: normally three verified seasons, with two as minimum supported evidence.
3. Marketing and social: truthful attributable growth.
4. Lawful library and employee learning.
5. Verified last-minute intelligence.
6. Living Bible and handoff synchronized with code.
7. Permanent multitasking, with provider and pick work as P0.

## Governed lifecycle

Every eligible candidate must pass fixture identity, fresh Bet365 plus two complete fresh peers, historical/sporting/market evidence, probability and Value, thesis/risks/alternatives, committee approval without veto, `SHADOW_PENDING_HUMAN_REVIEW`, private Telegram review and persistence of real `messageId` and `chatId`.

No automatic approval, public pick publication, betting or payment execution is allowed.

## Current runtime

### Prematch

- The Odds API is the acquisition provider.
- API-Football is reserved for LIVE, statistics and directed historical/sporting evidence.
- Quote freshness is 900 seconds.
- API-Football evidence calls use shared backpressure and bounded retries.
- Governed canonical market families are only `match_winner`, `both_teams_to_score` and `total_goals_over_2_5`.
- Provider aliases are converted to those canonical names for every bookmaker.
- Totals other than 2.5 and non-governed markets are discarded before consensus validation.
- Consensus requires Bet365 plus at least two complete fresh peers in the same canonical market.
- The selected-bookmaker recovery allowlist includes Winamax FR and Unibet, with Unibet as the only permitted account mutation target.
- The Cloudflare bounded cycle now performs the account-consensus preflight itself while the force campaign is pending.
- Before provider analysis it reads the selected bookmaker set, requires Bet365, selects exactly Unibet only when needed, rereads the provider account and proceeds only if Bet365 plus two peers are ready.
- A failed selection or reread fails closed, records one bounded attempt and prevents unnecessary provider analysis.
- Outside a pending bounded campaign no account mutation is attempted.
- API-Football third-bookmaker completion remains restricted to incomplete 1X2 recovery and is not a substitute for failed account selection.

### LIVE

- Up to 20 fixtures from one `/fixtures?live=all` response.
- At most 8 Bet365 targets and 2 statistics recoveries.
- Stops after the first provider rate-limit response.
- At most 8 private review handoffs per cycle.
- Exact market, selection, line and period across Bet365 and two peers.
- Minimum edge 3%, expected Value 5%, at least three current signals, verified two-season evidence, complete sporting/market evidence and committee approval.
- Bet365 LIVE quote payloads normalize documented Totals and Spread response shapes before exact market verification.
- LIVE fixture-to-Bet365 joins preserve exact alias matching first and permit only a unique high-confidence ordered-name fallback; weak, tied or ambiguous matches fail closed.
- LIVE diagnostics expose only aggregate catalog, match, payload and statistics counts plus the exact verification blocker; no fixture or pick identity is exposed in Telegram status.

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private review is mandatory.

### Telegram integrity

A reservation is not delivery. A valid delivery requires both `messageId` and `chatId`. Credential selection uses complete token/chat pairs only. Recoverable failures may try the next complete pair. Fresh pending Shadow Ledger reviews can be reconciled inside the Cloudflare cycle.

## Current production configuration

- The Odds API prematch provider.
- Dry-run enabled.
- Private review automation enabled.
- LIVE and combination lanes enabled.
- LIVE scan limit 20.
- Bet365 LIVE query limit 8.
- Cloudflare `*/15` is the sole scheduled provider executor.
- GitHub observes persisted redacted status at minutes 7/22/37/52 and executes zero provider requests.
- Automatic betting and payments disabled.
- Governed force campaign `2026-07-23-cloudflare-unibet-account-consensus-v23`.
- Maximum three real provider attempts.
- Consensus bookmaker configuration includes `Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway` for prematch and LIVE.
- Pick-lane diagnostic contract `betpro-pick-lanes-status-v10` from PR #613 remains the latest private operational format until a later runtime explicitly replaces it.

PR `#601` prevents quota/cooldown cycles with no provider call from consuming governed attempts. PR `#602` canonicalizes the governed prematch families. PR `#605` applies the same logic to selected-bookmaker recovery. PR `#607` removes the duplicate GitHub provider consumer. PRs `#609`–`#611` normalize LIVE quote shapes, recover only unique conservative Bet365 LIVE aliases and expose exact LIVE blockers. PR `#613` restores Unibet in governed selected-account consensus and sends the exact LIVE diagnostic through Telegram. PR `#614` makes Unibet the single allowlisted account mutation and removes API-Football as a disguised account-selection fallback. PR `#615` moves that selection and verification into the Cloudflare bounded cycle itself. None of these changes relaxes a pick gate.

## Verified progression

- The scheduler `lock_active` defect was fixed.
- Real The Odds API cycles reached events and opportunities.
- Evidence backpressure, canonical market normalization and peer-bookmaker recovery were added.
- The duplicate GitHub provider consumer was removed, leaving Cloudflare as the only scheduled executor.
- A Cloudflare-only LIVE cycle acquired and analyzed real fixtures without the prior API-Football rate limit.
- LIVE quote-shape normalization and exact aggregate blocker telemetry are active.
- Production then proved a prematch event could still stop at `insufficient_bookmakers` because the provider account did not deterministically expose the required third selected peer.
- PR #613 restored Unibet in the governed recovery path and elevated the Telegram status to v10.
- PR #614 changed the protected account recovery to select exactly Unibet, reread the account and require Bet365 plus two peers before success.
- PR #615 removed the final dependency on GitHub Actions: Cloudflare now owns the Unibet preflight inside campaign v23 and blocks provider analysis if account consensus is not ready.
- PR #615 exact-head Cloudflare Preview was green: build `28b9b756-52b1-4a20-9514-f470c9af75fe`.
- Its GitHub Actions run `30002599342`, job `89191055187`, failed before starting any steps with `steps=null`, no logs and no artifacts.
- Issues `#249` and `#254` still contain historical bodies and cannot by themselves prove the v23 result.
- Issue `#435` is not proof unless both Telegram receipts are real.
- Issue `#492` has no verified X `postId`.
- The public production endpoints were not independently readable from the CTO execution network at this checkpoint; that does not prove a Worker failure.

## Nearest blocker

`POST_615_V23_CLOUDFLARE_ACCOUNT_CONSENSUS_RESULT_PENDING`

Cloudflare now owns the only allowlisted account-consensus mutation and verification before provider analysis. No current evidence yet proves whether Unibet was selected successfully, whether the account reached Bet365 plus two peers, or what the next prematch/LIVE blocker is. No safe evidence justifies weakening any pick gate or rotating another campaign before that result.

## Next verifiable step

Use the first available source after PR `#615`:

1. the next private Telegram `ESTADO EXACTO DE PICKS` message using the current diagnostic contract;
2. `/api/operations/pick-status` showing the v23 force state and redacted bookmaker-selection receipt;
3. an observer-only issue or artifact produced after `c54605b0eb2efbf0358e6681f9035c7938a56e2b`;
4. a reconciler result proving both Telegram receipts.

If account selection failed, correct only the exact redacted error or HTTP class. If account consensus is ready, correct only the first specific prematch or LIVE blocker reported afterward. If a candidate passes, require Shadow Ledger and both Telegram receipts before declaring success. Do not lower bookmaker count, weaken Value/evidence/committee rules or enable automatic betting/payments.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. `PICK` requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.
