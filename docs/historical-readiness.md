# Historical library readiness

The historical catalog and backfill remain disabled until all safeguards are configured explicitly.

Required runtime bindings and secrets:

- `LIVE_KV`: persistent Cloudflare KV binding.
- `BETPRO_ADMIN_TOKEN`: secret used only for protected administrative routes.
- `BETPRO_API_FOOTBALL_KEY` or `API_SPORTS_KEY`: API-Football credential.

Required non-secret variables:

- `BETPRO_FEED_PROVIDER_ENABLED=true` only after credentials are present.
- `BETPRO_API_FOOTBALL_DAILY_LIMIT`: real daily request allowance for the active plan.
- `BETPRO_API_FOOTBALL_RESERVED_FOR_OPERATIONS`: quota kept untouched for picks, prematch and live operations.
- `BETPRO_HISTORY_DAILY_REQUEST_BUDGET`: small dedicated daily allowance for historical ingestion.

The historical budget is disabled when its value is `0` or when the operational reserve leaves no safe headroom.

Protected readiness route:

- `GET /api/admin/history/readiness`
- Authentication: `x-admin-token` or Bearer token.

The response reports only boolean credential presence, configured limits, current counters, available historical requests and blockers. It never returns secret values.

Safety guarantees:

- no Telegram sends;
- no X publishing;
- no bets;
- no payments;
- human review remains mandatory.
