# Video Intelligence — 2026-08-31 cycle 18

Status: MATERIAL_SAFETY_FIX / P0_REMEDIATION

Fresh verification found current `main` at `f0cdb66d59d1126f9e3288a9901713206546ec35`. The governed LIVE path had regressed to Bet365-only (`minimumBookmakersRequired:1`, `peerDepthOptional:true`) and `wrangler.toml` requested only Bet365. Issue #837 also incorrectly forbade the >=3-bookmaker gate.

Remediation restores only the mandatory consensus contract: Bet365 plus at least two additional exact bookmakers on the same fixture/market/selection/line/period, with the existing freshness ceiling (<=900s), positive Value/EV, evidence, committee/risk controls, Shadow Ledger and human review unchanged. Current 45-second LIVE cache, deep-history/private warehouse work, v52 runtime, player-prop sidecar and fast LIVE rotation are preserved.

Discovery-only research this cycle supports two experiment lines, neither promoted to production: (1) condition raw xG/SOT/pressure features on score differential, red-card differential and time remaining before interpreting them as team strength; measurable endpoint is frozen OOS/prospective Brier/log-loss/calibration improvement versus the unadjusted baseline; (2) keep provider recovery bounded under throttling using retry budgets plus exponential backoff/jitter, measuring recovered LIVE-stat coverage and request cost without weakening pick gates.

Independent corroboration: SAGE, “Adjusting expected goals (xG) and shots on target for game context in soccer” (2026), https://journals.sagepub.com/doi/full/10.1177/22150218261454824 ; AWS Well-Architected retry guidance, https://docs.aws.amazon.com/wellarchitected/2023-04-10/framework/rel_mitigate_interaction_failure_limit_retries.html .

Public video material remains discovery-only. Martingales, chasing, guaranteed/safe-bet claims and unverifiable assertions are excluded. No API purchase, fabricated input or automatic betting is introduced. No `PENDING_HUMAN_REVIEW`, production deployment or post-deploy N>0→0 is claimed without exact production evidence.