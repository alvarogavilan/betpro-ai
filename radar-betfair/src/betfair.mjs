// Cliente mínimo de la API de Betfair Exchange (solo lectura de mercados).
export class Betfair {
  constructor(cfg, fetchImpl = globalThis.fetch) {
    this.cfg = cfg;
    this.fetch = fetchImpl;
    this.token = null;
    this.lastKeepAlive = 0;
  }

  async login() {
    const body = new URLSearchParams({ username: this.cfg.username, password: this.cfg.password });
    const res = await this.fetch(`${this.cfg.ssoUrl}/login`, {
      method: 'POST',
      headers: {
        'X-Application': this.cfg.appKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const data = await res.json().catch(() => ({}));
    if (data.status !== 'SUCCESS' || !data.token) {
      throw new Error(`Login Betfair fallido: ${data.error || data.status || res.status}`);
    }
    this.token = data.token;
    this.lastKeepAlive = Date.now();
  }

  // Las sesiones españolas caducan a los 20 minutos: se renuevan cada 10.
  async ensureSession() {
    if (!this.token) return this.login();
    if (Date.now() - this.lastKeepAlive < 10 * 60_000) return;
    const res = await this.fetch(`${this.cfg.ssoUrl}/keepAlive`, {
      method: 'POST',
      headers: { 'X-Application': this.cfg.appKey, 'X-Authentication': this.token, Accept: 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (data.status === 'SUCCESS') this.lastKeepAlive = Date.now();
    else await this.login();
  }

  async call(method, params, retry = true) {
    await this.ensureSession();
    const res = await this.fetch(this.cfg.apiUrl, {
      method: 'POST',
      headers: {
        'X-Application': this.cfg.appKey,
        'X-Authentication': this.token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: `SportsAPING/v1.0/${method}`, params, id: 1 }),
    });
    const data = await res.json().catch(() => ({}));
    if (data.error) {
      const code = JSON.stringify(data.error);
      if (retry && /INVALID_SESSION|NO_SESSION/.test(code)) {
        this.token = null;
        return this.call(method, params, false);
      }
      throw new Error(`Betfair ${method}: ${code}`);
    }
    return data.result ?? [];
  }

  listCatalogue(filter, maxResults = 1000) {
    return this.call('listMarketCatalogue', {
      filter,
      maxResults,
      marketProjection: ['EVENT', 'COMPETITION', 'RUNNER_DESCRIPTION', 'MARKET_START_TIME'],
    });
  }

  // EX_BEST_OFFERS pesa 5 por mercado: máximo 40 mercados por petición.
  async listBooks(marketIds) {
    const out = [];
    for (let i = 0; i < marketIds.length; i += 40) {
      const chunk = marketIds.slice(i, i + 40);
      const books = await this.call('listMarketBook', {
        marketIds: chunk,
        priceProjection: { priceData: ['EX_BEST_OFFERS'], exBestOffersOverrides: { bestPricesDepth: 1 } },
      });
      out.push(...books);
    }
    return out;
  }
}

export const bestBack = (runner) => runner?.ex?.availableToBack?.[0] || null;
export const bestLay = (runner) => runner?.ex?.availableToLay?.[0] || null;
