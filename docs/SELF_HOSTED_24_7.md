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

## Where to actually run this (hosting recommendation)

You asked for a recommendation since you don't have a preference yet. Short version: **a small, cheap Linux VPS you fully control** — not another PaaS/SaaS you'd end up depending on the same way you depended on Cloudflare. Concretely:

- **Hetzner Cloud CX22** (~€4-5/month, Germany/Finland/US datacenters) or **DigitalOcean/Vultr's cheapest droplet** (~$4-6/month) — either is comfortably enough for this workload (a single Node process + SQLite, no heavy compute). Plain Ubuntu/Debian, systemd already included, nothing exotic needed.
- Avoid anything that re-introduces the exact dependency you're trying to remove: a "serverless"/managed-function platform, or a host that bills per-request/per-write the way Cloudflare did.
- Whichever you pick, the only things this repo's tooling needs from it are: SSH access, Node ≥22, systemd (default on any modern distro), and a static IP or dynamic-DNS name if Telegram/X webhooks or the admin API need to reach it from outside — plain outbound HTTPS is all the sports-data providers/Telegram/X calls need, so an ordinary VPS with default networking is sufficient.

I can't provision a server myself — I have no cloud account credentials, and creating one is a real, recurring-cost decision that should be yours to make explicitly. Once you have SSH access to a host (yours or a fresh VPS), tell me and I'll run the install and wire everything above on it directly.

## Verification checklist once deployed

```bash
systemctl status betpro-standalone.service          # active (running)
systemctl list-timers | grep betpro                 # betpro-scan / betpro-watchdog / betpro-backup / betpro-rotate-backups all listed, next run in the future
curl -s http://127.0.0.1:8787/health                 # {"ok":true,...}
npm run verify:backup                                 # after the first betpro-backup.timer run
npm run disaster-recovery:test                        # real restore-from-backup proof, already built
```
