# Running BetPro AI 24/7, self-sufficient (no Cloudflare, no GitHub Actions)

## What "independent" means here (scope, confirmed with the CEO)

- **Cloudflare**: zero production dependency. Already true and verified —
  `npm run test:independence` / `docs/INDEPENDENCE_AUDIT.md` proves the
  standalone server's real startup/request graph never touches `wrangler`,
  `KVNamespace`, Durable Objects, or a Cloudflare `scheduled()` entrypoint.
  What's left is the historical *data* rescue (`docs/CLOUDFLARE_RESCUE.md`,
  currently blocked on credentials + this sandbox's network policy) and
  actually running the standalone server somewhere 24/7 (this doc).
- **GitHub**: the code keeps living in GitHub (version control, PRs,
  history, this Claude Code session all depend on it) — only *GitHub
  Actions* is out of the production loop. It already was: nothing below
  needs Actions, and production picks/settlement/scan never triggered
  through it even on Cloudflare (Actions there were only used for one-off
  admin/diagnostic workflows during this incident).

## The three pieces that make it actually run without a human

1. **The server itself doesn't restart on its own if it crashes.** `betpro-standalone.service` (systemd) gives it `Restart=on-failure` — a crash, OOM kill, or `node` throwing at startup gets it back up within 5 seconds, and again after every reboot (`WantedBy=multi-user.target`).
2. **The server never scans on its own, on purpose** (`src/standalone/server.js`'s own design — no internal timer, so a runaway internal loop can never repeat the Cloudflare Durable Object cost incident). `betpro-scan.timer` is the replacement for Cloudflare's old cron: every 2 minutes (adjustable) it runs `scripts/scan-now.mjs`, which `POST`s to the server's own `/api/admin/picks/scan-now` using `BETPRO_ADMIN_TOKEN` from the environment — never logged, never printed.
3. **Backups don't happen unless something runs them.** `betpro-backup.timer` (daily) and `betpro-rotate-backups.timer` (weekly) run the already-existing, already-tested `scripts/backup-standalone.mjs` / `scripts/rotate-backups.mjs`.

`betpro-watchdog.timer` runs `scripts/watchdog-standalone.mjs` every minute for **observability** (TCP/health/ready liveness, DB integrity, free disk, backup age) — deliberately **not** wired to auto-restart anything, because most of what it can catch (disk full, a stale backup, a corrupt database) isn't fixed by restarting the process; that would just bounce a healthy server while doing nothing about the real problem. A genuinely dead process is already self-healed by (1) above. Watch it with `journalctl -u betpro-watchdog` / `systemctl status betpro-watchdog.service`.

## Install

```bash
./scripts/install-standalone.sh        # existing FASE P installer: Node check, dirs, .env from template
node scripts/generate-systemd-units.mjs   # writes real unit files (your actual path substituted) to deploy/systemd/generated/, prints the exact sudo commands — never runs them itself
# review deploy/systemd/generated/*.service *.timer, then run the printed sudo commands
```

That's the entire install. Nothing here needs Docker (though the existing `Dockerfile` still works if you prefer containers — swap `ExecStart=` in the generated `betpro-standalone.service` for `docker run` if so, the timers/watchdog logic is unchanged either way).

## Where to actually run this: free forever, not a trial

Explicit CEO decision: **zero cost, permanently** — not a 12-month trial that
starts billing later. That rules out AWS/Azure free tiers (12 months, then
billed) and rules out anything that bills per-request/per-write the way
Cloudflare did (the actual root cause of the $27,411.91 incident wasn't
"depending on a third party" in the abstract, it was *uncapped pay-per-use
billing* — a genuinely free-forever tier with hard resource caps and no
payment path at all structurally cannot repeat that).

**Recommendation: Oracle Cloud "Always Free" tier.** Real always-on compute
(1-4 ARM cores / up to 24GB RAM on the Ampere A1 shape, or an
`VM.Standard.E2.1.Micro`), a real public IPv4 address, genuinely free for
the life of the account — not a trial, no auto-upgrade, no surprise bill.
Honest caveat: like every major cloud provider's free tier, Oracle requires
a card on file for identity verification at signup — it is not charged
unless you explicitly upgrade the account away from Always Free, but it's
worth knowing before you start. (Google Cloud's `e2-micro` free tier in
specific US regions is a fallback with the same caveat, if Oracle's signup
doesn't work out.)

### Concrete setup (free, no domain purchase needed)

1. **Create the Oracle Always Free instance**: Ubuntu 22.04/24.04, the
   Ampere A1 (or E2.1.Micro) always-free shape, in Oracle Cloud's console.
   Note its public IP.
2. **Open ports 80 and 443** in two places (both are required — Oracle's
   own firewall AND the OS firewall both block by default): the instance's
   VCN Security List / Network Security Group in the Oracle console, and
   `sudo iptables`/`ufw` on the instance itself.
3. **Get a free DNS name pointing at that IP** — no domain purchase needed.
   [DuckDNS](https://www.duckdns.org) (free, sign in with an existing
   account like Google/GitHub, pick a subdomain like
   `betproai.duckdns.org`, point it at the instance's IP). Oracle's free-tier
   IP is static, so this is a one-time setup, not a dynamic-update loop.
4. **Install and run BetPro AI** on the instance:
   ```bash
   git clone <this repo>  # or npm run package:standalone's output
   cd betpro-ai
   ./scripts/install-standalone.sh
   # edit .env: fill in real secrets, set BETPRO_PUBLIC_BASE_URL=https://betproai.duckdns.org
   node scripts/generate-systemd-units.mjs   # then run the printed sudo commands
   ```
5. **Install Caddy for free, auto-renewing HTTPS** (only needed for
   Telegram's callback-button webhook — see below):
   ```bash
   node scripts/generate-caddy-config.mjs    # reads BETPRO_PUBLIC_BASE_URL from .env
   # then run the printed apt/sudo commands (deploy/caddy/generated/Caddyfile is the real config)
   ```
   Caddy gets and renews a real Let's Encrypt certificate for
   `betproai.duckdns.org` automatically — no manual certificate handling,
   ever, and no recurring cost.

### Telegram webhook (why this is the one thing that needs to be public)

The CEO review buttons (approve/reject a pick from Telegram) work via a
real inbound webhook (`setWebhook`, called from several files in
`src/operations/`) — Telegram itself needs to reach
`https://betproai.duckdns.org/api/telegram/pick-review-webhook`. That is
the *only* path Caddy exposes publicly (`deploy/caddy/Caddyfile.template` —
everything else 404s at the proxy). `scan-now`, the admin API, and the
watchdog are all called locally by the systemd timers on the same machine
and never need to be reachable from the internet at all.

I can't create the Oracle account or the instance myself — that needs the
CEO's own identity/payment-verification step, which is exactly the kind of
credential this session must never handle (same rule as the Cloudflare
token). Once the instance exists and SSH access is available, tell me and
I'll run every step above on it directly.

## Verification checklist once deployed

```bash
systemctl status betpro-standalone.service          # active (running)
systemctl list-timers | grep betpro                 # betpro-scan / betpro-watchdog / betpro-backup / betpro-rotate-backups all listed, next run in the future
curl -s http://127.0.0.1:8787/health                 # {"ok":true,...}
npm run verify:backup                                 # after the first betpro-backup.timer run
npm run disaster-recovery:test                        # real restore-from-backup proof, already built
```
