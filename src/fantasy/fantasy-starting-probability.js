const SOURCE_NAME = 'FutbolFantasy';
const SOURCE_BASE_URL = 'https://www.futbolfantasy.com/laliga/equipos';
const CACHE_TTL_SECONDS = 6 * 60 * 60;
const FAILURE_CACHE_TTL_SECONDS = 5 * 60;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 2_000_000;
const MAX_CONCURRENT_REQUESTS = 4;

const TEAM_SLUG_BY_ID = {
  '2': 'atletico',
  '3': 'athletic',
  '4': 'barcelona',
  '5': 'betis',
  '6': 'celta',
  '7': 'elche',
  '8': 'espanyol',
  '9': 'getafe',
  '11': 'levante',
  '12': 'malaga',
  '13': 'osasuna',
  '14': 'rayo-vallecano',
  '15': 'real-madrid',
  '16': 'real-sociedad',
  '17': 'sevilla',
  '18': 'valencia',
  '20': 'villarreal',
  '21': 'alaves',
  '26': 'deportivo',
  '49': 'racing'
};

function decodeHtml(value = '') {
  const named = {
    amp: '&', apos: "'", quot: '"',
    Aacute: 'Á', aacute: 'á', Eacute: 'É', eacute: 'é',
    Iacute: 'Í', iacute: 'í', Ntilde: 'Ñ', ntilde: 'ñ',
    Oacute: 'Ó', oacute: 'ó', Uacute: 'Ú', uacute: 'ú'
  };
  return String(value).replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (entity, code) => {
    if (code.startsWith('#x')) return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
    return named[code] ?? entity;
  });
}

