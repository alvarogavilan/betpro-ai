# BetPro AI - standalone, Cloudflare-independent production image.
# Runs the same worker.js sports-intelligence code as the Cloudflare
# deployment, on plain Node, backed by local SQLite instead of Workers KV.
# No Wrangler, no Cloudflare SDK, no Durable Objects, no KV binding - this
# image never installs or touches wrangler (P0-8 hardening: wrangler/esbuild
# live in package.json's devDependencies, used only by the separate
# Cloudflare deploy/dev/ci path - `npm run deploy|dev|ci`, never by this
# image). The standalone server has zero runtime npm dependencies at all
# (node:sqlite, node:http, node:crypto are all Node built-ins), so this
# image deliberately runs no `npm install` step.
FROM node:22-slim

WORKDIR /app

COPY . .

RUN mkdir -p /app/data
VOLUME ["/app/data"]

ENV BETPRO_STANDALONE_HOST=0.0.0.0
ENV BETPRO_STANDALONE_PORT=8787
ENV BETPRO_SQLITE_PATH=/app/data/betpro-standalone.sqlite

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.BETPRO_STANDALONE_PORT||8787)+'/health').then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/standalone/server.js"]
