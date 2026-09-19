# BetPro AI - standalone, Cloudflare-independent production image.
# Runs the same worker.js sports-intelligence code as the Cloudflare
# deployment, on plain Node, backed by local SQLite instead of Workers KV.
# No Wrangler, no Cloudflare account, no Durable Objects at runtime.
FROM node:22-slim

WORKDIR /app

# Only wrangler/esbuild are declared dependencies (deploy/dev tooling for
# the Cloudflare path); the standalone server itself has zero runtime
# dependencies beyond Node's built-ins (node:sqlite, node:http).
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts || true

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
