# LIVE Telegram stale Bet365 price incident — 2026-09-06

Observed manually by the account owner on JEF United Chiba vs Gamba Osaka: the CEO LIVE dossier displayed Over 2.5 at Bet365 @2.20 while the contemporaneous Bet365 app showed Over 2.5 at 1.375. The approval callback then correctly blocked publication under the global 1.40 floor.

Root cause in current main: `sendPrivateLiveNearMissTelegram()` revalidated fixture state/score before sending but did not run the existing `revalidateFreshBet365()` path until a CEO button was clicked. The Telegram dossier could therefore render a snapshot quote that was still <=60s old by timestamp but no longer represented the current exact Bet365 market price.

Remediation in this branch:
- run the same exact Bet365 event/market/selection/line/period revalidation before CEO Telegram delivery;
- recompute implied probability, edge and EV from that fresh quote;
- fail closed before Telegram if the exact quote is missing, <1.40, edge/EV no longer qualify, or provider revalidation fails;
- mark the candidate with `preSendBet365State` and make CEO readiness require that marker;
- store the fresh Bet365 event id/price for the subsequent button callback, which still revalidates again at click time.

No quality threshold is relaxed. No auto-betting is introduced. Human approval remains mandatory.