function normalizePlayerName(value = '') {
  return decodeHtml(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function parseAttribute(attributes, name) {
  return attributes.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? null;
}

function parseProbability(value) {
  if (!value) return null;
  const parsed = Number.parseInt(String(value).replace('%', ''), 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 100 ? parsed : null;
}

function parseMarketValue(value) {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseStartingProbabilityPage(html = '') {
  const players = new Map();
  const pattern = /<div class="jugador_(\d+) jugador tipo_lista[^"]*"([\s\S]*?)>/g;
  for (const match of String(html).matchAll(pattern)) {
    const [openingTag, sourcePlayerId, attributes] = match;
    const slug = parseAttribute(attributes, 'data-nombre');
    const probability = parseProbability(parseAttribute(attributes, 'data-probabilidad'));
    if (!slug || probability == null) continue;
    const startIndex = (match.index ?? 0) + openingTag.length;
    const nearby = String(html).slice(startIndex, startIndex + 2500);
    const renderedName = nearby.match(/<span class="nombre">([^<]+)<\/span>/)?.[1];
    const name = decodeHtml(renderedName ?? slug.replaceAll('-', ' ')).trim();
    if (!name) continue;
    players.set(sourcePlayerId, {
      sourcePlayerId,
      name,
      slug,
      probability,
      marketValue: parseMarketValue(parseAttribute(attributes, 'data-valor-laliga-fantasy')),
      sourceUrl: `https://www.futbolfantasy.com/jugadores/${encodeURIComponent(slug)}`
    });
  }
  return [...players.values()];
}

function playerNames(player = {}) {
  return [...new Set([player.name, player.nickname, player.officialName].filter(Boolean).map(String))];
}

function initialSurnameMatch(left, right) {
  const a = normalizePlayerName(left).split(' ').filter(Boolean);
  const b = normalizePlayerName(right).split(' ').filter(Boolean);
  if (a.length < 2 || b.length < 2) return false;
  const firstA = a[0], firstB = b[0], surnameA = a.at(-1), surnameB = b.at(-1);
  return surnameA === surnameB && firstA[0] === firstB[0] && (firstA.length === 1 || firstB.length === 1);
}

function findUnique(candidates, predicate) {
  const matches = candidates.filter(predicate);
  return matches.length === 1 ? matches[0] : null;
}

function rawMarketValue(player = {}) {
  const valueMillions = Number(player.marketValue);
  return Number.isFinite(valueMillions) && valueMillions > 0 ? Math.round(valueMillions * 1_000_000) : null;
}

function matchStartingProbability(player, candidates = []) {
  const names = playerNames(player);
  if (!names.length || !Array.isArray(candidates) || !candidates.length) return null;
  const normalizedNames = names.map(normalizePlayerName);

  const exact = findUnique(candidates, candidate => {
    const sourceNames = [normalizePlayerName(candidate.name), normalizePlayerName(candidate.slug)];
    return sourceNames.some(sourceName => normalizedNames.includes(sourceName));
  });

  const abbreviated = exact ?? findUnique(candidates, candidate => names.some(name =>
    initialSurnameMatch(name, candidate.name) || initialSurnameMatch(name, candidate.slug)
  ));

  const marketValue = rawMarketValue(player);
  const byValue = abbreviated ?? (marketValue ? findUnique(candidates, candidate => candidate.marketValue === marketValue) : null);
  if (!byValue) return null;
  return {
    probabilityPct: byValue.probability,
    startProbability: Number((byValue.probability / 100).toFixed(4)),
    sourceName: SOURCE_NAME,
    sourceUrl: byValue.sourceUrl
  };
}

async function kvGet(env, key) {
  if (!env?.LIVE_KV?.get) return null;
  try {
    const raw = await env.LIVE_KV.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function kvPut(env, key, value, ttl) {
  if (!env?.LIVE_KV?.put) return;
  try { await env.LIVE_KV.put(key, JSON.stringify(value), { expirationTtl: ttl }); } catch {}
}

async function fetchTeamProbabilities(teamSlug, env = {}) {
  const key = `fantasy:starting-probability:${teamSlug}`;
  const cached = await kvGet(env, key);
  if (Array.isArray(cached)) return cached;
  try {
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
      : undefined;
    const response = await fetch(`${SOURCE_BASE_URL}/${encodeURIComponent(teamSlug)}`, {
      method: 'GET',
      headers: {
        accept: 'text/html',
        'user-agent': 'research-client/1.0 (private read-only fantasy assistant)'
      },
      cache: 'no-store',
      ...(signal ? { signal } : {})
    });
    if (!response.ok) throw new Error(`HTTP_${response.status}`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > MAX_RESPONSE_BYTES) throw new Error('RESPONSE_TOO_LARGE');
    const html = await response.text();
    if (html.length > MAX_RESPONSE_BYTES) throw new Error('RESPONSE_TOO_LARGE');
    const players = parseStartingProbabilityPage(html);
    if (!players.length) throw new Error('NO_PLAYER_DATA');
    await kvPut(env, key, players, CACHE_TTL_SECONDS);
    return players;
  } catch {
    await kvPut(env, key, [], FAILURE_CACHE_TTL_SECONDS);
    return [];
  }
}

async function enrichWithStartingProbabilities(players = [], env = {}) {
  if (!Array.isArray(players) || !players.length) return players;
  const slugs = [...new Set(players.map(player => TEAM_SLUG_BY_ID[String(player?.teamId || '')]).filter(Boolean))];
  const teams = new Map();
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < slugs.length) {
      const slug = slugs[nextIndex++];
      teams.set(slug, await fetchTeamProbabilities(slug, env));
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_REQUESTS, slugs.length) }, worker));

  return players.map(player => {
    const slug = TEAM_SLUG_BY_ID[String(player?.teamId || '')];
    const candidates = slug ? teams.get(slug) : null;
    const match = candidates ? matchStartingProbability(player, candidates) : null;
    if (!match) return player;
    return {
      ...player,
      startProbability: match.startProbability,
      startingProbabilityPct: match.probabilityPct,
      startingProbabilitySource: match.sourceName,
      startingProbabilitySourceUrl: match.sourceUrl
    };
  });
}

export {
  SOURCE_NAME,
  SOURCE_BASE_URL,
  TEAM_SLUG_BY_ID,
  CACHE_TTL_SECONDS,
  FAILURE_CACHE_TTL_SECONDS,
  FETCH_TIMEOUT_MS,
  MAX_RESPONSE_BYTES,
  MAX_CONCURRENT_REQUESTS,
  normalizePlayerName,
  parseStartingProbabilityPage,
  matchStartingProbability,
  enrichWithStartingProbabilities
};

export default enrichWithStartingProbabilities;
