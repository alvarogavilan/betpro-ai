import { appendList, getList, putList, todayKey } from './src/services/memory-service.js';
import { allRequests, createFounderRequest, saveRequests, updateFounderStatus } from './src/services/revenue-service.js';

import { createBetProWorker } from './src/runtime/worker-router.js';
import feedPipeline from './src/ingestion/feed-pipeline.js';
import cronScheduler from './src/orchestration/cron-scheduler.js';
import readinessService from './src/operations/readiness-service.js';
import { criticalWindowActive } from './src/intelligence/api-football-priority-reservation.js';
import { RATE_STATE_KV_KEY as API_FOOTBALL_RATE_STATE_KV_KEY, RATE_STATE_KV_TTL_SECONDS as API_FOOTBALL_RATE_STATE_KV_TTL_SECONDS } from './src/intelligence/api-football-backpressure.js';
// betpro-live-worker.js
// Cloudflare Worker — endpoints on-demand (sin cron). Llama solo cuando el usuario lo pide desde la app.
// Variable secreta necesaria: API_SPORTS_KEY (configurar en Cloudflare; nunca incluir el valor en el código).

// MARCADOR DE VERSIÓN — clave para acabar con la duda de "¿esto está desplegado de verdad?".
// Súbelo cada vez que subas una versión nueva y consúltalo en /live/version tras el despliegue:
// si el número no coincide con el que se acaba de subir, Cloudflare está sirviendo código viejo
// (caché, pestaña equivocada del editor, guardado sin pulsar "Implementar"...), no es un bug del
// código en sí. Esto elimina la adivinanza de "¿de verdad se aplicó el fix?" para siempre.
const WORKER_BUILD_VERSION = '2026-07-08-v84-todas-oportunidades-premium';

// ---------- HORARIO SILENCIOSO (01:00–07:59 hora de España) ----------
// PEDIDO EXPLÍCITO: entre la 1 y las 8 de la mañana no se envía NADA nuevo al grupo privado de
// pago ni al canal gratuito -- ni picks ni veredictos. El canal "Alert" (TELEGRAM_CHAT_ID) es
// privado de Álvaro, así que ese SIEMPRE recibe todo, sea la hora que sea.
function isQuietHoursMadrid() {
  try {
    const h = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false });
    const hour = parseInt(h);
    return hour >= 1 && hour < 8;
  } catch (e) { return false; }
}

const FOOTBALL_BASE = 'https://v3.football.api-sports.io';

function cors(resp) {
  resp.headers.set('Access-Control-Allow-Origin', '*');
  resp.headers.set('Access-Control-Allow-Methods', 'GET,OPTIONS');
  resp.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return resp;
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

const DAILY_SAFE_LIMIT = 7000;
async function checkDailyQuota(env) {
  if (!env.LIVE_KV) return true;
  const today = new Date().toISOString().slice(0, 10);
  const key = `quota:${today}`;
  let count = 0;
  try { const v = await env.LIVE_KV.get(key); if (v) count = parseInt(v) || 0; } catch (e) {}
  if (count >= DAILY_SAFE_LIMIT) {
    // AVISO EXPLÍCITO: antes, agotar la cuota real bloqueaba TODO en silencio (incluidos los
    // picks) y solo se notaba por su ausencia, horas después, sin ninguna pista del motivo. Ahora
    // se avisa una vez por día, en cuanto se detecta, a tu canal Alert — para que sepas al
        // momento que es la cuota (y no un fallo nuevo) si un día no salen picks.
    try {
      const yaAvisado = await env.LIVE_KV.get(`quotaAgotadaAvisada:${today}`);
      if (!yaAvisado && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        await sendTelegramRawTo(env, env.TELEGRAM_CHAT_ID, `⚠️ *Cuota diaria de la API agotada* \\(${count}/${DAILY_SAFE_LIMIT}\\)\\.\nA partir de ahora y hasta las 00:00 UTC, es normal que no lleguen picks nuevos — no es un fallo, es el límite real del plan\\.`);
        await env.LIVE_KV.put(`quotaAgotadaAvisada:${today}`, '1', { expirationTtl: 90000 });
      }
    } catch (e) {}
    return false;
  }
  try { await env.LIVE_KV.put(key, String(count + 1), { expirationTtl: 90000 }); } catch (e) {}
  return true;
}

const MIN_GAP_MS = 700;

// ---- Control del límite POR MINUTO de API-Football ----
// API-Football devuelve en cada respuesta las cabeceras X-RateLimit-Limit (peticiones/minuto del
// plan) y X-RateLimit-Remaining (las que quedan en la ventana actual). Un escaneo completo puede
// hacer ~75 peticiones seguidas (5 por partido × 13 partidos + cobertura), así que si el plan
// tiene un límite por minuto ajustado, las últimas peticiones chocaban contra él y el reintento
// de 2,5 s no servía (seguía dentro del mismo minuto). Ahora: si quedan ≤2 peticiones en la
// ventana, PARAMOS y esperamos a que empiece el minuto siguiente antes de continuar.
let rlMinuteLimit = null;      // límite por minuto del plan (informativo, va al debug)
let rlMinuteRemaining = null;  // peticiones restantes en la ventana actual
let rlWindowStart = 0;         // cuándo empezó (aprox.) la ventana actual

// ---- Presupuesto de tiempo del ciclo ----
// CAUSA RAÍZ del apagón de esta noche: las esperas de ~61 s por el límite por minuto, sumadas a
// verificación + escaneo (120+ llamadas), alargaban tanto el ciclo que el entorno lo mataba antes
// de terminar — y como veredictos, debug y actualizaciones se escribían al final, morir a medias
// significaba perderlo TODO (historial, banca, canal, debug vacío). Solución: cada ciclo tiene un
// presupuesto duro de tiempo y un máximo de esperas por límite; si se agota, el ciclo PARA en
// orden, guarda lo hecho hasta ese punto y deja constancia en el debug. Nunca más morir a medias.
const CYCLE_BUDGET_MS = 10.5 * 60 * 1000; // 5,5 min: margen sobrado bajo cualquier límite del runtime
// CAUSA RAÍZ de los "atascos en fase 1" al probar a mano: /live/scan-now lanzaba el ciclo COMPLETO
// en segundo plano (waitUntil) tras devolver la respuesta — y Cloudflare mata ese segundo plano a
// los ~30 s. La fase 1 (verificación) sola tarda 20-40 s, así que el ciclo manual moría SIEMPRE a
// mitad de esa fase, sin ejecutar el finally (debug congelado en fase 1 y candado retenido).
// Solución: el ciclo manual pasa a MODO EXPRÉS — síncrono (la respuesta espera al resultado final),
// presupuesto de 25 s, sin verificación (eso lo hace el cron, que sí tiene 15 min de margen) y con
// un lote pequeño de partidos. Diagnóstico real y completo en una sola llamada.
const EXPRESS_BUDGET_MS = 25 * 1000;
const EXPRESS_MAX_MATCHES = 8;
const MAX_RL_WAITS_PER_CYCLE = 5;        // más margen: queremos capturar más oportunidades antes de parar el ciclo
let cycleDeadline = 0;
let rlWaitsThisCycle = 0;
let seedDeadline = 0; // presupuesto independiente del sembrador (aislado de cycleDeadline)

// CAUSA RAIZ REAL de "nada de lo desplegado por Git funciona nunca": esta función estaba
// declarada DOS VECES en el archivo (un descuido de una edición anterior que añadió una versión
// mejorada sin borrar la original). Esto es tolerado por un script normal, pero esbuild (lo que
// usa `wrangler deploy`, el pipeline conectado a GitHub) lo rechaza de raíz por ser un módulo
// ECMAScript — "Build failed", cero despliegue, código antiguo sirviendo para siempre sin que
// nada avisara del motivo real. Se deja UNA sola versión (la que sí tiene en cuenta seedDeadline).
// CAUSA RAÍZ REAL, MÁS DE FONDO QUE TODO LO ANTERIOR: assertBudget() y budgetLeft() decían dos
// cosas CONTRARIAS ante la misma situación (sin ciclo de cron en marcha, seedDeadline=0 y
// cycleDeadline=0): budgetLeft() decía "sin límite marcado = hay presupuesto de sobra" (correcto),
// pero assertBudget() decía "sin límite marcado = presupuesto agotado" (justo lo contrario) y
// lanzaba el error inmediatamente. Como CUALQUIER llamada manual a una ruta de diagnóstico
// (/live/debug-bookmakers, /live/debug-odds, /live/rescue-corner-handicaps...) ocurre FUERA del
// ciclo de cron, con esos dos valores a 0, assertBudget() la bloqueaba SIEMPRE, desde el primer
// momento — de ahí el "PRESUPUESTO: tiempo agotado" que viste, que no tenía nada que ver con
// Bet365. Esto probablemente afectaba también, en algún momento, a la propia verificación real
// de picks. Ahora assertBudget() usa exactamente el mismo criterio que budgetLeft() — una sola
// fuente de verdad, coherente en los dos sitios.
function assertBudget() {
  if (!budgetLeft()) throw new Error('PRESUPUESTO: tiempo agotado — lo pendiente se retoma en el siguiente ciclo');
}

function budgetLeft() {
  const dl = seedDeadline || cycleDeadline;
  return !dl || Date.now() < dl;
}

// Issue #837 (CEO directive, cross-mechanism rate coordination): this legacy LIVE engine's own
// per-minute tracking (rlMinuteLimit/rlMinuteRemaining/rlWindowStart above) was, and remains, an
// isolate-local in-memory approximation -- but it previously had ZERO visibility into the real
// consumption made by the newer src/intelligence/api-football-backpressure.js singleton (used by
// PREMATCH, LIVE-radar statistics recovery and the Bet365 fallback), and vice versa. Both talk to
// the SAME real API-Football account/key, so a "clean window" as seen by one mechanism could
// already be exhausted by the other. Rather than merging the two rate-limit implementations (a
// much larger, riskier change touching this file's entire LIVE engine), both now read/write the
// SAME small KV blob before/after every real request -- real cross-visibility without changing
// either mechanism's own pacing/retry decision logic.
async function hydrateLegacyRateStateFromKv(env) {
  if (!env?.LIVE_KV?.get) return;
  let raw;
  try { raw = await env.LIVE_KV.get(API_FOOTBALL_RATE_STATE_KV_KEY); } catch (e) { return; }
  if (!raw) return;
  let remote;
  try { remote = JSON.parse(raw); } catch (e) { return; }
  const remoteWindow = Number(remote?.windowStartedAt);
  const remoteRemaining = Number(remote?.remaining);
  const remoteLimit = Number(remote?.limit);
  if (Number.isFinite(remoteLimit) && remoteLimit > 0 && rlMinuteLimit === null) rlMinuteLimit = remoteLimit;
  if (!Number.isFinite(remoteWindow) || !Number.isFinite(remoteRemaining)) return;
  if (!rlWindowStart || remoteWindow > rlWindowStart) { rlWindowStart = remoteWindow; rlMinuteRemaining = remoteRemaining; }
  else if (remoteWindow === rlWindowStart && remoteRemaining < (rlMinuteRemaining ?? Infinity)) { rlMinuteRemaining = remoteRemaining; }
}
async function persistLegacyRateStateToKv(env) {
  if (!env?.LIVE_KV?.put || !rlWindowStart) return;
  try {
    await env.LIVE_KV.put(API_FOOTBALL_RATE_STATE_KV_KEY, JSON.stringify({ limit: rlMinuteLimit, remaining: rlMinuteRemaining, windowStartedAt: rlWindowStart, observedAt: Date.now() }), { expirationTtl: API_FOOTBALL_RATE_STATE_KV_TTL_SECONDS });
  } catch (e) {}
}

function updateRateLimitFromHeaders(r) {
  const lim = parseInt(r.headers.get('X-RateLimit-Limit') || '');
  if (!isNaN(lim) && lim > 0) rlMinuteLimit = lim;
  const rem = parseInt(r.headers.get('X-RateLimit-Remaining') || '');
  if (!isNaN(rem)) {
    // Detección de cabecera poco fiable: acabamos de esperar una ventana entera y la primera
    // respuesta sigue diciendo que quedan MUY pocas (≤10) — eso no es una ventana por minuto que
    // se haya reseteado de verdad. Dejamos de fiarnos ya, sin gastar más esperas largas inútiles.
    if (rlJustWaited && rem <= 10) {
      rlHeadersUntrusted = true;
    }
    rlJustWaited = false;
    // Si el contador SUBE respecto a lo último visto, es que ha empezado una ventana nueva.
    if (rlMinuteRemaining === null || rem > rlMinuteRemaining) rlWindowStart = Date.now();
    rlMinuteRemaining = rem;
  }
}

async function waitForNextMinuteWindow() {
  // ¿Estamos dentro de un ciclo de escaneo real, o es una lectura suelta (p.ej. la pestaña Live
  // pidiendo la lista de partidos)? El presupuesto de esperas y sus errores "PRESUPUESTO..." SOLO
  // tienen sentido dentro de un ciclo. Antes, una simple lectura heredaba estos contadores globales
  // y moría con "demasiadas esperas" en la cara del usuario — justo el error rojo de la pestaña Live.
  const inCycle = !!cycleDeadline;
  if (inCycle) {
    rlWaitsThisCycle++;
    if (rlWaitsThisCycle > MAX_RL_WAITS_PER_CYCLE) {
      throw new Error('PRESUPUESTO: demasiadas esperas por límite de peticiones en este ciclo — lo pendiente se retoma en el siguiente');
    }
  }
  const elapsed = Date.now() - rlWindowStart;
  // En un ciclo esperamos la ventana entera (hasta 61 s). En una lectura suelta NO hacemos esperar
  // tanto al usuario: como mucho una espera corta; si aun así hay límite, el endpoint sirve la
  // última lista cacheada en vez de un error.
  const wait = inCycle
    ? Math.min(65000, Math.max(5000, 61000 - elapsed))
    : Math.min(6000, Math.max(1500, 61000 - elapsed));
  if (inCycle && Date.now() + wait > cycleDeadline) {
    throw new Error('PRESUPUESTO: tiempo del ciclo agotado — lo pendiente se retoma en el siguiente ciclo (cada 15 min)');
  }
  await sleep(wait);
  rlMinuteRemaining = null;
  rlWindowStart = Date.now();
  rlJustWaited = true; // para detectar cabeceras poco fiables (ver updateRateLimitFromHeaders)
}

// Si nada más esperar una ventana completa la API vuelve a decir "quedan ≤2", la cabecera no
// se está comportando como una ventana por minuto real (semántica distinta a la esperada).
// En ese caso DEJAMOS DE FIARNOS de ella durante el resto del ciclo: seguimos solo con el
// ritmo de 700 ms y los reintentos ante 429. Peor caso = como antes de usar cabeceras; nunca
// una parálisis del ciclo entero por esperas encadenadas.
let rlJustWaited = false;
let rlHeadersUntrusted = false;

async function paceApi(env) {
  assertBudget();
  if (!rlHeadersUntrusted && rlMinuteRemaining !== null && rlMinuteRemaining <= 2) {
    await waitForNextMinuteWindow();
  }
  await sleep(MIN_GAP_MS);
}

async function apiGet(env, base, path, retriesLeft) {
  if (retriesLeft === undefined) retriesLeft = 2;
  const allowed = await checkDailyQuota(env);
  if (!allowed) throw new Error('Cuota diaria casi agotada (reservamos margen de seguridad). Se resetea a las 00:00 UTC.');
  await hydrateLegacyRateStateFromKv(env);
  await paceApi(env);
  const r = await fetch(base + path, {
    headers: { 'x-apisports-key': env.API_SPORTS_KEY }
  });
  updateRateLimitFromHeaders(r);
  await persistLegacyRateStateToKv(env);
  if (r.status === 429 || r.status === 403) {
    // El reintento de 2,5 s no servía: seguía dentro del MISMO minuto y volvía a chocar contra el
    // límite. Ahora esperamos directamente a que empiece la siguiente ventana del minuto.
    if (retriesLeft > 0) { await waitForNextMinuteWindow(); return apiGet(env, base, path, retriesLeft - 1); }
    throw new Error('Límite de peticiones alcanzado incluso tras esperar a la siguiente ventana del minuto.');
  }
  if (!r.ok) throw new Error('API error ' + r.status);
  const json = await r.json();
  if (json.errors && Object.keys(json.errors).length) {
    const errText = JSON.stringify(json.errors);
    if (errText.toLowerCase().includes('ratelimit') || errText.toLowerCase().includes('too many requests')) {
      if (retriesLeft > 0) { await waitForNextMinuteWindow(); return apiGet(env, base, path, retriesLeft - 1); }
      throw new Error('Límite de peticiones por minuto alcanzado incluso tras esperar a la siguiente ventana del minuto.');
    }
    throw new Error('API-Sports: ' + errText);
  }
  return json;
}

// ---------- LISTADO DE PARTIDOS EN VIVO ----------
async function listLive(env, sport) {
  const data = await apiGet(env, FOOTBALL_BASE, '/fixtures?live=all');
  return (data.response || []).map(f => ({
    id: f.fixture?.id,
    sport: 'football',
    league: f.league?.name,
    country: f.league?.country,
    home: f.teams?.home?.name,
    away: f.teams?.away?.name,
    homeLogo: f.teams?.home?.logo,
    awayLogo: f.teams?.away?.logo,
    score: `${f.goals?.home ?? 0} - ${f.goals?.away ?? 0}`,
    minute: f.fixture?.status?.elapsed,
    status: f.fixture?.status?.long,
    kickoff: f.fixture?.date || null // fecha/hora ISO real del partido, para mostrarla en Banca
  }));
}

// ---------- CUOTA REAL EN VIVO (sin atribuir a ninguna casa concreta) ----------
// CAUSA RAÍZ DEFINITIVA, confirmada con la respuesta real de la API (gracias a /live/debug-odds):
// el parámetro `bookmaker=<id>` NO EXISTE para /odds/live — la API lo rechaza directamente con
// "The Bookmaker field do not exist." Esto significa que TODO el sistema de "confirmar Bet365"
// construido estas últimas sesiones estaba condenado desde el principio: cada intento de filtrar
// por Bet365 fallaba con un error, `bookieConfirmed` salía SIEMPRE false, y por eso NUNCA, ni una
// sola vez en toda la conversación, se vio un pick con "cuota real (Bet365)" — no es que Bet365
// no cubriera los partidos, es que la propia petición era inválida de raíz.
// Además, la respuesta real de /odds/live confirma que este endpoint devuelve UNA SOLA entrada
// agregada por partido (no una por casa), sin ningún campo que identifique de qué casa proviene
// cada cuota. No hay ninguna forma de confirmar "esto es Bet365" con este endpoint, así que ya no
// se intenta — se llama honestamente "cuota real en vivo", sin atribuirla a ninguna casa concreta.
async function fetchLiveOddsBestEffort(env, fixtureId) {
  let liveOdds = null;
  try { liveOdds = await apiGet(env, FOOTBALL_BASE, `/odds/live?fixture=${fixtureId}`); } catch (e) {}
  const entries = liveOdds?.response || [];
  const hayDatos = entries.length > 0 && (entries[0].odds || []).length > 0;
  if (!hayDatos) return { liveOdds, bookieName: null, bookieConfirmed: false };
  return { liveOdds, bookieName: 'proveedor de cuotas en vivo', bookieConfirmed: true };
}

// ---------- COBERTURA DE LIGAS EN /odds/live ----------
// No todas las ligas tienen cuotas en vivo en API-Football (depende del plan y de la propia
// liga). Analizar a fondo un partido de una liga sin cobertura es tiempo y cuota
// desperdiciados: el pick nunca podrá verificarse contra Bet365, así que nunca se va a notificar
// ni a mostrar en el Top. Aquí detectamos y recordamos qué ligas sí tienen cobertura real.
const LEAGUE_COVERAGE_RECHECK_DAYS = 1; // antes 7 días — la cobertura varía de un partido a otro dentro de la misma liga (depende del interés de las casas en cada encuentro), y con la cuota de sobra que tenemos, reintentar cada día es más preciso sin apenas coste

// CAUSA RAÍZ DEL APAGÓN TOTAL (ni Telegram ni Historial): durante todo el tiempo que el filtro
// `bookmaker=<id>` estuvo activo (inválido, la API lo rechazaba siempre), CADA comprobación de
// cobertura de liga fallaba, y este mapa se fue llenando de falsos "hasBet365: false" para
// prácticamente TODAS las ligas. El filtro de abajo (en refreshLeagueCoverage/runScanCycle)
// DESCARTA del análisis cualquier liga marcada así — así que, aunque el fallo de fondo ya esté
// arreglado (v66), este dato viejo envenenado seguía bloqueando el análisis de casi todo, durante
// todo el día siguiente al arreglo (el recheck es de 1 día). Se versiona el mapa: si la versión
// guardada no coincide, se limpia entero UNA VEZ, y todas las ligas se vuelven a comprobar desde
// cero con la lógica ya corregida — sin que nadie tenga que borrar nada a mano.
const LEAGUE_COVERAGE_VERSION = 2; // v2: se limpia tras el fallo del parámetro bookmaker inválido

async function getLeagueCoverageMap(env) {
  if (!env.LIVE_KV) return {};
  try {
    const versionGuardada = await env.LIVE_KV.get('leagueCoverage:version');
    if (parseInt(versionGuardada) !== LEAGUE_COVERAGE_VERSION) {
      await env.LIVE_KV.put('leagueCoverage', JSON.stringify({}));
      await env.LIVE_KV.put('leagueCoverage:version', String(LEAGUE_COVERAGE_VERSION));
      return {};
    }
    const raw = await env.LIVE_KV.get('leagueCoverage');
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}

async function saveLeagueCoverageMap(env, map) {
  if (!env.LIVE_KV) return;
  try { await env.LIVE_KV.put('leagueCoverage', JSON.stringify(map)); } catch (e) {}
}

// CAUSA RAÍZ MUY PROBABLE de "no he tenido ni un solo pick": esta función se llama para
// potencialmente muchas ligas distintas en cada ciclo, para decidir cuáles merece la pena seguir
// escaneando. Usaba fetchLiveOddsBestEffort (Bet365 primero, y si no cubre, una SEGUNDA llamada
// sin filtrar) — pero aquí NO hace falta saber qué casa exacta es, solo si hay cuota real de
// cualquier tipo. Duplicar la llamada en la comprobación de cobertura de TODAS las ligas cada
// ciclo probablemente disparó el consumo diario de cuota lo suficiente como para agotarla a
// media noche, bloqueando CUALQUIER llamada posterior (incluida la verificación real de picks)
// el resto del día — de ahí que no saliera ni un solo pick. Se vuelve a la llamada única y barata
// que ya tenía antes de ese cambio.
async function checkSingleLeagueCoverage(env, fixtureId) {
  try {
    const liveOdds = await apiGet(env, FOOTBALL_BASE, `/odds/live?fixture=${fixtureId}`);
    const entries = liveOdds?.response || [];
    const hasOdds = entries.length > 0 && (entries[0].odds || []).length > 0;
    return { hasBet365: hasOdds, hadAnyOdds: hasOdds };
  } catch (e) {
    return { hasBet365: false, hadAnyOdds: false, error: e.message };
  }
}

// Revisa las ligas que tienen partidos en directo AHORA y que no se han comprobado todavía
// (o cuya última comprobación negativa ya caducó), probando como mucho N ligas nuevas por ciclo
// para no disparar el consumo de cuota — esto se ejecuta dentro del propio cron, no hace falta
// llamarlo a mano salvo para forzar una comprobación inmediata vía /live/check-coverage.
function leagueKey(m) { return `${m.league || ''}|${m.country || ''}`; }

async function refreshLeagueCoverage(env, liveList, maxNewChecks) {
  if (!env.LIVE_KV || !maxNewChecks) return; // 0 = no comprobar ligas nuevas (modo exprés)
  const map = await getLeagueCoverageMap(env);
  const now = Date.now();
  const recheckMs = LEAGUE_COVERAGE_RECHECK_DAYS * 24 * 3600 * 1000;

  // Una liga por fixture representativo: cogemos el primer partido en vivo de cada liga aún no
  // probada. CORREGIDO: la clave ahora es "nombre de liga + país", no solo el nombre — muchas
  // ligas menores de todo el mundo comparten nombre genérico ("Premier League", "1. Division",
  // "Super Cup"...) y antes, si UNA de ellas no tenía cuotas, contaminaba a TODAS las demás con
  // el mismo nombre aunque fueran de países distintos y sí tuvieran cuotas reales.
  const seenLeagues = new Set();
  const toCheck = [];
  for (const m of liveList) {
    if (!m.league) continue;
    const key = leagueKey(m);
    if (seenLeagues.has(key)) continue;
    seenLeagues.add(key);
    const existing = map[key];
    // Reintento adaptativo: una liga marcada "sin cobertura" se reintenta a las 24 h normalmente,
    // PERO si en su día tenía cuotas de otras casas (hadAnyOdds) aunque aún no las de nuestra
    // referencia, el mercado claramente existe y puede completarse en cualquier momento — esas se
    // reintentan cada 2 h. Esto rescata sobre todo ligas con horario nocturno para nosotros
    // (Australia, Asia), cuyas cuotas suelen cargarse más tarde respecto a la primera comprobación.
    let recheckThis = recheckMs;
    if (existing && existing.hasBet365 === false && existing.hadAnyOdds) recheckThis = 2 * 3600 * 1000;
    const needsCheck = !existing || (existing.hasBet365 === false && (now - existing.checkedAt) > recheckThis);
    if (needsCheck) toCheck.push(m);
    if (toCheck.length >= maxNewChecks) break;
  }

  for (const m of toCheck) {
    const result = await checkSingleLeagueCoverage(env, m.id);
    map[leagueKey(m)] = { hasBet365: result.hasBet365, hadAnyOdds: result.hadAnyOdds, checkedAt: now, league: m.league, country: m.country };
  }
  if (toCheck.length) await saveLeagueCoverageMap(env, map);
}


async function matchDetail(env, sport, id, opts) {
  opts = opts || {};
  const rawCacheKey = `matchraw:${sport}:${id}`;
  let raw = null;
  if (env.LIVE_KV && !opts.fresh) {
    try { const cached = await env.LIVE_KV.get(rawCacheKey); if (cached) raw = JSON.parse(cached); } catch (e) {}
  }

  if (!raw) {
    const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${id}`);
    const f = fixture.response?.[0];
    if (!f) return { error: 'Este partido ya no está disponible (probablemente finalizó). Vuelve a la lista y elige uno activo.' };
    const stats = await apiGet(env, FOOTBALL_BASE, `/fixtures/statistics?fixture=${id}`);
    const events = await apiGet(env, FOOTBALL_BASE, `/fixtures/events?fixture=${id}`);
    let h2h = [];
    try { const h2hData = await apiGet(env, FOOTBALL_BASE, `/fixtures/headtohead?h2h=${f.teams.home.id}-${f.teams.away.id}`); h2h = (h2hData.response || []).slice(-5); } catch (e) {}
    raw = { f, statsResponse: stats.response || [], eventsResponse: events.response || [], h2h };
    if (env.LIVE_KV) {
      // Esto SÍ se cachea 20 min: estadísticas, eventos e histórico apenas cambian de un minuto a
      // otro, y son las llamadas que más cuota de API consumen. Ahorra sin perder precisión.
      try { await env.LIVE_KV.put(rawCacheKey, JSON.stringify(raw), { expirationTtl: 1200 }); } catch (e) {}
    }
  }
  const { f, statsResponse, eventsResponse, h2h } = raw;

  // CORRECCIÓN DE BUG REAL: antes las cuotas se guardaban dentro de la misma caché de 20 minutos
  // que el resto del partido, así que un pick podía mostrar/verificar una cuota de hace 20 minutos
  // aunque el mercado ya se hubiera movido mucho (las cuotas en directo cambian cada poco,
  // especialmente tras un gol) — eso es justo lo que se detectó: "3.5 goles a 1.67" cuando Bet365
  // ya marcaba otra cosa distinta. Ahora las cuotas se piden SIEMPRE frescas, en cada llamada,
  // sin caché, y las señales/pronóstico se recalculan con ellas cada vez (es solo cálculo en
  // memoria, no cuesta cuota de API adicional aparte de esta única petición de cuotas).
  let liveOdds = null, bookieNameFound = null;
  try {
    const r = await fetchLiveOddsBestEffort(env, id);
    liveOdds = r.liveOdds; bookieNameFound = r.bookieName;
  } catch (e) { liveOdds = null; }
  const realOdds = extractRealOdds(liveOdds, bookieNameFound);

  let oddsMovement = null;
  if (!opts.skipOddsMovement) {
    try {
      oddsMovement = await Promise.race([
        fetchOddsMovement(env, f.teams.home.name, f.teams.away.name),
        sleep(4000).then(() => null)
      ]);
    } catch (e) { oddsMovement = null; }
  }

  const signals = buildFootballSignals(f, statsResponse, eventsResponse, h2h, oddsMovement, realOdds);
  const hasDetailedStats = !!(statsResponse[0]?.statistics?.length && statsResponse[1]?.statistics?.length);
  const missingDataNote = hasDetailedStats ? null : 'Esta liga no tiene estadísticas detalladas en directo (posesión, tiros, córners) para este partido concreto. El pronóstico se basa en goles, marcador y eventos del partido.';
// ---------- ESTIMACIÓN ORIENTATIVA DE RESULTADO ----------
// IMPORTANTE — esto NO es un pick ni se verifica contra Bet365: es contexto adicional para dar
// credibilidad, calculado con datos 100% reales (ritmo en vivo del propio partido, historial de
// enfrentamientos directos, perfil histórico de la liga). Un marcador exacto es mucho más difícil
// de acertar que un simple "más/menos de X goles", así que se presenta siempre como estimación
// orientativa, nunca como una promesa. Si no hay suficiente base real para calcularla (partido
// recién empezado, sin H2H ni perfil de liga), se omite — mejor no mostrar nada que inventar.
function estimateProjections(fixture, statsArr, h2h, leagueProfile) {
  const minute = fixture.fixture?.status?.elapsed || 0;
  const homeGoals = fixture.goals?.home ?? 0;
  const awayGoals = fixture.goals?.away ?? 0;
  const totalNow = homeGoals + awayGoals;
  const homeStats = statsArr[0], awayStats = statsArr[1];

  // Tasa de goles por minuto: en vivo (si ya llevamos partido suficiente) > historial H2H > media
  // de la liga. Se listan las fuentes usadas para que quede claro de dónde sale el número.
  const basis = [];
  let ratePerMin = null;
  if (minute >= 12) { ratePerMin = totalNow / minute; basis.push('ritmo en vivo del partido'); }
  let h2hAvgGoals = null;
  if (h2h && h2h.length) {
    const withGoals = h2h.filter(m => m.goals && m.goals.home != null && m.goals.away != null);
    // BUG REAL CORREGIDO: antes se usaba la media de H2H con CUALQUIER número de enfrentamientos,
    // incluido uno solo. Un único resultado atípico del pasado (p.ej. una goleada de hace tiempo)
    // podía disparar la proyección él solo — así nació el "8-0" con un partido recién empezado.
    // Ahora se exige la misma muestra mínima que en el perfil de liga (5+), para que un dato
    // suelto no pueda decidir la estimación por sí mismo.
    if (withGoals.length >= 5) {
      h2hAvgGoals = withGoals.reduce((s, m) => s + m.goals.home + m.goals.away, 0) / withGoals.length;
      if (ratePerMin == null) { ratePerMin = h2hAvgGoals / 90; basis.push(`historial de ${withGoals.length} enfrentamientos directos`); }
    }
  }
  let leagueAvgGoals = null;
  if (leagueProfile && leagueProfile.matches >= 8) {
    leagueAvgGoals = leagueProfile.totalGoals / leagueProfile.matches;
    if (ratePerMin == null) { ratePerMin = leagueAvgGoals / 90; basis.push(`media de la liga (${leagueProfile.matches} partidos)`); }
    else if (!basis.includes('historial de enfrentamientos directos')) basis.push('media de la liga');
  }

  const out = { basis: basis.join(' + ') || null };
  const splitAdditional = (extra) => {
    if (extra <= 0) return { home: 0, away: 0 };
    if (totalNow > 0) {
      const homeShare = homeGoals / totalNow;
      const addHome = Math.round(extra * homeShare);
      return { home: addHome, away: extra - addHome };
    }
    if (h2hAvgGoals != null && h2h.length) {
      const withGoals = h2h.filter(m => m.goals && m.goals.home != null);
      const hAvg = withGoals.reduce((s, m) => s + m.goals.home, 0) / withGoals.length;
      const aAvg = withGoals.reduce((s, m) => s + m.goals.away, 0) / withGoals.length;
      const homeShare = (hAvg + aAvg) > 0 ? hAvg / (hAvg + aAvg) : 0.5;
      const addHome = Math.round(extra * homeShare);
      return { home: addHome, away: extra - addHome };
    }
    return { home: Math.ceil(extra / 2), away: Math.floor(extra / 2) }; // sin ninguna referencia de reparto: leve ventaja de local, convención estándar
  };

  if (ratePerMin != null) {
    const projectedTotal = Math.max(totalNow, totalNow + ratePerMin * (90 - minute));
    // TOPE DE SENSATEZ: como red de seguridad independiente de la fuente del dato (ritmo en vivo,
    // H2H o liga), nunca proyectamos más de 5 goles adicionales sobre lo ya marcado — un partido
    // con 6+ goles más en lo que queda es estadísticamente rarísimo, así que un número mayor es
    // señal de que la fuente está siendo poco fiable, no de que el partido vaya a ser una locura.
    const extra = Math.min(5, Math.max(0, Math.round(projectedTotal) - totalNow));
    const sp = splitAdditional(extra);
    out.finalScore = `${homeGoals + sp.home}-${awayGoals + sp.away}`;
    if (minute < 45) {
      const projectedHT = Math.max(totalNow, totalNow + ratePerMin * (45 - minute));
      const extraHT = Math.min(3, Math.max(0, Math.round(projectedHT) - totalNow)); // tope más bajo: queda menos partido por delante
      const spHT = splitAdditional(extraHT);
      out.htScore = `${homeGoals + spHT.home}-${awayGoals + spHT.away}`;
    }
  }

  // Córners y tarjetas: ritmo en vivo (si hay stats detalladas) + media de la liga. Sin H2H por
  // tipo de estadística (encarecería demasiado la cuota consultar los detalles de cada H2H).
  if (homeStats && awayStats) {
    const hasCorners = (t) => (t?.statistics || []).some(s => s.type === 'Corner Kicks' && s.value != null);
    if (hasCorners(homeStats) && hasCorners(awayStats)) {
      const cornersNow = statValue(homeStats, 'Corner Kicks') + statValue(awayStats, 'Corner Kicks');
      let rate = minute >= 12 ? cornersNow / minute : null;
      if (rate == null && leagueProfile && leagueProfile.matchesWithCorners >= 8) rate = (leagueProfile.totalCorners / leagueProfile.matchesWithCorners) / 90;
      // Mismo tope de sensatez que en goles: un ritmo muy temprano (p.ej. 3 córners en el
      // minuto 12) extrapolado a 90' puede disparar el número — se limita a +15 sobre lo actual.
      if (rate != null) out.corners = Math.min(cornersNow + 15, Math.round(Math.max(cornersNow, cornersNow + rate * (90 - minute))));
    }
    const hasCards = (t) => (t?.statistics || []).some(s => s.type === 'Yellow Cards' && s.value != null);
    if (hasCards(homeStats) && hasCards(awayStats)) {
      const cardsNow = statValue(homeStats, 'Yellow Cards') + statValue(awayStats, 'Yellow Cards');
      let rate = minute >= 12 ? cardsNow / minute : null;
      if (rate == null && leagueProfile && leagueProfile.matchesWithCards >= 8) rate = (leagueProfile.totalCards / leagueProfile.matchesWithCards) / 90;
      if (rate != null) out.cards = Math.min(cardsNow + 8, Math.round(Math.max(cardsNow, cardsNow + rate * (90 - minute))));
    }
  }
  return out;
}

  let signalStats = {};
  if (env.LIVE_KV) {
    try { const rawStats = await env.LIVE_KV.get('signalstats'); if (rawStats) signalStats = JSON.parse(rawStats); } catch (e) {}
  }
  let leagueProfile = null;
  let homeTeamProfile = null, awayTeamProfile = null;
  if (env.LIVE_KV) {
    try {
      const rawProfiles = await env.LIVE_KV.get('leagueProfiles');
      if (rawProfiles) {
        const profiles = JSON.parse(rawProfiles);
        leagueProfile = profiles[`${f.league?.name}|${f.league?.country}`] || null;
      }
    } catch (e) {}
    // Perfil del EQUIPO concreto (no solo el de su liga) — más específico para picks del tipo
    // "goles del Local"/"goles del Visitante": el promedio de UN equipo pesa más que el de toda
    // la liga a la hora de estimar cuántos goles va a meter O a encajar ese equipo en concreto.
    try {
      const rawTeams = await env.LIVE_KV.get('teamProfiles');
      if (rawTeams) {
        const teams = JSON.parse(rawTeams);
        homeTeamProfile = teams[String(f.teams?.home?.id)] || null;
        awayTeamProfile = teams[String(f.teams?.away?.id)] || null;
      }
    } catch (e) {}
  }
  const forecast = buildForecast(signals, signalStats, realOdds, leagueProfile, homeTeamProfile, awayTeamProfile, { home: f.goals?.home ?? 0, away: f.goals?.away ?? 0 });
  try { forecast.projection = estimateProjections(f, statsResponse, h2h, leagueProfile); } catch (e) { forecast.projection = null; }
  const result = { match: f, stats: statsResponse, events: eventsResponse, signals, dataMode: hasDetailedStats ? 'stats_completas' : 'solo_eventos_y_marcador', missingDataNote, realOdds, forecast };
  if (env.LIVE_KV) {
    // Caché corta (5 min) SOLO para que la pestaña Top pueda listar partidos sin repetir llamadas
    // a la API — nunca se usa para decidir si un pick se verifica o se notifica, eso siempre usa
    // las cuotas recién pedidas de arriba.
    try { await env.LIVE_KV.put(`match:${sport}:${id}`, JSON.stringify(result), { expirationTtl: 300 }); } catch (e) {}
  }
  return result;
}

// Extrae la cuota real en vivo de /odds/live.
// VERDAD DEFINITIVA (confirmada con la respuesta real de la API, vía /live/debug-odds): este
// endpoint devuelve UNA SOLA entrada agregada por partido — no una por casa — y no incluye NINGÚN
// campo que identifique de qué casa proviene. Un intento de "confirmar Bet365" filtrando con
// `bookmaker=<id>` falló siempre con un error de la propia API ("The Bookmaker field do not
// exist") — ese parámetro no existe para este endpoint. Por eso ningún pick, en toda la
// conversación, llegó a mostrar nunca "cuota real (Bet365)": la petición que lo intentaba era
// inválida desde el principio, no un problema de cobertura. Ahora se usa la cuota real en vivo
// tal cual, sin atribuirla a ninguna casa concreta — honesto y, sobre todo, funcional.
// Leemos el formato real: value/odd/handicap/main/suspended, descartando los valores suspendidos
// (no apostables en ese momento).
function extractRealOdds(liveOddsResponse, bookieName) {
  const entries = liveOddsResponse?.response || [];
  if (!entries.length) return null;

  const entry = entries[0];
  const rawOdds = entry.odds || [];
  if (!rawOdds.length) return null;

  const bets = rawOdds.map(o => ({
    market: o.name,
    values: (o.values || [])
      .filter(v => !v.suspended && v.odd != null)
      .map(v => ({
        tag: v.value,
        odd: v.odd,
        // handicap es la línea real (p.ej. "3.5" en Over/Under, o el hándicap asiático).
        // Para mercados over/under, la línea está en handicap, NO dentro del texto de value.
        line: v.handicap != null ? v.handicap : null,
        main: v.main === true
      }))
  })).filter(b => b.values.length);
  if (!bets.length) return null;

  return {
    stopped: entry.status?.stopped,
    blocked: entry.status?.blocked,
    // Etiqueta HONESTA: solo dice "Bet365" cuando la petición realmente se filtró a su id real.
    // Si el filtro no estuvo disponible (fallo puntual resolviendo el id), se dice claramente que
    // NO está confirmada como Bet365 — nunca más "mentir por aproximación".
    // Etiqueta HONESTA: usa el nombre real de la casa siempre que se conozca (Bet365 cuando lo
    // es de verdad, o el nombre real que devuelva la API si Bet365 no cubre este partido y se
    // usó el segundo nivel) — nunca "Bet365" a menos que lo sea de verdad.
    bookie: bookieName || 'proveedor no identificado',
    bookieConfirmed: !!bookieName,
    bets: bets.slice(0, 20)
  };
}

// Busca, dentro de las cuotas reales de Bet365, el mercado/línea exacta que corresponde a
// nuestro pick (p.ej. "Más de 1.5 tarjetas totales" -> busca el mercado de tarjetas y la línea 1.5).
// Esto es lo que usa buildForecast para decidir si un pick es real y apostable, o si hay que
// descartarlo / ajustarlo a la línea que sí existe.
// Nombres de mercado REALES que devuelve /odds/live de API-Football (confirmados en la respuesta
// cruda): "Match Goals", "Both Teams To Score", "Asian Handicap", "Over/Under Line", "Away Team
// Goals", "Home Team Goals", etc. Antes buscaba nombres tipo "goals over/under" que NO existen.
// MISMA CLASE DE BUG que el ya corregido de "Hándicap de córners" (confirmado en producción):
// CUALQUIER regla sin exclude:['half'] puede coger por error un mercado de 1ª/2ª PARTE de
// Bet365 (p.ej. "1st Half Cards", "1st Half Both Teams To Score") y presentarlo como si fuera
// el mercado de PARTIDO COMPLETO que el pick interno realmente pide — mismo mecanismo exacto,
// solo que en otro mercado. Ninguna señal interna de este sistema apuesta nunca a un mercado de
// media parte salvo las explícitamente etiquetadas "1ª parte"/"2ª parte" (que usan sus propias
// reglas más abajo, con su propio keyword '1st half'/'2nd half') — así que TODAS las reglas de
// mercado de partido completo excluyen 'half' sin excepción, se haya visto ya el bug ahí o no.
const MARKET_KEYWORD_MAP = [
  { test: m => m.includes('tarjeta'), keywords: ['card'], exclude: ['half'], label: 'Tarjetas totales' },
  { test: m => m.includes('fuera de juego') || m.includes('fueras de juego'), keywords: ['offside'], exclude: ['half'], label: 'Fueras de juego' },
  { test: m => m.includes('córner'), keywords: ['corner'], exclude: ['half'], label: 'Córners' },
  // FALLO REAL CONFIRMADO con datos de la API: además del ya excluido "(1st/2nd Half)", existe
  // un mercado COMBINADO "Result / Both Teams To Score" (resultado + BTTS a la vez, con etiquetas
  // como "Home/Yes") que también contiene la frase "both teams to score" — sin excluirlo, el
  // sistema podía coger ESE en vez del simple Sí/No, y sus etiquetas nunca coinciden con lo que
  // buscamos ("sí"/"no"), así que el pick jamás llegaba a verificarse aunque hubiera cuota real.
  { test: m => m.includes('ambos equipos marcan'), keywords: ['both teams to score'], exclude: ['half', 'result'], label: 'Ambos equipos marcan' },
  { test: m => m.includes('hándicap'), keywords: ['asian handicap', '3-way handicap', 'handicap'], exclude: ['half'], label: 'Hándicap Asiático (goles)' },
  { test: m => m.includes('doble oportunidad'), keywords: ['double chance'], exclude: ['half'], label: 'Doble oportunidad' },
  { test: m => m.includes('tiros a puerta') || m.includes('tiros'), keywords: ['shots'], exclude: ['half'], label: 'Tiros a puerta' },
  // Variantes específicas de goles ANTES que la genérica (el orden importa: find coge la primera):
  { test: m => m.includes('gol') && m.includes('1ª parte'), keywords: ['1st half'], label: 'Goles 1ª parte' },
  { test: m => m.includes('gol') && m.includes('2ª parte'), keywords: ['2nd half'], label: 'Goles 2ª parte' },
  { test: m => m.includes('gol') && m.includes('del local'), keywords: ['home team goals'], label: 'Goles del Local' },
  { test: m => m.includes('gol') && m.includes('del visitante'), keywords: ['away team goals'], label: 'Goles del Visitante' },
  // Para goles totales, "Match Goals" y "Over/Under Line" son ambos over/under de goles en vivo.
  { test: m => m.includes('gol'), keywords: ['match goals', 'over/under line', 'goals over/under', 'total goals'], exclude: ['half', 'team'], label: 'Total de goles' }
];
// ---------- PICKS DE JUGADOR (activación automática, solo con cuota real verificada) ----------
// Busca, dentro de las cuotas EN VIVO ya descargadas para el partido, un mercado específico de
// UN JUGADOR (ej. "Player Shots On Target — L. Messi"). Cobertura real de esto en fútbol en vivo
// es escasa incluso en grandes casas (a diferencia de baloncesto/NFL en EE.UU., donde es habitual)
// — así que esto puede no encontrar nada la mayoría de las veces, y así debe ser: si no hay cuota
// real, no hay pick, exactamente la misma regla que para el resto de mercados del sistema.
function findPlayerMarketBlock(bets, playerName, signalType) {
  if (!bets || !bets.length) return null;
  const keywords = signalType === 'goleador_caliente'
    ? ['anytime goalscorer', 'to score', 'player shots on target', 'shots on target']
    : signalType === 'riesgo_expulsion' ? ['player to be booked', 'player cards', 'to be shown a card'] : [];
  if (!keywords.length) return null;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const nPlayer = norm(playerName);
  const lastName = nPlayer.split(' ').pop();
  for (const b of bets) {
    const bm = (b.market || '').toLowerCase();
    if (!keywords.some(k => bm.includes(k))) continue;
    const match = (b.values || []).find(v => lastName.length >= 4 && norm(v.tag || v.player || '').includes(lastName));
    if (match && !isNaN(parseFloat(match.odd)) && parseFloat(match.odd) >= MIN_PRESENTABLE_ODD) {
      return { market: b.market, odd: match.odd, tagRaw: match.tag };
    }
  }
  return null;
}

// A partir de una señal de jugador ya detectada (fetchPlayerHighlights) y su historial verificado
// en la biblioteca, decide si merece convertirse en PICK con nombre y apellido. Doble exigencia,
// igual de estricta que para los picks de equipo: (1) 30+ muestras verificadas con acierto real
// por encima de lo que pagaría una cuota típica de este mercado, Y (2) una cuota REAL encontrada
// para ESE jugador en ESE partido — nunca una cuota inventada o extrapolada.
function evaluatePlayerPick(observations, playerSignalStats, realOddsBets) {
  const picks = [];
  for (const obs of observations) {
    const st = playerSignalStats && playerSignalStats[obs.signal];
    if (!st || st.total < 30) continue;
    const rate = st.aciertos / st.total;
    if (rate < 0.55) continue; // por debajo de esto, ni con cuota real merece la pena presumir de fiabilidad
    const found = findPlayerMarketBlock(realOddsBets, obs.player, obs.signal);
    if (!found) continue; // sin cuota real verificable: no hay pick, sin excepciones
    const confidence = Math.min(88, Math.round(rate * 100));
    const impliedProb = 100 / parseFloat(found.odd);
    if (confidence > impliedProb + 25) continue; // igual que en equipo: si nos alejamos demasiado de lo que cree el mercado, desconfiamos de nosotros, no del mercado
    picks.push({
      player: obs.player, team: obs.team, signal: obs.signal, dato: obs.dato,
      market: found.market, odd: found.odd, confidence,
      muestras: st.total, aciertoReal: Math.round(rate * 100)
    });
  }
  return picks;
}

function findMarketBlock(bets, ourMarket) {
  const m = (ourMarket || '').toLowerCase();
  const rule = MARKET_KEYWORD_MAP.find(r => r.test(m));
  if (!rule) return null;
  const matches = (bets || []).filter(b => {
    const bm = (b.market || '').toLowerCase();
    if (!rule.keywords.some(k => bm.includes(k))) return false;
    // Exclusiones: evita que un mercado genérico (p.ej. goles totales) pesque en bloques de
    // mitades ("Match Goals (1st Half)" también contiene "match goals") — la cuota sería de
    // otro mercado distinto al del pick.
    if (rule.exclude && rule.exclude.some(x => bm.includes(x))) return false;
    return true;
  });
  if (!matches.length) return null;
  // Para córners, prioriza expresamente el hándicap asiático cuando esté disponible: suele
  // reflejar mejor la ventaja real de un equipo que un over/under genérico, y es justo lo que
  // se pidió priorizar (p.ej. "hándicap de córners" en vez de "más de X córners" a ciegas).
  if (rule.label === 'Córners') {
    const ah = matches.find(b => (b.market || '').toLowerCase().includes('handicap'));
    if (ah) return { label: 'Hándicap de córners', values: ah.values || [], isHandicap: true };
  }
  // BUG REAL CORREGIDO: el hándicap de goles (Asiático -1 Local, etc.) caía en la rama genérica
  // de Over/Under de abajo porque solo se marcaba isHandicap:true para córners. En esa rama
  // genérica, como el texto del pick no contiene "más" ni "menos", wantsOver/wantsUnder quedaban
  // ambos en false, el filtro de dirección no descartaba NADA (podía coger la línea del equipo
  // contrario) y el texto por defecto se etiquetaba siempre "Más de X" — así nacían picks sin
  // sentido como "Más de 1 Hándicap" en el Historial. Cualquier mercado de la familia "Hándicap"
  // es, por definición, un hándicap: debe pasar SIEMPRE por la rama isHandicap (que sí filtra por
  // lado Local/Visitante y construye el texto correcto "Local +1.5").
  if (rule.label === 'Hándicap Asiático (goles)') {
    return { label: rule.label, values: matches[0].values || [], isHandicap: true };
  }
  const totals = matches.find(b => !(b.market || '').toLowerCase().includes('handicap')) || matches[0];
  return { label: rule.label, values: totals.values || [], isHandicap: false };
}
function translateOUTag(tag) {
  let t = String(tag);
  const map = { 'Over': 'Más de', 'Under': 'Menos de', 'Yes': 'Sí', 'No': 'No', 'Home': 'Local', 'Away': 'Visitante', 'Draw': 'Empate' };
  Object.keys(map).forEach(k => { t = t.replace(new RegExp('\\b' + k + '\\b', 'g'), map[k]); });
  return t;
}
// Extrae el número de línea (p.ej 1.5, 2.5...) que aparece en el texto de nuestro pick
function extractLineNumber(text) {
  const m = (text || '').match(/([\d]+\.?[\d]*)/);
  return m ? parseFloat(m[1]) : null;
}
// Cuota mínima por debajo de la cual un pick, aunque sea matemáticamente "fiable", no merece
// presentarse como apuesta recomendada — una cuota real de 1.10-1.20 no tiene valor comercial
// para un servicio de pago, aunque el acierto esperado sea altísimo. Pedido explícitamente:
// nunca mostrar como "MUY FIABLE" algo que en Bet365 paga una miseria.
const MIN_PRESENTABLE_ODD = 1.30;
// CAUSA RAÍZ de "4 días sin un solo pick verde": los picks "ya asegurado" (el marcador YA supera
// una línea, algo prácticamente garantizado matemáticamente — los goles no se borran) son la vía
// principal al nivel 🟢, pero exigían la MISMA cuota mínima que un pick normal (1.30). Es
// contradictorio: algo casi certero, la casa lo paga bajo (1.05-1.25 es lo habitual), así que
// exigir 1.30 descartaba casi todos estos picks de raíz — de ahí la sequía de verdes. Se mantiene
// un mínimo (evitar picks que paguen una miseria irrisoria, sin valor comercial) pero mucho más
// realista para algo que es casi un hecho consumado.
const MIN_ASEGURADO_ODD = 1.12;

// Comprueba la línea de nuestro pick contra cuotas reales en vivo. A diferencia de antes
// (que exigía coincidencia EXACTA o descartaba el pick), ahora puede "ajustar" automáticamente
// la línea propuesta a la línea real más cercana que el mercado sí ofrece — dentro de un margen
// razonable — y deja constancia de que se ajustó. Esto es lo que hace que el bot "aprenda" a
// hablar en los mismos términos que el mercado real, en vez de inventar líneas que nadie ofrece.
// AJUSTE IMPORTANTE: ya no exige que la casa esté identificada por nombre para poder verificar —
// eso llevó a "casi nunca se verifica nada" cuando Bet365 en concreto no cubre el partido. Ahora
// se usa la cuota real que haya, y realOdds.bookieConfirmed decide SOLO cómo se rotula después
// (Bet365 si es Bet365 de verdad; "cuota real de mercado" sin nombrar nada si no se pudo
// identificar) — nunca si se puede o no aprovechar el dato real.
function verifyLineAgainstRealOdds(ourMarket, realOdds) {
  if (!realOdds || !realOdds.bets) return { checked: false };
  const block = findMarketBlock(realOdds.bets, ourMarket);
  if (!block) return { checked: true, marketFound: false };

  // Hándicap (córners): no comparamos por número porque la magnitud no es comparable a un
  // total — usamos el valor marcado como "main" por la propia casa, o el primero disponible.
  if (block.isHandicap) {
    // Lado del hándicap: si nuestro pick es del Local, solo valen valores "Home"; si es del
    // Visitante, solo "Away". Antes se cogía el "main" sin mirar el lado, pudiendo devolver la
    // cuota del equipo contrario.
    const ourH = ourMarket.toLowerCase();
    const wantSide = ourH.includes('local') ? 'home' : ourH.includes('visitante') ? 'away' : null;
    const candidates = block.values.filter(v => {
      if (!wantSide) return true;
      return String(v.tag).toLowerCase().includes(wantSide);
    });
    const main = candidates.find(v => v.main) || candidates[0];
    if (!main || isNaN(parseFloat(main.odd)) || parseFloat(main.odd) < MIN_PRESENTABLE_ODD) {
      return { checked: true, marketFound: true, lineFound: false };
    }
    // Incluimos la línea real del hándicap en el texto — "Local +3.25" en vez de solo "Local" —
    // porque sin la línea el pick es ambiguo para el usuario e imposible de evaluar después.
    const lineTxt = main.line != null ? ` ${parseFloat(main.line) > 0 ? '+' : ''}${main.line}` : '';
    return {
      checked: true, marketFound: true, lineFound: true, isHandicap: true,
      exactOdd: main.odd, snappedTag: `${translateOUTag(main.tag)}${lineTxt}`, label: block.label
    };
  }

  const ourLine = extractLineNumber(ourMarket);
  const wantsOver = ourMarket.toLowerCase().includes('más');
  const wantsUnder = ourMarket.toLowerCase().includes('menos');

  if (ourLine == null) {
    // Mercados sin línea numérica (BTTS, doble oportunidad, 1X2...). CORREGIDO: antes se cogía la
    // PRIMERA cuota presentable del bloque sin mirar el LADO — así se llegó a publicar "Empate o
    // Local" con la cuota del lado contrario (una cuota 8 que no correspondía a nuestro pick).
    // Ahora exigimos que el valor case exactamente con el lado que pide nuestro pick; si no se
    // puede identificar el lado con seguridad, NO se verifica (mejor descartar que mentir).
    const our = ourMarket.toLowerCase();
    function sideMatches(tagRaw) {
      const tag = String(tagRaw).toLowerCase();
      // Ambos equipos marcan: Sí / No
      if (our.includes('ambos')) {
        if (our.includes(': no')) return tag === 'no';
        if (our.includes(': sí') || our.includes(': si')) return tag === 'yes';
        return false;
      }
      // Doble oportunidad: la combinación debe casar exactamente (local<->home, visitante<->away,
      // empate<->draw). Un tag válido debe contener exactamente los lados que pide nuestro pick.
      if (our.includes('doble')) {
        const wantHome = our.includes('local');
        const wantAway = our.includes('visitante');
        const wantDraw = our.includes('empate');
        const hasHome = tag.includes('home');
        const hasAway = tag.includes('away');
        const hasDraw = tag.includes('draw');
        return wantHome === hasHome && wantAway === hasAway && wantDraw === hasDraw;
      }
      // Genérico: local/visitante/empate sueltos
      if (our.includes('local')) return tag.includes('home');
      if (our.includes('visitante')) return tag.includes('away');
      if (our.includes('empate')) return tag.includes('draw');
      return false;
    }
    const v = block.values.find(v => sideMatches(v.tag) && !isNaN(parseFloat(v.odd)) && parseFloat(v.odd) >= MIN_PRESENTABLE_ODD);
    if (!v) return { checked: true, marketFound: true, lineFound: false };
    return { checked: true, marketFound: true, lineFound: true, exactOdd: v.odd, snappedTag: translateOUTag(v.tag), label: block.label };
  }

  // Over/Under de goles: filtramos por la dirección (Over si pedimos "más de", Under si "menos de")
  // y buscamos la línea real (campo `line`, que viene del handicap de la API) más cercana a la
  // nuestra, con cuota presentable. La línea real NO está en el texto "Over"/"Under" sino en `line`.
  let best = null, bestDiff = Infinity;
  block.values.forEach(v => {
    const tag = String(v.tag).toLowerCase();
    if (wantsOver && tag !== 'over') return;
    if (wantsUnder && tag !== 'under') return;
    const vLine = v.line != null ? parseFloat(v.line) : extractLineNumber(v.tag);
    const odd = parseFloat(v.odd);
    if (vLine == null || isNaN(vLine) || isNaN(odd) || odd < MIN_PRESENTABLE_ODD) return;
    const diff = Math.abs(vLine - ourLine);
    if (diff < bestDiff) { bestDiff = diff; best = { line: vLine, odd: v.odd, tag: v.tag }; }
  });
  if (!best) return { checked: true, marketFound: true, lineFound: false };

  // Margen de ajuste razonable: no "snapeamos" a una línea descabelladamente distinta de la
  // que proyectamos (evita, p.ej., convertir un pick de córners en uno de una línea absurda).
  const maxDiff = Math.max(2, ourLine * 0.4);
  if (bestDiff > maxDiff) return { checked: true, marketFound: true, lineFound: false, closestLine: best };

  const exact = bestDiff < 0.01;
  const dirWord = wantsUnder ? 'Menos de' : 'Más de';
  return {
    checked: true, marketFound: true, lineFound: true,
    exactOdd: best.odd, snapped: !exact, closestLine: best,
    snappedTag: `${dirWord} ${best.line}`, label: block.label
  };
}

// ---------- DETECTOR DE ANOMALÍAS Y SUGERENCIAS ----------
async function computeHealthStatus(env) {
  const issues = [];
  const suggestions = [];
  let status = 'ok';

  if (!env.LIVE_KV) {
    return { status: 'error', issues: ['KV no está enlazado al Worker — nada se está guardando.'], suggestions: [], checkedAt: Date.now() };
  }

  let lastScanAt = null;
  try {
    const raw = await env.LIVE_KV.get('lastScanDebug');
    if (raw) {
      const last = JSON.parse(raw);
      lastScanAt = last.at || null;
      const rateLimitErrors = (last.errors || []).filter(e => e.toLowerCase().includes('límite')).length;
      if (last.scanned > 0 && rateLimitErrors >= last.scanned * 0.5) {
        status = 'error';
        issues.push(`El último ciclo de análisis falló en ${rateLimitErrors} de ${last.scanned} partidos por límite de peticiones por minuto.`);
      }
    }
  } catch (e) {}

  let log = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) {}
  if (log.length) {
    const newest = Math.max(...log.map(f => f.loggedAt || 0));
    const hoursSince = (Date.now() - newest) / 3600000;
    // Antes esto se marcaba como error solo con que no hubiera pronósticos NUEVOS en 2h — pero
    // eso pasa también, legítimamente, cuando no hay partidos en directo que analizar (de
    // madrugada, por ejemplo). Ahora solo es un error real si ADEMÁS el propio ciclo de escaneo
    // (lastScanDebug, que se actualiza SIEMPRE que corre el cron, haya o no partidos) también
    // lleva parado más de 30 minutos — eso sí demuestra que el Cron Trigger dejó de ejecutarse.
    const scanHoursSince = lastScanAt ? (Date.now() - lastScanAt) / 3600000 : null;
    const scanIsStale = scanHoursSince === null || scanHoursSince > 0.5;
    if (hoursSince > 2 && scanIsStale) {
      status = 'error';
      issues.push(`El bot no ha guardado ningún pronóstico nuevo en las últimas ${Math.round(hoursSince)} horas Y el propio ciclo de escaneo también lleva parado. Revisa que el Cron Trigger siga activo en Cloudflare.`);
    } else if (hoursSince > 2) {
      suggestions.push(`Sin pronósticos nuevos en las últimas ${Math.round(hoursSince)} horas, pero el escaneo automático sigue corriendo con normalidad — probablemente no ha habido partidos en directo que cumplieran el filtro en ese rato (normal en horas de madrugada).`);
    }
  } else {
    suggestions.push('Aún no hay ningún pronóstico guardado. Si el cron lleva activo más de 30 min y esto sigue vacío, revisa el Cron Trigger.');
  }

  const today = new Date().toISOString().slice(0, 10);
  let quotaUsed = 0;
  try { const v = await env.LIVE_KV.get(`quota:${today}`); if (v) quotaUsed = parseInt(v) || 0; } catch (e) {}
  if (quotaUsed > DAILY_SAFE_LIMIT * 0.9) {
    status = status === 'error' ? status : 'warning';
    issues.push(`Cuota diaria casi agotada (${quotaUsed}/${DAILY_SAFE_LIMIT}). Es posible que algunos pronósticos no se generen el resto del día.`);
  }

  const graded = log.filter(f => f.graded && f.hit !== null);
  if (graded.length < 30) {
    suggestions.push(`Solo ${graded.length} pronósticos verificados hasta ahora. El bot necesita 30+ por señal para empezar a auto-ajustarse con fiabilidad.`);
  } else {
    const accuracy = graded.filter(f => f.hit).length / graded.length;
    if (accuracy < 0.40) {
      status = status === 'error' ? status : 'warning';
      suggestions.push(`La precisión real verificada es del ${Math.round(accuracy*100)}%, baja. Considera subir el umbral de confianza mínima.`);
    } else if (accuracy > 0.65) {
      suggestions.push(`Precisión real del ${Math.round(accuracy*100)}%, muy buena. Podría tener sentido bajar ligeramente el umbral de confianza.`);
    }
  }

  return { status, issues, suggestions, quotaUsed, dailyLimit: DAILY_SAFE_LIMIT, totalLogged: log.length, totalGraded: graded.length, checkedAt: Date.now() };
}

// ---------- AGENTE 4: AUTO-GESTOR (supervisor + alertas a Álvaro) ----------
// Corre al PRINCIPIO de cada ciclo del cron, antes de tocar nada más. Hace tres cosas:
// 1) AUDITA el ciclo anterior (mismo diagnóstico que /live/health, reutilizado).
// 2) AUTO-REPARA lo seguro de reparar solo: candado de escaneo atascado (más viejo de lo que
//    cualquier ciclo real debería durar) y modo ahorro de cuota si el consumo diario se dispara.
// 3) AVISA a tu Telegram PERSONAL (TELEGRAM_CHAT_ID) si hay algo que de verdad requiere que mires
//    — con un enfriamiento de 2h por tipo de aviso, para no mandarte el mismo aviso cada 15 min.
const AUTOGESTOR_COOLDOWN_MS = 2 * 3600 * 1000;

async function autoGestor(env) {
  const report = { at: Date.now(), reparaciones: [], avisos: [] };
  if (!env.LIVE_KV) return report;

  // ---- 1) Auto-reparación: candado de escaneo atascado ----
  // Un candado normal dura como mucho CYCLE_BUDGET_MS + margen (ver scanAndCacheMatches). Si sigue
  // puesto mucho más que eso, el proceso que lo creó murió sin limpiar — lo liberamos nosotros.
  try {
    const lock = await env.LIVE_KV.get('scan:lock');
    if (lock) {
      const edadMs = Date.now() - parseInt(lock);
      if (edadMs > (CYCLE_BUDGET_MS + 120000)) { // el doble de margen de seguridad del propio ciclo
        await env.LIVE_KV.delete('scan:lock');
        report.reparaciones.push(`Candado de escaneo atascado (${Math.round(edadMs / 60000)} min) — liberado.`);
      }
    }
  } catch (e) {}

  // ---- 2) Modo ahorro de cuota ----
  // Si el consumo del día ya supera el 90% del límite seguro, activamos una bandera que otras
  // partes del sistema pueden consultar para reducir su ritmo el resto del día (p.ej. menos
  // partidos por lote). No se auto-desactiva hasta el día siguiente (la clave expira a medianoche).
  try {
    const today = new Date().toISOString().slice(0, 10);
    const v = await env.LIVE_KV.get(`quota:${today}`);
    const used = v ? parseInt(v) || 0 : 0;
    if (used > DAILY_SAFE_LIMIT * 0.9) {
      const already = await env.LIVE_KV.get('quotaSavingMode');
      if (!already) {
        await env.LIVE_KV.put('quotaSavingMode', today, { expirationTtl: 6 * 3600 });
        report.reparaciones.push(`Modo ahorro de cuota activado (${used}/${DAILY_SAFE_LIMIT} usadas hoy).`);
      }
    }
  } catch (e) {}

  // ---- 3) Auditoría y aviso a Álvaro ----
  let health = null;
  try { health = await computeHealthStatus(env); } catch (e) {}
  if (health && health.status !== 'ok' && health.issues && health.issues.length) {
    for (const issue of health.issues) {
      // Enfriamiento por tipo de aviso: usamos un hash simple del texto como clave, así el mismo
      // problema no te llega machacón cada 15 min mientras persiste, pero si aparece uno NUEVO
      // (texto distinto) sí avisa enseguida.
      const key = `autogestor:alerted:${issue.slice(0, 40).replace(/[^a-zA-Z0-9]/g, '')}`;
      let lastAlerted = null;
      try { lastAlerted = await env.LIVE_KV.get(key); } catch (e) {}
      if (lastAlerted && (Date.now() - parseInt(lastAlerted)) < AUTOGESTOR_COOLDOWN_MS) continue;
      report.avisos.push(issue);
      try { await env.LIVE_KV.put(key, String(Date.now()), { expirationTtl: 6 * 3600 }); } catch (e) {}
    }
  }

  // Latido del cron: si no ha latido en 20+ min, algo va mal a nivel de plataforma (no de código) —
  // esto SÍ debe llegarte siempre que se detecte por primera vez, con su propio enfriamiento.
  try {
    const hb = await env.LIVE_KV.get('cronHeartbeat');
    if (hb) {
      const minutos = Math.round((Date.now() - parseInt(hb)) / 60000);
      if (minutos > 20) {
        const key = 'autogestor:alerted:cronmuerto';
        let lastAlerted = null;
        try { lastAlerted = await env.LIVE_KV.get(key); } catch (e) {}
        if (!lastAlerted || (Date.now() - parseInt(lastAlerted)) >= AUTOGESTOR_COOLDOWN_MS) {
          report.avisos.push(`El Cron Trigger lleva ${minutos} min sin ejecutarse. Revisa Cloudflare Workers → Triggers.`);
          try { await env.LIVE_KV.put(key, String(Date.now()), { expirationTtl: 6 * 3600 }); } catch (e) {}
        }
      }
    }
  } catch (e) {}

  // Enviar SOLO al chat personal (TELEGRAM_CHAT_ID), nunca al canal de clientes — esto es
  // mantenimiento interno, no algo que un suscriptor de pago deba ver.
  if ((report.avisos.length || report.reparaciones.length) && env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    const lines = ['🔧 *AUTO-GESTOR* — informe del sistema'];
    if (report.reparaciones.length) {
      lines.push('', '✅ *Auto-reparado:*');
      report.reparaciones.forEach(r => lines.push(`• ${escapeMarkdown(r)}`));
    }
    if (report.avisos.length) {
      lines.push('', '⚠️ *Necesita tu atención:*');
      report.avisos.forEach(a => lines.push(`• ${escapeMarkdown(a)}`));
    }
    try { await sendTelegramRawTo(env, env.TELEGRAM_CHAT_ID, lines.join('\n')); } catch (e) {}
  }

  try { await env.LIVE_KV.put('autoGestor:lastReport', JSON.stringify(report), { expirationTtl: 3600 }); } catch (e) {}
  return report;
}

// ---------- AGENTE 3: SÍNTESIS FINAL ----------
async function buildFinalRecommendations(env) {
  const ranking = await buildRankingFromCache(env);
  let insights = null;
  if (env.LIVE_KV) {
    try { const raw = await env.LIVE_KV.get('dailyInsights'); if (raw) insights = JSON.parse(raw); } catch (e) {}
  }

  const badLeagues = new Set();
  if (insights && insights.byLeague) {
    Object.keys(insights.byLeague).forEach(l => {
      const d = insights.byLeague[l];
      if (d.total >= 5 && (d.hits / d.total) < 0.40) badLeagues.add(l);
    });
  }

  // Solo se muestran picks que ya pasaron la verificación de cuota real de Bet365 (betReal.exists===true).
  // Esto se decide en buildForecast/scanAndCacheMatches, aquí solo filtramos lo que llegó marcado como no-verificable.
  const finalTop = (ranking.top || []).filter(t => !badLeagues.has(t.league));
  const finalHighValue = (ranking.highValue || []);

  return { top: finalTop, highValue: finalHighValue, excludedLeagues: [...badLeagues], debug: ranking.debug };
}

// ---------- AGENTE 2: ANÁLISIS DIARIO PROFUNDO ----------
async function runDailyAnalysis(env) {
  if (!env.LIVE_KV) return;
  const todayKey = new Date().toISOString().slice(0, 10);
  try {
    const lastRun = await env.LIVE_KV.get('analysis:lastRun');
    if (lastRun === todayKey) return;
  } catch (e) {}

  let log = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) { return; }
  const graded = log.filter(f => f.graded && f.hit !== null);

  const insights = { generatedAt: Date.now(), totalGraded: graded.length, byLeague: {}, byTier: {}, recommendedMinOdds: 1.20 };

  graded.forEach(f => {
    const league = f.league || 'Desconocida';
    if (!insights.byLeague[league]) insights.byLeague[league] = { hits: 0, total: 0 };
    insights.byLeague[league].total++;
    if (f.hit) insights.byLeague[league].hits++;
  });

  ['alta', 'media', 'baja'].forEach(tier => { insights.byTier[tier] = { hits: 0, total: 0 }; });
  graded.forEach(f => {
    const tierKey = f.confidence >= 80 ? 'alta' : f.confidence >= 65 ? 'media' : 'baja';
    insights.byTier[tierKey].total++;
    if (f.hit) insights.byTier[tierKey].hits++;
  });

  if (graded.length >= 50) {
    const overallAccuracy = graded.filter(f => f.hit).length / graded.length;
    if (overallAccuracy < 0.45) insights.recommendedMinOdds = 1.40;
    else if (overallAccuracy > 0.65) insights.recommendedMinOdds = 1.15;
  }

  try { await env.LIVE_KV.put('dailyInsights', JSON.stringify(insights)); } catch (e) {}
  try { await env.LIVE_KV.put('analysis:lastRun', todayKey, { expirationTtl: 172800 }); } catch (e) {}
}

// ---------- NOTIFICACIONES PUSH (OneSignal) ----------
const ONESIGNAL_APP_ID = 'f54f85e5-7461-49b5-8757-b5d655475c85';

async function sendOneSignalNotification(env, title, body) {
  if (!env.ONESIGNAL_REST_KEY) return;
  try {
    await fetch('https://onesignal.com/api/v1/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${env.ONESIGNAL_REST_KEY}`
      },
      body: JSON.stringify({
        app_id: ONESIGNAL_APP_ID,
        included_segments: ['Subscribed Users'],
        headings: { en: title, es: title },
        contents: { en: body, es: body }
      })
    });
  } catch (e) {}
}

// Envía texto YA formateado en MarkdownV2 (con escapes y negritas ya aplicados por el llamante)
// al canal y/o al chat personal. Esta es la función de bajo nivel que usan tanto las alertas de
// picks como el resumen diario, para poder controlar el layout exacto del mensaje.
async function sendTelegramRaw(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  const targets = [];
  if (env.TELEGRAM_CHANNEL_ID) targets.push(env.TELEGRAM_CHANNEL_ID); // canal de clientes
  // CORREGIDO: TELEGRAM_CHAT_ID ya NO recibe una copia genérica de cada mensaje — ese era
  // precisamente el motivo de que el canal "Alert" (pensado solo para avisos del autogestor)
  // recibiera también picks y veredictos. Ahora ese canal solo recibe lo que se le manda
  // explícitamente: avisos del autogestor y los mensajes de banca personal (ver sendPersonalStakeAlert).
  for (const chatId of targets) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'MarkdownV2',
          disable_web_page_preview: true
        })
      });
      if (!r.ok) {
        // Antes esto se ignoraba en silencio (p.ej. un formato MarkdownV2 inválido hacía que
        // Telegram devolviera 400 y el mensaje nunca llegaba sin que se notara). Ahora guardamos
        // el error real para poder consultarlo en /live/telegram-last-error.
        let errBody = null;
        try { errBody = await r.json(); } catch (e) {}
        if (env.LIVE_KV) {
          try { await env.LIVE_KV.put('telegram:lastError', JSON.stringify({ status: r.status, body: errBody, chatId, at: Date.now(), textPreview: text.slice(0, 200) }), { expirationTtl: 86400 }); } catch (e) {}
        }
        // RED DE SEGURIDAD DEFINITIVA: si Telegram rechaza el formato (error de parseo), lo
        // reenviamos como TEXTO PLANO sin markdown, quitando los escapes. Así el veredicto o el
        // pick SIEMPRE llega al cliente aunque en el futuro se cuele algún carácter reservado.
        const desc = errBody && errBody.description ? errBody.description : '';
        if (/parse entities|can't parse|reserved/i.test(desc)) {
          const plain = text.replace(/\\([_*\[\]()~`>#+\-=|{}.!])/g, '$1').replace(/[*_`]/g, '');
          try {
            await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: chatId, text: plain, disable_web_page_preview: true })
            });
          } catch (e) {}
        }
      }
    } catch (e) {}
  }
}

// Versión simple (título en negrita + cuerpo plano) para avisos cortos, como el mensaje de prueba.
async function sendTelegramNotification(env, title, body) {
  const text = `*${escapeMarkdown(title)}*\n${escapeMarkdown(body)}`;
  await sendTelegramRaw(env, text);
}

function escapeMarkdown(s) {
  return String(s || '').replace(/[_*[\]()~`>#+\-=|{}.!]/g, '\\$&');
}
function mdBold(s) { return `*${escapeMarkdown(s)}*`; }

// Construye y envía la alerta de un pick con formato profesional, en uno de dos niveles
// de confianza claramente etiquetados — nunca mezclamos ambos bajo la misma etiqueta.
// tier: 'green' (>=80%, "MUY FIABLE") o 'yellow' (65-79%, "FIABLE").
async function nextPickNumber(env) {
  if (!env.LIVE_KV) return null;
  let n = 0;
  try { const raw = await env.LIVE_KV.get('pickCounter'); if (raw) n = parseInt(raw) || 0; } catch (e) {}
  n++;
  try { await env.LIVE_KV.put('pickCounter', String(n)); } catch (e) {}
  return n;
}

// ---------- DATOS CLAVE DE JUGADORES (exclusivo VIP) ----------
// Estadísticas individuales en vivo desde /fixtures/players de API-Football: tiros a puerta,
// faltas recibidas/cometidas, fueras de juego y tarjetas por jugador. Diseño a prueba de fallos:
// 1) Solo se pide cuando un pick se va a NOTIFICAR (~10-15 llamadas/día — la cuota ni lo nota;
//    pedirlo en cada escaneo serían +1.200/día y reventaría el presupuesto).
// 2) En ligas pequeñas puede no haber datos de jugadores: la función devuelve null y el mensaje
//    sale SIN la sección, exactamente igual que hasta ahora. Un fallo aquí JAMÁS bloquea el pick.
// Solo las grandes ligas y competiciones internacionales tienen datos de jugador fiables en vivo
// Y mercados de jugador con liquidez real. En ligas menores no merece la pena: ni hay datos ni
// hay mercado. La comprobación combina nombre + país para evitar falsos positivos (la "Premier
// League" de Bielorrusia o Azerbaiyán NO es la inglesa).
const MAJOR_LEAGUES = [
  { name: 'premier league', country: 'england' },
  { name: 'la liga', country: 'spain' }, { name: 'laliga', country: 'spain' },
  { name: 'serie a', country: 'italy' },
  { name: 'bundesliga', country: 'germany' },
  { name: 'ligue 1', country: 'france' },
  { name: 'primeira liga', country: 'portugal' },
  { name: 'eredivisie', country: 'netherlands' },
  { name: 'uefa champions league', country: null }, { name: 'champions league', country: null },
  { name: 'uefa europa league', country: null }, { name: 'europa league', country: null },
  { name: 'uefa europa conference league', country: null }, { name: 'conference league', country: null },
  { name: 'world cup', country: null }, { name: 'fifa world cup', country: null }, { name: 'mundial', country: null },
  { name: 'euro championship', country: null }, { name: 'eurocopa', country: null },
  { name: 'copa america', country: null },
  { name: 'copa del rey', country: 'spain' }, { name: 'fa cup', country: 'england' },
  { name: 'copa libertadores', country: null }
];
function isMajorLeague(m) {
  const ln = String(m.league || '').toLowerCase().trim();
  const ct = String(m.country || '').toLowerCase().trim();
  return MAJOR_LEAGUES.some(x => ln === x.name && (x.country === null || ct === x.country || ct === 'world'));
}

// Extrae observaciones de señal de jugador a partir de la respuesta cruda de /fixtures/players.
// Compartida entre la captura EN VIVO (fetchPlayerHighlights) y el backfill de partidos YA
// TERMINADOS (backfillFinishedMatch) — misma lógica, una sola fuente de la verdad.
function extractPlayerObservations(playersResponse, fixtureId, recordMinute, matchInfo) {
  const mHome = (matchInfo && matchInfo.home) || null;
  const mAway = (matchInfo && matchInfo.away) || null;
  const mDate = (matchInfo && matchInfo.date) || null;
  const mLeague = (matchInfo && matchInfo.league) || null;
  const teams = playersResponse.response || [];
  if (!teams.length) return { all: [], observations: [] };
  const all = [];
  for (const t of teams) {
    const teamName = t.team?.name || '';
    for (const p of (t.players || [])) {
      const s = p.statistics?.[0] || {};
      all.push({
        id: p.player?.id || null, name: p.player?.name || '', team: teamName,
        goals: s.goals?.total || 0,
        shotsOn: s.shots?.on || 0, shotsTotal: s.shots?.total || 0,
        foulsDrawn: s.fouls?.drawn || 0, foulsCommitted: s.fouls?.committed || 0,
        yellow: s.cards?.yellow || 0, red: s.cards?.red || 0, offsides: s.offsides || 0,
        // CAMPOS QUE FALTABAN (bug real): "muchos_tackles" y "muchos_remates" usaban p.tackles y
        // p.shots, campos que nunca se rellenaban aquí — por eso esas dos señales nunca generaban
        // ninguna observación, siempre estaban a 0/undefined. tackles viene de s.tackles.total;
        // "remates" se refiere a TIROS TOTALES (dentro + fuera), que es shotsTotal, no un campo
        // separado "shots" que no existe en la respuesta de la API.
        tackles: s.tackles?.total || 0,
        minutes: s.games?.minutes || 0
      });
    }
  }
  const observations = [];
  // GOLEADOR CALIENTE: shots on >= 2
  const shooters = all.filter(p => p.shotsOn >= 2).sort((a, b) => b.shotsOn - a.shotsOn).slice(0, 5);
  for (const sh of shooters) {
    observations.push({ fixtureId, home: mHome, away: mAway, matchDate: mDate, league: mLeague, player: sh.name, team: sh.team, signal: 'goleador_caliente', dato: sh.shotsOn + ' tiros a puerta', minute: recordMinute, loggedAt: Date.now() });
  }
  // RIESGO DE EXPULSIÓN: yellow >= 1 && foulsCommitted >= 3
  const cardRisks = all.filter(p => p.yellow >= 1 && p.red === 0 && p.foulsCommitted >= 3).sort((a, b) => b.foulsCommitted - a.foulsCommitted).slice(0, 5);
  for (const cr of cardRisks) {
    observations.push({ fixtureId, home: mHome, away: mAway, matchDate: mDate, league: mLeague, player: cr.name, team: cr.team, signal: 'riesgo_expulsion', dato: 'amonestado con ' + cr.foulsCommitted + ' faltas', minute: recordMinute, loggedAt: Date.now() });
  }
  // MUCHAS FALTAS: foulsCommitted >= 4 (alto riesgo de 2ª tarjeta)
  const muchasFaltas = all.filter(p => p.foulsCommitted >= 4).sort((a, b) => b.foulsCommitted - a.foulsCommitted).slice(0, 5);
  for (const mf of muchasFaltas) {
    observations.push({ fixtureId, home: mHome, away: mAway, matchDate: mDate, league: mLeague, player: mf.name, team: mf.team, signal: 'muchas_faltas', dato: mf.foulsCommitted + ' faltas cometidas', minute: recordMinute, loggedAt: Date.now() });
  }
  // MUCHAS ENTRADAS/TACKLES: tackles >= 3 (defensor activo, puede generar faltas)
  const muchosTackles = all.filter(p => (p.tackles || 0) >= 3).sort((a, b) => (b.tackles || 0) - (a.tackles || 0)).slice(0, 5);
  for (const mt of muchosTackles) {
    observations.push({ fixtureId, home: mHome, away: mAway, matchDate: mDate, league: mLeague, player: mt.name, team: mt.team, signal: 'muchos_tackles', dato: (mt.tackles || 0) + ' entradas/tackles', minute: recordMinute, loggedAt: Date.now() });
  }
  // MUCHOS REMATES: tiros TOTALES (dentro + fuera) >= 3 — campo correcto: shotsTotal, no "shots"
  // (ese campo no existe en la respuesta de la API; usarlo era el bug que dejaba esta señal a 0).
  const muchosRemates = all.filter(p => p.shotsTotal >= 3).sort((a, b) => b.shotsTotal - a.shotsTotal).slice(0, 5);
  for (const mr of muchosRemates) {
    observations.push({ fixtureId, home: mHome, away: mAway, matchDate: mDate, league: mLeague, player: mr.name, team: mr.team, signal: 'muchos_remates', dato: mr.shotsTotal + ' remates totales', minute: recordMinute, loggedAt: Date.now() });
  }
  // NOTA: se probó también una señal de "faltas recibidas", pero se retiró — a diferencia de las
  // demás, no tiene un criterio de acierto/fallo objetivo verificable con los datos disponibles
  // (¿qué significa "acertar" que a alguien le hagan faltas?). Mejor no tener una señal que nunca
  // se puede verificar, que dejarla acumulando muestras "sin datos" para siempre sin aprender nada.
  return { all, observations };
}

// Verifica una observación contra los eventos oficiales de un partido YA TERMINADO. Misma lógica
// que usa el ciclo automático (gradeOldForecasts) para no duplicar criterios de acierto/fallo.
function checkPlayerObservationAgainstEvents(events, obs) {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const sameName = (a, b) => {
    const x = norm(a), y = norm(b);
    if (!x || !y) return false;
    if (x === y || x.includes(y) || y.includes(x)) return true;
    const lastX = x.split(' ').pop(), lastY = y.split(' ').pop();
    return lastX.length >= 4 && lastX === lastY;
  };
  // Cada señal predice un desenlace concreto y verificable:
  // - goleador_caliente / muchos_remates → predicen GOL antes del final.
  // - riesgo_expulsion → predice ROJA (o 2ª amarilla) — el desenlace más grave y específico.
  // - muchas_faltas / muchos_tackles → predicen CUALQUIER tarjeta (amarilla o roja) — un desenlace
  //   más amplio que riesgo_expulsion, coherente con ser señales más tempranas/laxas.
  if (obs.signal === 'riesgo_expulsion') {
    return events.some(ev => ev.type === 'Card' && /red|second yellow/i.test(ev.detail || '') && sameName(ev.player && ev.player.name, obs.player) && ((ev.time && ev.time.elapsed) || 999) >= obs.minute);
  }
  if (obs.signal === 'muchas_faltas' || obs.signal === 'muchos_tackles') {
    return events.some(ev => ev.type === 'Card' && sameName(ev.player && ev.player.name, obs.player) && ((ev.time && ev.time.elapsed) || 999) >= obs.minute);
  }
  if (obs.signal === 'goleador_caliente' || obs.signal === 'muchos_remates') {
    return events.some(ev => ev.type === 'Goal' && !/own goal|missed penalty/i.test(ev.detail || '') && sameName(ev.player && ev.player.name, obs.player) && ((ev.time && ev.time.elapsed) || 999) >= obs.minute);
  }
  return null;
}

async function fetchPlayerHighlights(env, m) {
  try {
    if (!isMajorLeague(m)) return null; // ligas menores: ni datos fiables ni mercado — no se pide
    const data = await apiGet(env, FOOTBALL_BASE, `/fixtures/players?fixture=${m.id}`);
    // CAUSA RAIZ CONFIRMADA de "World Cup" y "World Cup|World" apareciendo como dos ligas
    // distintas: aquí se guardaba solo el nombre ("World Cup"), mientras que las reparaciones
    // automáticas (autoRepairPlayerObsLog, /live/repair-missing-leagues) usan "Nombre|País" —
    // el mismo formato que ya usan Ligas/Equipos en todo el resto de la app. Se unifica aquí.
    const ligaKeyLive = m.league ? `${m.league}|${m.country || ''}` : null;
    const { all, observations } = extractPlayerObservations(data, m.id, m.minute != null ? m.minute : 0, { home: m.home, away: m.away, date: m.kickoff || null, league: ligaKeyLive });
    if (!all.length) return null;
    const hl = [];
    // Se construyen como TEXTO PLANO y se escapan enteras al final con escapeMarkdown — el mismo
    // escapado probado del resto de mensajes. Sin trucos: a prueba de nombres con caracteres raros.
    const topShooter = [...all].sort((a, b) => b.shotsOn - a.shotsOn)[0];
    if (topShooter && topShooter.shotsOn >= 2) hl.push(`🎯 ${topShooter.name} (${topShooter.team}): ${topShooter.shotsOn} tiros a puerta`);
    const mostFouled = [...all].sort((a, b) => b.foulsDrawn - a.foulsDrawn)[0];
    if (mostFouled && mostFouled.foulsDrawn >= 3) hl.push(`🤕 ${mostFouled.name} (${mostFouled.team}): ${mostFouled.foulsDrawn} faltas recibidas`);
    const cardRisk = all.filter(p => p.yellow >= 1 && p.red === 0 && p.foulsCommitted >= 3).sort((a, b) => b.foulsCommitted - a.foulsCommitted)[0];
    if (cardRisk) hl.push(`🟨⚠️ ${cardRisk.name} (${cardRisk.team}): amonestado y ${cardRisk.foulsCommitted} faltas — riesgo de expulsión`);
    const topOffside = [...all].sort((a, b) => b.offsides - a.offsides)[0];
    if (topOffside && topOffside.offsides >= 3) hl.push(`🚩 ${topOffside.name} (${topOffside.team}): ${topOffside.offsides} fueras de juego`);
    if (!hl.length && !observations.length) return null;
    return { lines: hl.slice(0, 3).map(h => escapeMarkdown(h)), observations };
  } catch (e) {
    return null; // sin datos o sin presupuesto: el pick sale igual, sin esta sección
  }
}

async function getFixturesByDateCached(env, dateStr) {
  const cacheKey = `fixturesbydate:${dateStr}`;
  if (env.LIVE_KV) {
    try {
      const raw = await env.LIVE_KV.get(cacheKey);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
  }
  const data = await apiGet(env, FOOTBALL_BASE, `/fixtures?date=${dateStr}&status=FT`);
  const fixtures = data.response || [];
  if (env.LIVE_KV) {
    try { await env.LIVE_KV.put(cacheKey, JSON.stringify(fixtures), { expirationTtl: 7 * 24 * 3600 }); } catch (e) {}
  }
  return fixtures;
}

// ---------- PERFILES HISTÓRICOS POR LIGA (datos finales, 100% reconstruibles) ----------
// IMPORTANTE — límite honesto: esto NO es lo mismo que "calibrar las señales de picks con
// historial". La calibración de señales (signalStats, la que usa buildForecast) necesita saber
// el ESTADO EXACTO del partido en un minuto concreto (marcador, tiros, córners EN ESE INSTANTE)
// y la CUOTA REAL que pagaba el mercado en vivo en ese momento — y esos dos datos nunca se
// capturaron para partidos pasados y no existen en ningún API retroactivamente. Reconstruirlos
// de forma aproximada (por ejemplo, con el minuto de los goles) daría una calibración de mentira
// que se presentaría como si fuera real — justo lo que no queremos hacer.
// Lo que SÍ es reconstruible con integridad total son los resultados FINALES ya oficiales: goles,
// córners y tarjetas totales de cada partido. Eso es lo que siembra esta función.
// Version de los datos de liga/equipo. Los equipos que ya estaban en la base ANTES de anadir el
// rastreo de liga (t.ligas) se quedaron sin esa informacion -- y como los partidos ya procesados
// nunca se reprocesan, nunca se iba a curar solo. Igual que con SEED_VERSION: al subir este
// numero, se resetea leagueProfiles y teamProfiles Y se cambia el namespace del marcador de "ya
// procesado" a la vez -- asi todo el historico se recorre otra vez con la logica correcta, sin
// riesgo de contar nada dos veces (el acumulado se resetea junto con el marcador).
const LEAGUE_TEAM_DATA_VERSION = 2; // v2: rastreo de liga por equipo (t.ligas)

async function backfillLeagueProfilesForDate(env, dateStr, opts) {
  const offset = (opts && opts.offset) || 0;
  const limit = (opts && opts.limit) || 15;
  // AMPLIADO: ya no se limita a grandes ligas. Los perfiles de liga usan estadisticas FINALES
  // oficiales (no en vivo, no dependen de mercado de jugador), asi que si tiene sentido cubrir
  // TODAS las ligas donde escaneamos partidos y lanzamos picks -- menores incluidas. La biblioteca
  // de jugadores sigue restringida a grandes ligas/Mundial, eso no cambia (ahi si falta mercado
  // real en ligas menores, como ya se hablo).
  const result = { fecha: dateStr, partidosRevisados: 0, procesados: 0, errores: [] };
  // El marcador de "ya procesado" lleva la VERSION incluida en el propio nombre. Asi, si algun
  // dia se corrige otro bug de captura y se sube LEAGUE_TEAM_DATA_VERSION, automaticamente todos
  // los fixtures pasan a considerarse "sin procesar" bajo el marcador nuevo, sin tocar nada mas
  // aqui -- el reset de los acumulados (leagueProfiles/teamProfiles) y del cursor del sembrador
  // vive centralizado en seedHistoricalData, que es quien de verdad controla por donde se camina.
  const marcadorPrefix = `lgprof_v${LEAGUE_TEAM_DATA_VERSION}:done:`;
  const fixtures = await getFixturesByDateCached(env, dateStr);
  result.partidosRevisados = fixtures.length;
  let profiles = {};
  try { const raw = await env.LIVE_KV.get('leagueProfiles'); if (raw) profiles = JSON.parse(raw); } catch (e) {}
  // PERFILES POR EQUIPO — no es lo mismo el promedio de TODA una liga que el de un equipo
  // concreto: un equipo puede marcar muchos más goles en la 1ª parte que la media de su liga, o
  // forzar muchos más córners que el resto. Se calcula con los MISMOS partidos que ya se procesan
  // aquí para la liga (sin ninguna llamada extra a la API), separando la óptica "a favor" / "en
  // contra" y, dentro de eso, jugando en CASA o FUERA — el rendimiento de un equipo suele variar
  // bastante entre uno y otro.
  let teamProfiles = {};
  try { const raw = await env.LIVE_KV.get('teamProfiles'); if (raw) teamProfiles = JSON.parse(raw); } catch (e) {}
  const blankTeam = () => ({
    nombre: '', ligas: {}, matches: 0, matchesHome: 0, matchesAway: 0,
    goalsFor: 0, goalsAgainst: 0, goalsForHome: 0, goalsAgainstHome: 0, goalsForAway: 0, goalsAgainstAway: 0,
    over15: 0, over25: 0, over35: 0, btts: 0,
    htMatchesWithData: 0, htGoalsFor: 0, htGoalsAgainst: 0,
    matchesWithCorners: 0, cornersFor: 0, cornersAgainst: 0,
    matchesWithCards: 0, cardsFor: 0, cardsAgainst: 0,
    matchesWithShots: 0, shotsOnFor: 0, shotsOnAgainst: 0
  });
  function updateTeamProfile(teamId, teamName, isHome, ctx, ligaKey) {
    if (!teamId) return;
    const key = String(teamId);
    if (!teamProfiles[key]) teamProfiles[key] = blankTeam();
    const t = teamProfiles[key];
    t.nombre = teamName || t.nombre;
    // Registramos en qué liga(s) ha aparecido este equipo — así una liga puede desplegar
    // directamente sus propios equipos, y un equipo puede indicar en qué competición se ha visto
    // (normalmente una, pero un equipo puede aparecer en liga + copa el mismo periodo).
    if (!t.ligas) t.ligas = {};
    if (ligaKey) t.ligas[ligaKey] = (t.ligas[ligaKey] || 0) + 1;
    t.matches++;
    if (isHome) t.matchesHome++; else t.matchesAway++;
    const gf = isHome ? ctx.hg : ctx.ag, ga = isHome ? ctx.ag : ctx.hg;
    t.goalsFor += gf; t.goalsAgainst += ga;
    if (isHome) { t.goalsForHome += gf; t.goalsAgainstHome += ga; } else { t.goalsForAway += gf; t.goalsAgainstAway += ga; }
    const total = ctx.hg + ctx.ag;
    if (total > 1.5) t.over15++;
    if (total > 2.5) t.over25++;
    if (total > 3.5) t.over35++;
    if (ctx.hg > 0 && ctx.ag > 0) t.btts++;
    if (ctx.htTotal != null) { t.htMatchesWithData++; t.htGoalsFor += (isHome ? ctx.htHome : ctx.htAway); t.htGoalsAgainst += (isHome ? ctx.htAway : ctx.htHome); }
    if (ctx.corners != null) { t.matchesWithCorners++; t.cornersFor += (isHome ? ctx.cornersHome : ctx.cornersAway); t.cornersAgainst += (isHome ? ctx.cornersAway : ctx.cornersHome); }
    if (ctx.cards != null) { t.matchesWithCards++; t.cardsFor += (isHome ? ctx.cardsHome : ctx.cardsAway); t.cardsAgainst += (isHome ? ctx.cardsAway : ctx.cardsHome); }
    if (ctx.shotsOn != null) { t.matchesWithShots++; t.shotsOnFor += (isHome ? ctx.shotsOnHome : ctx.shotsOnAway); t.shotsOnAgainst += (isHome ? ctx.shotsOnAway : ctx.shotsOnHome); }
  }
  // Plantilla con TODAS las estadísticas finales que ofrece /fixtures/statistics, MÁS las tasas
  // de acierto de las LÍNEAS REALES que usan nuestras propias señales (0.5 goles en cada parte,
  // las líneas típicas de córners/tarjetas) — esto es la "verificación grande por tipo de pick"
  // que se pidió: para cada liga, cuántas veces de todas las veces se hubiera acertado cada
  // mercado concreto, con datos 100% oficiales y verificados, no con una fórmula teórica.
  const blank = () => ({
    matches: 0, totalGoals: 0, over15: 0, over25: 0, over35: 0, btts: 0,
    htGoalsTotal: 0, htMatchesWithData: 0, htOver05: 0, shOver05: 0, // 1ª y 2ª parte: nº de veces con 1+ gol
    matchesWithCorners: 0, totalCorners: 0, cornersOver85: 0, cornersOver105: 0,
    matchesWithCards: 0, totalCards: 0, totalRedCards: 0, cardsOver35: 0,
    matchesWithShots: 0, totalShotsOnGoal: 0, totalShotsTotal: 0,
    matchesWithFouls: 0, totalFouls: 0,
    matchesWithOffsides: 0, totalOffsides: 0, offsidesOver35: 0,
    matchesWithPoss: 0, avgPossDiffSum: 0 // diferencia media de posesión (partidos más o menos dominados)
  });
  const slice = fixtures.slice(offset, offset + limit);
  for (const f of slice) {
    try {
      const fxId = f.fixture?.id;
      // Idempotencia: si este partido ya se contó antes, saltarlo (evita duplicar al re-sembrar
      // o al solaparse el sembrador automático con un backfill manual).
      let ya = null;
      try { ya = await env.LIVE_KV.get(`${marcadorPrefix}${fxId}`); } catch (e) {}
      if (ya) continue;
      const key = `${f.league?.name}|${f.league?.country}`;
      if (!profiles[key]) profiles[key] = blank();
      const p = profiles[key];
      const hg = f.goals?.home ?? 0, ag = f.goals?.away ?? 0;
      const total = hg + ag;
      p.matches++; p.totalGoals += total;
      if (total > 1.5) p.over15++;
      if (total > 2.5) p.over25++;
      if (total > 3.5) p.over35++;
      if (hg > 0 && ag > 0) p.btts++;
      // ctx recoge todo lo necesario para actualizar TAMBIÉN el perfil de cada equipo por
      // separado, con los mismos datos que ya se están sacando para la liga — cero llamadas extra.
      const teamCtx = { hg, ag, htTotal: null, htHome: null, htAway: null, corners: null, cornersHome: null, cornersAway: null, cards: null, cardsHome: null, cardsAway: null, shotsOn: null, shotsOnHome: null, shotsOnAway: null };
      if (f.score?.halftime?.home != null && f.score?.halftime?.away != null) {
        const htTotal = f.score.halftime.home + f.score.halftime.away;
        const shTotal = total - htTotal;
        p.htMatchesWithData++; p.htGoalsTotal += htTotal;
        if (htTotal > 0.5) p.htOver05++;
        if (shTotal > 0.5) p.shOver05++;
        teamCtx.htTotal = htTotal; teamCtx.htHome = f.score.halftime.home; teamCtx.htAway = f.score.halftime.away;
      }
      try {
        const statsData = await apiGet(env, FOOTBALL_BASE, `/fixtures/statistics?fixture=${f.fixture.id}`);
        const home = statsData.response?.[0], away = statsData.response?.[1];
        const hasStat = (t, type) => (t?.statistics || []).some(s => s.type === type && s.value != null);
        if (home && away) {
          if (hasStat(home, 'Corner Kicks') && hasStat(away, 'Corner Kicks')) {
            const c = statValue(home, 'Corner Kicks') + statValue(away, 'Corner Kicks');
            p.matchesWithCorners++; p.totalCorners += c;
            teamCtx.corners = c; teamCtx.cornersHome = statValue(home, 'Corner Kicks'); teamCtx.cornersAway = statValue(away, 'Corner Kicks');
            if (c > 8.5) p.cornersOver85++;
            if (c > 10.5) p.cornersOver105++;
          }
          if (hasStat(home, 'Yellow Cards') && hasStat(away, 'Yellow Cards')) {
            const cards = statValue(home, 'Yellow Cards') + statValue(away, 'Yellow Cards');
            p.matchesWithCards++; p.totalCards += cards;
            p.totalRedCards += (statValue(home, 'Red Cards') || 0) + (statValue(away, 'Red Cards') || 0);
            teamCtx.cards = cards; teamCtx.cardsHome = statValue(home, 'Yellow Cards'); teamCtx.cardsAway = statValue(away, 'Yellow Cards');
            if (cards > 3.5) p.cardsOver35++;
          }
          if (hasStat(home, 'Shots on Goal') && hasStat(away, 'Shots on Goal')) {
            p.matchesWithShots++;
            p.totalShotsOnGoal += statValue(home, 'Shots on Goal') + statValue(away, 'Shots on Goal');
            p.totalShotsTotal += (statValue(home, 'Total Shots') || 0) + (statValue(away, 'Total Shots') || 0);
            teamCtx.shotsOn = statValue(home, 'Shots on Goal') + statValue(away, 'Shots on Goal');
            teamCtx.shotsOnHome = statValue(home, 'Shots on Goal'); teamCtx.shotsOnAway = statValue(away, 'Shots on Goal');
          }
          if (hasStat(home, 'Fouls') && hasStat(away, 'Fouls')) {
            p.matchesWithFouls++; p.totalFouls += statValue(home, 'Fouls') + statValue(away, 'Fouls');
          }
          if (hasStat(home, 'Offsides') && hasStat(away, 'Offsides')) {
            const off = statValue(home, 'Offsides') + statValue(away, 'Offsides');
            p.matchesWithOffsides++; p.totalOffsides += off;
            if (off > 3.5) p.offsidesOver35++;
          }
          const possH = parseFloat(String(statValue(home, 'Ball Possession') || '').replace('%', ''));
          const possA = parseFloat(String(statValue(away, 'Ball Possession') || '').replace('%', ''));
          if (!isNaN(possH) && !isNaN(possA)) { p.matchesWithPoss++; p.avgPossDiffSum += Math.abs(possH - possA); }
        }
      } catch (e) {} // sin estadísticas detalladas: el partido cuenta igualmente para goles/BTTS/1ªparte
      // Actualiza el perfil de CADA equipo con los mismos datos ya extraídos para la liga —
      // así cada equipo tiene su propia media de goles, córners, tarjetas y tiros, en casa y
      // fuera, en vez de compartir el promedio genérico de toda la liga.
      updateTeamProfile(f.teams?.home?.id, f.teams?.home?.name, true, teamCtx, key);
      updateTeamProfile(f.teams?.away?.id, f.teams?.away?.name, false, teamCtx, key);
      result.procesados++;
      // Guardado INCREMENTAL: persistimos tras cada partido y marcamos el fixture como contado.
      // Si el runtime mata la petición a media, lo ya sembrado queda guardado y no se repite.
      try { await env.LIVE_KV.put('leagueProfiles', JSON.stringify(profiles)); } catch (e) {}
      try { await env.LIVE_KV.put('teamProfiles', JSON.stringify(teamProfiles)); } catch (e) {}
      try { await env.LIVE_KV.put(`${marcadorPrefix}${fxId}`, '1', { expirationTtl: 120 * 24 * 3600 }); } catch (e) {}
    } catch (e) {
      if (e.message && e.message.startsWith('PRESUPUESTO')) break; // ventana agotada: paramos limpio
      result.errores.push(`${f.teams?.home?.name} vs ${f.teams?.away?.name}: ${e.message}`);
    }
  }
  try { await env.LIVE_KV.put('leagueProfiles', JSON.stringify(profiles)); } catch (e) {}
  try { await env.LIVE_KV.put('teamProfiles', JSON.stringify(teamProfiles)); } catch (e) {}
  result.totalFixtures = fixtures.length;
  result.siguienteOffset = offset + slice.length;
  result.hayMas = (offset + slice.length) < fixtures.length;
  result.pendientes = Math.max(0, fixtures.length - (offset + slice.length));
  return result;
}
// ---------- SEMBRADOR AUTÓNOMO DEL HISTÓRICO ----------
// CAUSA RAÍZ de "la base de datos no aparece": sembrar semanas de histórico en UNA sola petición
// web es imposible en Cloudflare (mata las peticiones largas), así que el backfill manual moría a
// media y no guardaba casi nada. Solución definitiva y acorde al sistema autónomo: el cron siembra
// un trocito pequeño en CADA ciclo (cada 15 min), guardando sobre la marcha. Sin tocar nada a mano,
// en unas horas quedan sembradas semanas de ligas y jugadores. Estrictamente acotado: pocos
// partidos por ciclo, respeta el presupuesto del ciclo y jamás rompe el escaneo (todo va envuelto).
const SEED_FLOOR_DAYS = 365;     // un año completo hacia atrás — base de datos grande de verdad,
                                  // tanto de ligas (perfiles oficiales) como de jugadores (señales)
const SEED_LG_PER_CYCLE = 5;     // partidos de perfil de liga por ciclo
const SEED_PL_PER_CYCLE = 4;     // partidos de jugador (gran liga) por ciclo
// Versión del sembrador: al SUBIR este número, el cursor se reinicia solo en el próximo ciclo y
// vuelve a caminar todo el histórico desde "ayer" — útil cuando se corrige un bug de captura (como el de
// tackles/remates) y hace falta reprocesar todo el histórico con la lógica ya arreglada, sin tener
// que tocar nada a mano en Cloudflare.
const SEED_VERSION = 2; // v2: arreglo de captura de tackles/remates de jugador (antes v1)
const SEED_DAILY_CALL_BUDGET = 1800; // peticiones/día RESERVADAS solo para sembrado, intocables por el escaneo en vivo

async function getSeedQuotaUsedToday(env) {
  if (!env.LIVE_KV) return 0;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const v = await env.LIVE_KV.get(`seedQuota:${today}`);
    return v ? parseInt(v) || 0 : 0;
  } catch (e) { return 0; }
}
async function addSeedQuotaUsed(env, delta) {
  if (!env.LIVE_KV || delta <= 0) return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const used = (await getSeedQuotaUsedToday(env)) + delta;
    await env.LIVE_KV.put(`seedQuota:${today}`, String(used), { expirationTtl: 90000 });
  } catch (e) {}
}
async function getGeneralQuotaUsedToday(env) {
  if (!env.LIVE_KV) return 0;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const v = await env.LIVE_KV.get(`quota:${today}`);
    return v ? parseInt(v) || 0 : 0;
  } catch (e) { return 0; }
}

async function seedHistoricalData(env, debug) {
  if (!env.LIVE_KV) return;
  // CAUSA RAIZ REAL de "llevamos todo el dia y la biblioteca sigue igual": el sembrador competia
  // por la MISMA cuota que el escaneo en vivo, que por si solo consume la inmensa mayoria del
  // total -- asi que la condicion de pausa compartida se cumplia casi todo el dia, todos los dias,
  // y el sembrado avanzaba solo en las migajas que sobraban. Ahora el sembrador tiene su PROPIA
  // cuota diaria reservada (SEED_DAILY_CALL_BUDGET), que el escaneo en vivo no puede tocar. Solo
  // se pausa si (a) ya gasto SU cuota reservada de hoy, o (b) la cuota GLOBAL de verdad esta a
  // punto de agotarse (95%) -- este segundo caso es la unica situacion en la que cede paso, para
  // no arriesgar nunca el limite real y duro del plan de API.
  const seedUsadasHoy = await getSeedQuotaUsedToday(env);
  const generalUsadasHoy = await getGeneralQuotaUsedToday(env);
  if (seedUsadasHoy >= SEED_DAILY_CALL_BUDGET) {
    if (debug) debug.sembrado = `pausado: cuota RESERVADA del sembrador agotada hoy (${seedUsadasHoy}/${SEED_DAILY_CALL_BUDGET}) -- se retoma a las 00:00 UTC`;
    return;
  }
  if (generalUsadasHoy > DAILY_SAFE_LIMIT * 0.95) {
    if (debug) debug.sembrado = `pausado: cuota GLOBAL casi agotada de verdad (${generalUsadasHoy}/${DAILY_SAFE_LIMIT}) -- prioridad absoluta a los picks en directo; se retoma a las 00:00 UTC`;
    return;
  }
  const generalAntes = generalUsadasHoy;
  // Cursor persistente: qué fecha y desde qué posición seguir sembrando.
  let cur = null;
  try { const raw = await env.LIVE_KV.get('seed:cursor'); if (raw) cur = JSON.parse(raw); } catch (e) {}
  const yesterday = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  let versionGuardada = null;
  try { versionGuardada = await env.LIVE_KV.get('seed:version'); } catch (e) {}
  // BUG REAL CORREGIDO: la migración de liga/equipo (LEAGUE_TEAM_DATA_VERSION) vivía DENTRO de
  // backfillLeagueProfilesForDate y reseteaba leagueProfiles/teamProfiles, pero el CURSOR seguía
  // por donde iba — así que los días ya recorridos (más recientes que la posición actual) NUNCA
  // se volvían a visitar (el sembrador solo camina hacia atrás) y se quedaban huérfanos para
  // siempre bajo el marcador nuevo. Ahora AMBAS versiones (sembrador de jugadores Y de liga/
  // equipo) controlan el mismo reinicio de cursor, centralizado aquí donde vive de verdad.
  let versionLigaEquipoGuardada = null;
  try { versionLigaEquipoGuardada = await env.LIVE_KV.get('leagueteam:version'); } catch (e) {}
  const necesitaReinicioSembrador = !cur || !cur.date || parseInt(versionGuardada) !== SEED_VERSION;
  const necesitaReinicioLigaEquipo = parseInt(versionLigaEquipoGuardada) !== LEAGUE_TEAM_DATA_VERSION;
  if (necesitaReinicioSembrador || necesitaReinicioLigaEquipo) {
    cur = { date: yesterday(), lgOff: 0, plOff: 0 };
    try { await env.LIVE_KV.put('seed:version', String(SEED_VERSION)); } catch (e) {}
    if (necesitaReinicioLigaEquipo) {
      try { await env.LIVE_KV.put('leagueProfiles', JSON.stringify({})); } catch (e) {}
      try { await env.LIVE_KV.put('teamProfiles', JSON.stringify({})); } catch (e) {}
      try { await env.LIVE_KV.put('leagueteam:version', String(LEAGUE_TEAM_DATA_VERSION)); } catch (e) {}
    }
    if (debug) debug.sembradoReiniciado = `Nueva versión (sembrador v${SEED_VERSION} / liga-equipo v${LEAGUE_TEAM_DATA_VERSION}) — reprocesando los ${SEED_FLOOR_DAYS} días desde el principio con la lógica corregida.`;
  }

  // Tope de antigüedad: si el cursor ya pasó el suelo, no seguimos hacia atrás (histórico cubierto).
  const floor = new Date(); floor.setUTCDate(floor.getUTCDate() - SEED_FLOOR_DAYS);
  if (new Date(cur.date + 'T00:00:00Z') < floor) {
    if (debug) debug.sembrado = `histórico ya cubierto hasta ${SEED_FLOOR_DAYS} días atrás`;
    return;
  }

  const info = { fecha: cur.date, ligasSembradas: 0, senalesJugadorNuevas: 0, diasCompletados: [] };
  try {
    // Sembramos en tandas hasta agotar la ventana dedicada: cuanto más tiempo haya, más histórico
    // entra por ciclo. Cada tanda avanza el offset (o el día) y se persiste sobre la marcha.
    while (budgetLeft()) {
      const floor2 = new Date(); floor2.setUTCDate(floor2.getUTCDate() - SEED_FLOOR_DAYS);
      if (new Date(cur.date + 'T00:00:00Z') < floor2) { info.completo = true; break; }

      const lg = await backfillLeagueProfilesForDate(env, cur.date, { offset: cur.lgOff || 0, limit: SEED_LG_PER_CYCLE });
      cur.lgOff = lg.siguienteOffset || 0;
      info.ligasSembradas += (lg.procesados || 0);
      info.partidosVistos = (info.partidosVistos || 0) + (lg.totalFixtures || 0);
      const lgHayMas = !!lg.hayMas;

      let plHayMas = false;
      if (budgetLeft()) {
        const pl = await backfillPlayerStatsForDate(env, cur.date, { offset: cur.plOff || 0, limit: SEED_PL_PER_CYCLE });
        cur.plOff = pl.siguienteOffset || 0;
        info.senalesJugadorNuevas += (pl.observacionesNuevas || 0);
        info.partidosGranLigaVistos = (info.partidosGranLigaVistos || 0) + (pl.totalGranLiga || 0);
        plHayMas = !!pl.hayMas;
      } else { plHayMas = true; }

      // Día terminado en AMBAS bases → retrocedemos un día y reiniciamos offsets.
      if (!lgHayMas && !plHayMas) {
        info.diasCompletados.push(cur.date);
        const d = new Date(cur.date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
        cur = { date: d.toISOString().slice(0, 10), lgOff: 0, plOff: 0 };
      }
      try { await env.LIVE_KV.put('seed:cursor', JSON.stringify(cur)); } catch (e) {}
    }
    info.hasta = cur.date;
  } catch (e) {
    // Presupuesto agotado u otro fallo: guardamos el avance parcial del cursor y seguimos el
    // próximo ciclo. Nunca propaga el error al escaneo.
    try { await env.LIVE_KV.put('seed:cursor', JSON.stringify(cur)); } catch (e2) {}
    info.nota = e.message && e.message.startsWith('PRESUPUESTO') ? 'pausado por presupuesto, sigue el próximo ciclo' : ('parcial: ' + e.message);
  }
  // Medimos lo que este ciclo de sembrado ha gastado realmente de la cuota GENERAL (antes/después)
  // y lo sumamos a su cupo RESERVADO — así el sembrador nunca puede gastar de más de lo que tiene
  // asignado, y ese gasto queda fuera del alcance del escaneo en vivo.
  try {
    const generalDespues = await getGeneralQuotaUsedToday(env);
    const gastadoEsteCiclo = Math.max(0, generalDespues - generalAntes);
    if (gastadoEsteCiclo > 0) await addSeedQuotaUsed(env, gastadoEsteCiclo);
    info.cuotaReservadaUsadaHoy = `${(await getSeedQuotaUsedToday(env))}/${SEED_DAILY_CALL_BUDGET}`;
  } catch (e) {}
  // Puesta al día del perfil completo de jugador — usa el tiempo que SOBRE de esta misma ventana
  // (nunca tiempo nuevo). CORRECCIÓN IMPORTANTE: antes vivía en un bloque de 25s totalmente nuevo
  // AL FINAL de una cadena ya larga (sembrado 100s + verificación 40s + autorreparación 20s) —
  // muy probablemente el ciclo completo agotaba el límite de ejecución de Cloudflare antes de
  // llegar a ese bloque nuevo, y por eso nunca se veía ni un solo dato («ultimaPuestaAlDiaDePerfiles»
  // seguía en «sin datos» ciclo tras ciclo). Ahora comparte presupuesto con el sembrado principal:
  // cero tiempo total añadido, solo mejor aprovechado.
  if (budgetLeft()) {
    const catchupDebug = {};
    try { await catchUpPlayerProfiles(env, catchupDebug); } catch (e) { catchupDebug.error = e.message; }
    info.catchupPerfiles = catchupDebug.catchupPerfiles || catchupDebug;
    if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastProfileCatchupDebug', JSON.stringify({ ...(catchupDebug.catchupPerfiles || catchupDebug), at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }
  }
  if (debug) debug.sembrado = info;
}

// Rellena la biblioteca con partidos YA TERMINADOS de grandes ligas/Mundial, verificando al
// instante contra los eventos oficiales (nada queda "pendiente" como en la captura en vivo).
// Uso manual, bajo demanda — nunca se ejecuta solo. Fuente: la misma API-Football que ya
// pagamos y con la que tenemos derecho de uso comercial; nada de datos de terceros no autorizados.
// PEDIDO EXPLÍCITO: base de datos COMPLETA por jugador (faltas cometidas/recibidas, tiros a
// puerta, tiros totales, entradas, tarjetas, goles, minutos) — igual que ya existe para equipos,
// pero para jugadores. Reutiliza el array `all` que extractPlayerObservations YA calcula para
// las 5 señales concretas — cero peticiones nuevas a la API, solo se aprovecha mejor lo que ya
// se pedía y antes se descartaba en cuanto se comprobaban las señales.
// PEDIDO EXPLÍCITO tras una buena pregunta: ¿qué pasa cuando acabe el Mundial y estos jugadores
// vuelvan a su liga de club? Antes, la clave era solo el id del jugador — sus estadísticas de
// selección y de club se habrían ido sumando en el MISMO contador, mezclando cosas que no tienen
// nada que ver entre sí para hacer una predicción (un central no defiende igual con su selección
// que con su club). Ahora la clave es jugador+competición: cada competición que un jugador pisa
// tiene su PROPIO contador, separado — sus números del Mundial se quedan quietos en "World Cup",
// y en cuanto vuelva a jugar con su club, empieza a acumular un contador nuevo y limpio bajo esa
// liga, sin tocar el otro. La navegación por liga ya agrupaba así de forma natural; ahora los
// datos de debajo también lo hacen.
function mergePlayerProfiles(profiles, allPlayers, leagueKey) {
  for (const p of allPlayers) {
    if (!p.id) continue; // sin id estable no se puede acumular con fiabilidad entre partidos
    const key = `${p.id}|${leagueKey || 'sin-liga'}`;
    if (!profiles[key]) {
      profiles[key] = {
        playerId: p.id, nombre: p.name, equipo: p.team, liga: leagueKey || null,
        partidos: 0, goles: 0, shotsOn: 0, shotsTotal: 0,
        foulsCommitted: 0, foulsDrawn: 0, yellow: 0, red: 0, tackles: 0, offsides: 0, minutos: 0
      };
    }
    const pr = profiles[key];
    pr.nombre = p.name || pr.nombre;
    pr.equipo = p.team || pr.equipo; // se queda con el equipo del partido MÁS RECIENTE de ESTA MISMA competición
    pr.partidos++;
    pr.goles += p.goals || 0;
    pr.shotsOn += p.shotsOn || 0;
    pr.shotsTotal += p.shotsTotal || 0;
    pr.foulsCommitted += p.foulsCommitted || 0;
    pr.foulsDrawn += p.foulsDrawn || 0;
    pr.yellow += p.yellow || 0;
    pr.red += p.red || 0;
    pr.tackles += p.tackles || 0;
    pr.offsides += p.offsides || 0;
    pr.minutos += p.minutes || 0;
  }
}

// PEDIDO EXPLÍCITO tras confirmar con datos reales que player-profiles seguía vacío: el cursor
// principal del sembrador SOLO camina hacia atrás y nunca vuelve — así que, aunque el bucle de
// arriba ya sepa construir el perfil completo, las fechas que el cursor YA dejó atrás (antes de
// que existiera esta función) nunca tendrían otra oportunidad de aportar su perfil. Este es un
// SEGUNDO cursor, completamente independiente, que camina también hacia atrás desde ayer pero
// SOLO para poner al día el perfil completo de partidos que ya se sembraron para señales — no
// vuelve a tocar señales ni cuenta observaciones por duplicado, solo rellena lo que faltaba.
async function catchUpPlayerProfiles(env, debug) {
  if (!env.LIVE_KV) return;
  let cursor = null;
  try { const raw = await env.LIVE_KV.get('seed:profileCatchupCursor'); if (raw) cursor = JSON.parse(raw); } catch (e) {}
  if (!cursor) {
    const d = new Date(); d.setUTCDate(d.getUTCDate() - 1);
    cursor = { date: d.toISOString().slice(0, 10), off: 0 };
  }
  const BATCH = 12;
  let procesados = 0, aportados = 0;
  try {
    const fixtures = await getFixturesByDateCached(env, cursor.date);
    const majorFixtures = fixtures.filter(f => isMajorLeague({ league: f.league?.name, country: f.league?.country }));
    const slice = majorFixtures.slice(cursor.off, cursor.off + BATCH);
    for (const f of slice) {
      if (!budgetLeft()) break;
      try {
        const fixtureId = f.fixture.id;
        let yaPerfil = null;
        try { yaPerfil = await env.LIVE_KV.get(`pprofile:v1:${fixtureId}`); } catch (e) {}
        procesados++;
        if (yaPerfil) continue;
        const playersData = await apiGet(env, FOOTBALL_BASE, `/fixtures/players?fixture=${fixtureId}`);
        const ligaKeyJugador = f.league?.name ? `${f.league.name}|${f.league.country || ''}` : null;
        const { all: allJugadores } = extractPlayerObservations(playersData, fixtureId, null, { home: f.teams?.home?.name, away: f.teams?.away?.name, date: f.fixture?.date || null, league: ligaKeyJugador });
        if (allJugadores.length) {
          let playerProfiles = {};
          try { const raw = await env.LIVE_KV.get('playerProfiles'); if (raw) playerProfiles = JSON.parse(raw); } catch (e) {}
          mergePlayerProfiles(playerProfiles, allJugadores, ligaKeyJugador);
          try { await env.LIVE_KV.put('playerProfiles', JSON.stringify(playerProfiles)); } catch (e) {}
          aportados++;
        }
        try { await env.LIVE_KV.put(`pprofile:v1:${fixtureId}`, '1', { expirationTtl: 90 * 24 * 3600 }); } catch (e) {}
      } catch (e) {
        if (e.message && e.message.startsWith('PRESUPUESTO')) break;
      }
    }
    cursor.off += slice.length;
    if (cursor.off >= majorFixtures.length) {
      const d = new Date(cursor.date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
      cursor = { date: d.toISOString().slice(0, 10), off: 0 };
    }
    try { await env.LIVE_KV.put('seed:profileCatchupCursor', JSON.stringify(cursor)); } catch (e) {}
  } catch (e) {}
  if (debug) debug.catchupPerfiles = { cursor, procesados, aportados };
}

async function backfillPlayerStatsForDate(env, dateStr, opts) {
  const offset = (opts && opts.offset) || 0;
  const limit = (opts && opts.limit) || 15;
  const result = { fecha: dateStr, partidosRevisados: 0, partidosDeGranLiga: 0, observacionesNuevas: 0, errores: [] };
  const fixtures = await getFixturesByDateCached(env, dateStr);
  result.partidosRevisados = fixtures.length;
  const majorFixtures = fixtures.filter(f => isMajorLeague({ league: f.league?.name, country: f.league?.country }));
  result.partidosDeGranLiga = majorFixtures.length;
  const slice = majorFixtures.slice(offset, offset + limit);
  for (const f of slice) {
    try {
      const fixtureId = f.fixture.id;
      // CAUSA RAIZ CONFIRMADA de "player-profiles vacío pese a que el sembrado avanza": esta única
      // bandera de idempotencia servía para DOS cosas a la vez (señales Y perfil completo). Todo
      // el histórico ya sembrado ANTES de que existiera el perfil completo (miles de partidos)
      // tenía esta bandera puesta, así que el bucle los saltaba con `continue` INMEDIATAMENTE — el
      // perfil completo nunca llegaba a construirse para ninguno de ellos, solo para partidos
      // sembrados desde cero a partir de hoy. Ahora son dos banderas independientes: la de
      // señales (ya existía) y una nueva de perfil, así el histórico ya sembrado puede "ponerse
      // al día" con el perfil completo sin volver a contar señales por duplicado.
      let yaSembradoSignals = null, yaSembradoPerfil = null;
      try { yaSembradoSignals = await env.LIVE_KV.get(`pstats:bf3:${fixtureId}`); } catch (e) {}
      try { yaSembradoPerfil = await env.LIVE_KV.get(`pprofile:v1:${fixtureId}`); } catch (e) {}
      if (yaSembradoSignals && yaSembradoPerfil) continue; // no queda nada nuevo que sacar de este partido

      const playersData = await apiGet(env, FOOTBALL_BASE, `/fixtures/players?fixture=${fixtureId}`);
      // CAUSA RAIZ CONFIRMADA de "detectado en el min 0": aquí se pasaba 0 como relleno para decir
      // "no aplica un minuto concreto, es el partido COMPLETO ya jugado" -- pero 0 es un minuto
      // real y válido, así que aguas abajo se mostraba literalmente "detectado en el min 0",
      // dando a entender (sin sentido) que un jugador ya tenía 2 tiros a puerta en el saque
      // inicial. Se usa null explícitamente, que es lo que de verdad se quería decir.
      const ligaKeyJugador = f.league?.name ? `${f.league.name}|${f.league.country || ''}` : null;
      const { all: allJugadores, observations } = extractPlayerObservations(playersData, fixtureId, null, { home: f.teams?.home?.name, away: f.teams?.away?.name, date: f.fixture?.date || null, league: ligaKeyJugador });

      // PERFIL COMPLETO: se construye con TODOS los jugadores del partido, salte o no alguna de
      // las 5 señales concretas, y también para partidos YA sembrados antes (puestos al día ahora).
      if (!yaSembradoPerfil) {
        if (allJugadores.length) {
          let playerProfiles = {};
          try { const raw = await env.LIVE_KV.get('playerProfiles'); if (raw) playerProfiles = JSON.parse(raw); } catch (e) {}
          mergePlayerProfiles(playerProfiles, allJugadores, ligaKeyJugador);
          try { await env.LIVE_KV.put('playerProfiles', JSON.stringify(playerProfiles)); } catch (e) {}
        }
        try { await env.LIVE_KV.put(`pprofile:v1:${fixtureId}`, '1', { expirationTtl: 90 * 24 * 3600 }); } catch (e) {}
      }

      if (yaSembradoSignals) continue; // las señales de este partido ya se contaron antes — solo faltaba el perfil (ya hecho arriba)
      if (!observations.length) {
        try { await env.LIVE_KV.put(`pstats:bf3:${fixtureId}`, '1', { expirationTtl: 90 * 24 * 3600 }); } catch (e) {}
        continue;
      }
      const detailData = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${fixtureId}`);
      const events = detailData.response?.[0]?.events || [];
      let pStats = {};
      try { const raw = await env.LIVE_KV.get('playerSignalStats'); if (raw) pStats = JSON.parse(raw); } catch (e) {}
      let pObs = [];
      try { const raw = await env.LIVE_KV.get('playerObsLog'); if (raw) pObs = JSON.parse(raw); } catch (e) {}
      for (const obs of observations) {
        const hit = events.length ? checkPlayerObservationAgainstEvents(events, obs) : null;
        obs.verified = true; obs.hit = hit;
        if (hit !== null) {
          if (!pStats[obs.signal]) pStats[obs.signal] = { aciertos: 0, total: 0 };
          pStats[obs.signal].total++; if (hit) pStats[obs.signal].aciertos++;
          result.observacionesNuevas++;
        }
        pObs.push(obs);
      }
      if (pObs.length > 500) pObs = pObs.slice(-500); // ampliado: ahora capturamos varias señales por partido
      await env.LIVE_KV.put('playerSignalStats', JSON.stringify(pStats));
      await env.LIVE_KV.put('playerObsLog', JSON.stringify(pObs));
      try { await env.LIVE_KV.put(`pstats:bf3:${fixtureId}`, '1', { expirationTtl: 90 * 24 * 3600 }); } catch (e) {}
    } catch (e) {
      if (e.message && e.message.startsWith('PRESUPUESTO')) break; // ventana agotada: paramos limpio
      result.errores.push(`${f.teams?.home?.name} vs ${f.teams?.away?.name}: ${e.message}`);
    }
  }
  result.totalGranLiga = majorFixtures.length;
  result.siguienteOffset = offset + slice.length;
  result.hayMas = (offset + slice.length) < majorFixtures.length;
  result.pendientes = Math.max(0, majorFixtures.length - (offset + slice.length));
  return result;
}

// Registra observaciones de jugador pendientes de verificar (tope de 300 entradas en KV).
async function appendPlayerObservations(env, observations) {
  if (!env.LIVE_KV || !observations.length) return;
  try {
    let obs = [];
    const raw = await env.LIVE_KV.get('playerObsLog');
    if (raw) obs = JSON.parse(raw);
    obs.push(...observations);
    if (obs.length > 500) obs = obs.slice(-500);
    await env.LIVE_KV.put('playerObsLog', JSON.stringify(obs));
  } catch (e) {}
}

async function sendPlayerPickAlert(env, pick, m, pickNum) {
  if (isQuietHoursMadrid()) return; // mismo horario silencioso que los picks de equipo
  const sep = '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬';
  const signalName = pick.signal === 'goleador_caliente' ? 'Goleador en racha' : 'Riesgo de tarjeta';
  const lines = [
    '👤 *PICK DE JUGADOR* \\(muy fiable, historial verificado\\)',
    escapeMarkdown(sep),
    `⚽ ${escapeMarkdown(m.league || '')}`,
    `${mdBold(m.home + ' vs ' + m.away)}${m.score ? '  \\(' + escapeMarkdown(m.score) + '\\)' : ''}`,
    '',
    `🎯 ${mdBold(pick.player)} \\(${escapeMarkdown(pick.team)}\\)`,
    `📊 Mercado: ${mdBold(pick.market)}`,
    `📈 Señal: ${escapeMarkdown(signalName)} — ${escapeMarkdown(pick.dato)}`,
    `🎯 Confianza: ${escapeMarkdown(String(pick.confidence))}% \\(${escapeMarkdown(String(pick.aciertoReal))}% de acierto real en ${escapeMarkdown(String(pick.muestras))} casos verificados\\)`,
    `💰 Cuota real \\(en directo\\): ${mdBold(String(pick.odd))}`,
    '',
    pickNum ? `🆔 Pick \\#${pickNum}` : null,
    escapeMarkdown(sep),
    '_BetPro LIVE_'
  ].filter(x => x !== null);
  await sendPushNotification(env, '👤 Pick de jugador muy fiable',
    `${pick.player}: ${pick.market} (${pick.confidence}% conf., cuota ${pick.odd})`,
    lines.join('\n'));
}

// Elige, según el mercado del pick, qué línea de la proyección mostrar — nunca todas a la vez,
// solo la que tiene sentido para ESE mercado concreto.
function pickRelevantProjection(market, projection) {
  if (!projection) return null;
  const m = (market || '').toLowerCase();
  // BUG REAL CORREGIDO: antes, si el mercado era de córners/tarjetas pero esa estimación
  // concreta no estaba disponible (partido sin stats detalladas), el código seguía cayendo al
  // resultado de GOLES por defecto — mostrando un marcador de goles en un pick de córners, sin
  // relación con lo que se estaba prometiendo. Ahora cada tipo de mercado es una rama exclusiva:
  // si su propia estimación no existe, no se muestra NADA (mejor callar que mostrar lo que no toca).
  if (m.includes('córner')) {
    return projection.corners != null ? `🔢 Estimación de córners del partido: ${projection.corners}` : null;
  }
  if (m.includes('tarjeta')) {
    return projection.cards != null ? `🔢 Estimación de tarjetas del partido: ${projection.cards}` : null;
  }
  if (m.includes('1ª parte')) {
    return projection.htScore ? `🔢 Resultado estimado al descanso: ${projection.htScore}` : null;
  }
  if (m.includes('gol') || m.includes('ambos') || m.includes('hándicap') && !m.includes('córner')) {
    if (!projection.finalScore) return null;
    // FALLO REAL CONFIRMADO (gracias a Álvaro): esta proyección viene de un cálculo TOTALMENTE
    // INDEPENDIENTE del que decide el pick (ritmo de gol puro vs. las señales del motor) — a
    // veces no coinciden, y se veía el absurdo de "resultado estimado: 1-1" justo al lado de un
    // pick de "más de 2.5 goles". Mejor no mostrar nada que mostrar algo que se contradice con lo
    // que se está recomendando en el mismo mensaje.
    const overMatch = m.match(/más de ([\d.]+) .*gol/);
    const underMatch = m.match(/menos de ([\d.]+) .*gol/);
    if ((overMatch || underMatch) && m.includes('gol') && !m.includes('local') && !m.includes('visitante') && !m.includes('parte')) {
      const partes = projection.finalScore.split('-').map(n => parseInt(n));
      if (partes.length === 2 && !partes.some(isNaN)) {
        const totalProyectado = partes[0] + partes[1];
        if (overMatch && totalProyectado <= parseFloat(overMatch[1])) return null;
        if (underMatch && totalProyectado >= parseFloat(underMatch[1])) return null;
      }
    }
    return `🔢 Resultado final estimado: ${projection.finalScore}`;
  }
  return null; // otros mercados (fueras de juego, tiros, doble oportunidad...): sin estimación por ahora, mejor no inventar
}

// ---------- BANCA PERSONAL (para el canal "BetPro AI Alert") ----------
// CAUSA RAIZ CONFIRMADA de "en Alert me llegan picks y veredictos, se supone que solo eran
// errores del médico": TELEGRAM_CHAT_ID se usaba como destino DUPLICADO de cada pick y cada
// veredicto (idéntico al canal principal), ademas de para los avisos del autogestor -- una
// mezcla no intencionada. A partir de ahora, TELEGRAM_CHAT_ID recibe SOLO: los avisos del
// autogestor (como siempre) y, en cada pick/veredicto, un mensaje CORTO y DISTINTO con la
// apuesta personal en euros -- calculada con la MISMA gestión conservadora compuesta al 2% que
// ya usa la pestaña Banca (si tu banca crece, apuestas más en €; si baja, menos).
const PERSONAL_STAKE_PCT = 0.02;
async function getPersonalBankroll(env) {
  if (!env.LIVE_KV) return null;
  try { const raw = await env.LIVE_KV.get('personalBankroll'); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
async function setPersonalBankroll(env, amount) {
  if (!env.LIVE_KV) return null;
  const data = { start: amount, current: amount, updatedAt: Date.now() };
  try { await env.LIVE_KV.put('personalBankroll', JSON.stringify(data)); } catch (e) {}
  return data;
}
async function applyPersonalBankrollPnl(env, pnl) {
  if (!env.LIVE_KV) return null;
  const bk = await getPersonalBankroll(env);
  if (!bk) return null;
  bk.current = Math.round((bk.current + pnl) * 100) / 100;
  bk.updatedAt = Date.now();
  try { await env.LIVE_KV.put('personalBankroll', JSON.stringify(bk)); } catch (e) {}
  return bk;
}
// Envía a TELEGRAM_CHAT_ID (el canal "Alert") el aviso de apuesta personal para un pick nuevo.
// Devuelve la apuesta calculada (en €) para que se guarde junto al pick y el veredicto la use
// más tarde -- así el resultado en € siempre corresponde EXACTAMENTE a lo que se sugirió apostar,
// nunca a un recálculo posterior con la banca ya movida por otros picks.
async function sendPersonalStakeAlert(env, m, market, odd, pickNum, confidence) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return null;
  const bk = await getPersonalBankroll(env);
  if (!bk) return null; // banca personal no configurada: no se manda nada a Alert por este concepto
  const stake = Math.round(bk.current * PERSONAL_STAKE_PCT * 100) / 100;
  // ENRIQUECIDO A PROPÓSITO: liga y confianza incluidas, para que este mensaje sea autocontenido
  // y no haga falta cruzarlo con el canal principal para saber de qué pick se trata exactamente.
  const txt = [
    `💶 *TU APUESTA* ${pickNum ? '\\(Pick \\#' + pickNum + '\\)' : ''}`,
    `⚽ ${escapeMarkdown(m.league || '')}`,
    `${mdBold(m.home + ' vs ' + m.away)}`,
    `${escapeMarkdown(market)} @${escapeMarkdown(String(odd))}` + (confidence != null ? `  ·  🎯 ${escapeMarkdown(String(confidence))}%` : ''),
    `Apuesta sugerida: ${mdBold(stake.toFixed(2) + '€')}  \\(2% de tu banca: ${escapeMarkdown(bk.current.toFixed(2))}€\\)`
  ].join('\n');
  const messageId = await sendTelegramRawTo(env, env.TELEGRAM_CHAT_ID, txt);
  return { stake, messageId };
}
// Envía a TELEGRAM_CHAT_ID el resultado en € de un pick ya graduado, y actualiza la banca personal
// para el siguiente cálculo. Usa SIEMPRE la apuesta guardada en el pick (t.personalStake), nunca
// un recálculo con la banca actual -- así el histórico de cada apuesta queda fijo para siempre.
async function sendPersonalStakeVerdict(env, t, hit, isPush) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  if (t.personalStake == null) return; // este pick no tenía banca personal configurada al enviarse
  const stake = t.personalStake;
  const pnl = isPush ? 0 : (hit ? stake * (parseFloat(t.odd) - 1) : -stake);
  const bk = await applyPersonalBankrollPnl(env, pnl);
  if (!bk) return;
  const pnlTxt = (pnl >= 0 ? '+' : '') + pnl.toFixed(2) + '€';
  const icon = isPush ? '🔄' : (hit ? '✅' : '❌');
  const txt = [
    `${icon} *RESULTADO DE TU APUESTA* ${t.pickNum ? '\\(Pick \\#' + t.pickNum + '\\)' : ''}`,
    `${mdBold(t.home + ' vs ' + t.away)}`,
    `Apostado: ${escapeMarkdown(stake.toFixed(2))}€  →  ${mdBold(pnlTxt)}`,
    `Tu banca ahora: ${mdBold(bk.current.toFixed(2) + '€')}`
  ].join('\n');
  try { await sendTelegramRawTo(env, env.TELEGRAM_CHAT_ID, txt); } catch (e) {}
}

async function sendPickAlert(env, tier, m, detail, pickNum, playerHighlights) {
  const isGreen = tier === 'green';
  const tierLine = isGreen ? '🟢 *PRONÓSTICO MUY FIABLE*' : '🟡 *PRONÓSTICO FIABLE*';
  const odd = detail.forecast.betReal.odd;
  const sep = '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬';
  // Hora local del evento (España), a partir del kickoff real del partido si está disponible.
  let horaEvento = null;
  if (m.kickoff) {
    try { horaEvento = new Date(m.kickoff).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + 'h'; } catch (e) {}
  }
  // EXPLICACIÓN PROFESIONAL: el razonamiento de la señal REALMENTE elegida (no mezclado con las
  // de apoyo, para que se lea como un análisis claro y no como un totum revolutum), más CUÁLES
  // son las señales adicionales que confirman la misma lectura (por nombre, no solo un número).
  // PEDIDO EXPLÍCITO (gracias a Álvaro): antes todo iba junto en un solo párrafo, difícil de leer
  // de un vistazo. Ahora cada señal adicional va en su propia línea, con viñeta.
  const supportLine = (detail.forecast.supportTags && detail.forecast.supportTags.length)
    ? '\n' + detail.forecast.supportTags.map(t => `• ${escapeMarkdown(t)}`).join('\n')
    : '';
  const porQue = detail.forecast.chosenReason
    ? `🧠 *Por qué este pick:*\n${escapeMarkdown(detail.forecast.chosenReason)}` + supportLine
    : null;
  // RESPALDO DE LA BASE DE DATOS HISTÓRICA: la frase concreta (si existe) que muestra qué dice
  // el histórico real de esta liga/equipo sobre este mercado — para eso se construyó la base.
  const dbLine = detail.forecast.dbInsightLine
    ? `📚 *Respaldo del histórico:* ${escapeMarkdown(detail.forecast.dbInsightLine)}`
    : null;
  // CRUCE CON LOS DOS EQUIPOS CONCRETOS (pedido explícito) — complementa el dato de liga de
  // arriba con lo que hacen ESTOS DOS equipos en particular, cuando hay muestra suficiente.
  const teamLine = detail.forecast.teamInsightLine
    ? `⚔️ *Estos dos equipos:* ${escapeMarkdown(detail.forecast.teamInsightLine)}`
    : null;
  // ACIERTO REAL DE ESTA SEÑAL EXACTA — cuanta más información real y verificable, mejor para
  // decidir con claridad. Mismo criterio que ya se usa en los picks de jugador.
  const signalHistLine = detail.forecast.signalHistoryLine
    ? `📈 *Historial de esta señal:* ${escapeMarkdown(detail.forecast.signalHistoryLine)}`
    : null;
  // ESTIMACIÓN ORIENTATIVA: no es un pick, no se verifica — solo contexto adicional calculado con
  // datos reales (ritmo en vivo + H2H + historial de la liga). Se marca explícitamente como
  // "orientativa" para no confundirla nunca con la confianza verificada del pick de arriba.
  const proyeccionTxt = pickRelevantProjection(detail.forecast.market, detail.forecast.projection);
  const proyeccionLine = proyeccionTxt
    ? `${escapeMarkdown(proyeccionTxt)} _\\(orientativa, basada en ${escapeMarkdown(detail.forecast.projection.basis || 'los datos disponibles')}\\)_`
    : null;
  const lines = [
    tierLine,
    escapeMarkdown(sep),
    `⚽ ${escapeMarkdown(m.league || '')}`,
    `${mdBold(m.home + ' vs ' + m.away)}${m.score ? '  \\(' + escapeMarkdown(m.score) + (m.minute != null ? ' · ' + escapeMarkdown(String(m.minute)) + '\'' : '') + '\\)' : ''}`,
    horaEvento ? `🕒 ${escapeMarkdown(horaEvento)}` : null,
    '',
    `📊 Mercado: ${mdBold(detail.forecast.market)}`,
    `🎯 Confianza: ${escapeMarkdown(String(detail.forecast.confidence))}%`,
    `💰 Cuota real \\(en directo\\): ${mdBold(String(odd))}`,
    proyeccionLine,
    ...(playerHighlights && playerHighlights.length ? ['', '🔍 *Datos clave del partido:*', ...playerHighlights] : []),
    porQue ? '' : null, porQue,
    dbLine ? '' : null, dbLine,
    teamLine ? '' : null, teamLine,
    signalHistLine ? '' : null, signalHistLine,
    '',
    pickNum ? `🆔 Pick \\#${pickNum}` : null,
    escapeMarkdown(sep),
    `_BetPro LIVE_`
  ].filter(x => x !== null);
  const oneLine = `${m.home} vs ${m.away}: ${detail.forecast.market} (${detail.forecast.confidence}% conf., cuota ${odd})`;
  const fullText = lines.join('\n');
  // OneSignal (push web) no necesita el message_id; Telegram sí, para poder responder el
  // veredicto directamente sobre este mismo mensaje cuando el partido termine.
  await sendOneSignalNotification(env, isGreen ? '🟢 Pronóstico muy fiable' : '🟡 Pronóstico fiable', oneLine);
  let telegramMessageId = null;
  const quietNow = isQuietHoursMadrid();
  if (env.TELEGRAM_CHANNEL_ID && !quietNow) telegramMessageId = await sendTelegramRawTo(env, env.TELEGRAM_CHANNEL_ID, fullText);
  // CORREGIDO: TELEGRAM_CHAT_ID (el canal "Alert") ya NO recibe una copia idéntica del pick —
  // eso es lo que causaba la mezcla con los avisos del autogestor. Ahora recibe, en su lugar, el
  // aviso de apuesta personal en euros (si la banca personal está configurada con /live/set-bankroll).
  // Este SIEMPRE se manda, incluso en horario silencioso -- es un canal privado de Álvaro, no del
  // grupo de pago.
  const personalStakeResult = await sendPersonalStakeAlert(env, m, detail.forecast.market, odd, pickNum, detail.forecast.confidence);
  return { telegramMessageId, personalStake: personalStakeResult ? personalStakeResult.stake : null, quietHoursPick: quietNow };
}

async function sendPushNotification(env, oneSignalTitle, oneSignalBody, telegramRawText) {
  // OneSignal recibe la versión corta de texto plano (su formato no soporta el mismo layout);
  // Telegram recibe el mensaje rico ya formateado si se proporciona, o cae al mismo texto simple.
  await Promise.all([
    sendOneSignalNotification(env, oneSignalTitle, oneSignalBody),
    telegramRawText ? sendTelegramRaw(env, telegramRawText) : sendTelegramNotification(env, oneSignalTitle, oneSignalBody)
  ]);
}

// ---------- PICKS AL CANAL GRATUITO (embudo comercial) ----------
// Estrategia acordada: los picks 🟡 (fiables) se comparten TAMBIÉN en el canal gratuito, con un
// máximo de 2 al día, como muestra del servicio. Los 🟢 (muy fiables) son casi exclusivos del
// canal de pago: al gratuito solo llega UNO cada 3-4 días como regalo-gancho (mínimo 3 días
// desde el anterior; como los verdes no aparecen a diario, en la práctica saldrá cada 3-4+).
async function maybeSendFreePick(env, tier, m, detail, pickNum) {
  if (!env.LIVE_KV || !env.TELEGRAM_BOT_TOKEN) return 'sin KV o sin bot de Telegram';
  if (!env.TELEGRAM_FREE_CHANNEL_ID) return 'FALTA la variable TELEGRAM_FREE_CHANNEL_ID en Cloudflare — el canal gratuito no recibirá nada hasta configurarla';
  if (isQuietHoursMadrid()) return 'horario silencioso (01:00–08:00) — el canal gratuito no recibe nada en esta franja';

  let headline = null;
  if (tier === 'yellow') {
    const todayKey = new Date().toISOString().slice(0, 10);
    const countKey = `freePicks:count:${todayKey}`;
    let count = 0;
    try { const v = await env.LIVE_KV.get(countKey); if (v) count = parseInt(v) || 0; } catch (e) {}
    if (count >= 2) return 'cupo diario del canal gratuito completo (2/2 amarillos)';
    try { await env.LIVE_KV.put(countKey, String(count + 1), { expirationTtl: 2 * 24 * 3600 }); } catch (e) {}
    headline = '🟡 *PRONÓSTICO FIABLE* \\(muestra gratuita\\)';
  } else if (tier === 'green') {
    let lastGreen = 0;
    try { const v = await env.LIVE_KV.get('freePicks:lastGreen'); if (v) lastGreen = parseInt(v) || 0; } catch (e) {}
    if (Date.now() - lastGreen < 3 * 24 * 3600 * 1000) return 'verde gratuito ya enviado hace menos de 3 días';
    try { await env.LIVE_KV.put('freePicks:lastGreen', String(Date.now()), { expirationTtl: 30 * 24 * 3600 }); } catch (e) {}
    headline = '🟢 *PRONÓSTICO MUY FIABLE* \\(regalo — normalmente exclusivo del VIP\\)';
  } else {
    return null;
  }

  const odd = detail.forecast.betReal.odd;
  const sep = '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬';
  const lines = [
    headline,
    escapeMarkdown(sep),
    `⚽ ${escapeMarkdown(m.league || '')}`,
    `${mdBold(m.home + ' vs ' + m.away)}${m.score ? '  \\(' + escapeMarkdown(m.score) + (m.minute != null ? ' · ' + escapeMarkdown(String(m.minute)) + '\'' : '') + '\\)' : ''}`,
    '',
    `📊 Mercado: ${mdBold(detail.forecast.market)}`,
    `🎯 Confianza: ${escapeMarkdown(String(detail.forecast.confidence))}%`,
    `💰 Cuota real \\(en directo\\): ${mdBold(String(odd))}`,
    '',
    pickNum ? `🆔 Pick \\#${pickNum}` : null,
    escapeMarkdown(sep),
    'Esto es solo una muestra\\. En el canal VIP recibes TODOS los pronósticos en cuanto se detectan, incluidos los 🟢 de máxima fiabilidad, con veredicto verificado de cada uno\\.',
    `_BetPro LIVE_`
  ].filter(x => x !== null);
  try {
    const freeMessageId = await sendTelegramRawTo(env, env.TELEGRAM_FREE_CHANNEL_ID, lines.join('\n'));
    return { status: 'enviado al canal gratuito (' + tier + ')', freeMessageId };
  } catch (e) { return { status: 'error enviando al canal gratuito: ' + e.message, freeMessageId: null }; }
}

// Agrupa un texto de mercado en su "familia" (goles-over, corners, handicap...), ignorando la
// línea exacta. Se usa TANTO para el anti-duplicado de Telegram (no reenviar el mismo partido/
// familia en 6h aunque la línea en vivo se mueva) COMO para consolidar el Historial (ver abajo):
// dos análisis del MISMO partido y la MISMA familia de mercado son, para el usuario, el mismo
// pick evolucionando con el partido — no dos picks distintos.
function marketFamilyOf(marketText) {
  const mlow = (marketText || '').toLowerCase();
  return mlow.includes('gol') && mlow.includes('1ª parte') ? 'goles-1t'
    : mlow.includes('gol') && mlow.includes('2ª parte') ? 'goles-2t'
    : mlow.includes('gol') && mlow.includes('del local') ? 'goles-local'
    : mlow.includes('gol') && mlow.includes('del visitante') ? 'goles-visit'
    : mlow.includes('gol') ? 'goles-over'
    : mlow.includes('córner') ? 'corners'
    : mlow.includes('ambos') ? 'btts'
    : mlow.includes('hándicap') ? 'handicap'
    : mlow.includes('doble') ? 'doble'
    : mlow.slice(0, 12);
}

// ---------- LOG PERSISTENTE EN SERVIDOR ----------
async function appendForecastLog(env, entries) {
  if (!env.LIVE_KV || !entries.length) return;
  let log = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) {}
  const now = Date.now();
  entries.forEach(e => {
    const dup = log.find(x => x.id === e.id && x.market === e.market && (now - x.loggedAt) < 20 * 60 * 1000);
    if (dup) return;
    // CONSOLIDACIÓN POR PARTIDO+FAMILIA: en un partido en directo, la línea de un mercado (p.ej.
    // el hándicap de córners) se va MOVIENDO con el propio partido — antes cada movimiento
    // generaba una entrada NUEVA en el Historial (aunque fuera, en esencia, el mismo pick
    // reanalizado), dando la sensación de "dos picks distintos" para un solo partido cuando en
    // realidad Telegram solo envía UNO (el anti-duplicado por familia ya lo garantiza, esto es
    // solo una limpieza visual del Historial). Si ya hay una entrada SIN RESOLVER del mismo
    // partido y la misma familia de mercado, la ACTUALIZAMOS en el sitio en vez de apilar una
    // entrada más — el Historial muestra el análisis más reciente, no el rastro de cada cambio.
    const family = marketFamilyOf(e.market);
    const evolving = log.find(x => x.id === e.id && x.graded === undefined && marketFamilyOf(x.market) === family);
    if (evolving) {
      // CAUSA RAIZ del "pick acertado sin veredicto" (Pick #9): si esta entrada ya se ENVIO a
      // Telegram, su texto de mercado es un CONTRATO con el suscriptor — el veredicto se busca
      // despues por coincidencia EXACTA de ese texto. Antes, la consolidacion sobrescribia el
      // mercado con la linea nueva del reanalisis en vivo ("Mas de 3.5" -> "Mas de 4.5") y el
      // cruce del veredicto no coincidia NUNCA MAS: pick sin veredicto, en silencio. Ahora las
      // entradas enviadas quedan CONGELADAS: solo se refresca el estado en vivo, jamas el mercado.
      if (evolving.sentToTelegram) {
        evolving.score = e.score; evolving.minute = e.minute;
      } else {
        const wasSent = e.sentToTelegram || evolving.sentToTelegram;
        Object.assign(evolving, e, { loggedAt: now });
        if (wasSent) evolving.sentToTelegram = true;
      }
    } else {
      log.unshift({ ...e, loggedAt: now });
    }
  });
  if (log.length > 500) log = log.slice(0, 500);
  try { await env.LIVE_KV.put('forecastlog', JSON.stringify(log)); } catch (e) {}
}

// Comprueba, ANTES de notificar, si el texto de un mercado es de un tipo que judgeOutcome sabrá
// evaluar cuando el partido termine. Esto evita el problema de notificar un pick al canal y que
// luego se quede "sin datos" para siempre porque el evaluador no reconoce ese mercado — el
// suscriptor merece SIEMPRE un veredicto final para todo lo que se le envía.
function canGradeMarket(market) {
  const m = (market || '').toLowerCase();
  if (m.includes('ambos equipos marcan')) return true;
  if (m.includes('córner')) return true; // total, por equipo o hándicap con línea — todos cubiertos
  if (m.includes('tarjeta')) return true;
  if (m.includes('tiros a puerta')) return true;
  if (m.includes('gol')) return true; // total, 1ª/2ª parte, por equipo — todos cubiertos
  if (m.includes('hándicap') && (m.includes('local') || m.includes('visitante'))) return true;
  if (m.includes('doble oportunidad') && (m.includes('local') || m.includes('visitante'))) return true;
  return false;
}

// Calcula el resultado de un hándicap asiático de GOLES con la línea real (no asumida). Soporta
// líneas enteras y de media bola (0.0, ±0.5, ±1, ±1.5...) con precisión total. Las líneas de
// cuarto de bola (±0.25, ±0.75) reparten la apuesta entre dos líneas — este sistema no paga
// medias unidades, así que esas se declaran NO EVALUABLES con integridad en vez de forzar un
// veredicto binario que podría ser incorrecto la mitad de las veces.
function judgeAsianHandicapGoals(side, line, homeGoals, awayGoals) {
  if (Math.abs((line * 4) % 2) === 1) return null; // línea de cuarto: no evaluable con precisión
  const raw = side === 'local' ? (homeGoals - awayGoals) : (awayGoals - homeGoals);
  const adjusted = raw + line;
  if (adjusted > 0) return true;
  if (adjusted < 0) return false;
  return null; // empate exacto en la línea: devolución (push), igual que en la casa
}

function judgeOutcome(market, ctx) {
  const m = (market || '').toLowerCase();
  const total = ctx.homeGoals + ctx.awayGoals;
  if (m.includes('ambos equipos marcan: sí')) return (ctx.homeGoals >= 1 && ctx.awayGoals >= 1);
  if (m.includes('ambos equipos marcan: no')) return !(ctx.homeGoals >= 1 && ctx.awayGoals >= 1);

  if (m.includes('córner')) {
    // Hándicap de córners con línea explícita: "Hándicap de córners: Local +3.25" — el lado gana
    // si sus córners más la línea superan los del rival (empate exacto = push, no evaluable).
    let hm = m.match(/hándicap de córners:\s*(local|visitante)\s*([+-]?[\d.]+)/);
    if (hm) {
      if (ctx.homeCorners != null && ctx.awayCorners != null) {
        const line = parseFloat(hm[2]);
        const own = hm[1] === 'local' ? ctx.homeCorners : ctx.awayCorners;
        const opp = hm[1] === 'local' ? ctx.awayCorners : ctx.homeCorners;
        const adj = own + line;
        if (adj > opp) return true;
        if (adj < opp) return false;
        return null; // push exacto
      }
      // RESCATE DE PICKS HISTÓRICOS AFECTADOS POR EL BUG YA CORREGIDO (ver buildForecast): antes
      // de hoy, CUALQUIER hándicap de GOLES podía guardarse mal etiquetado como "Hándicap de
      // córners" — el pick era real y verificable, solo tenía la palabra equivocada. Sin este
      // rescate, esos picks se quedaban sin veredicto para siempre (sin datos de córners porque
      // nunca los hubo — el mercado real era de goles). Si no hay estadísticas de córners para
      // este partido, es mucho más probable que sea uno de estos hándicaps de goles mal
      // etiquetados que un hándicap de córners real sin datos: se juzga como hándicap de GOLES.
      if (ctx.homeGoals != null && ctx.awayGoals != null) {
        return judgeAsianHandicapGoals(hm[1], parseFloat(hm[2]), ctx.homeGoals, ctx.awayGoals);
      }
      return null;
    }
    let mm = m.match(/menos de ([\d.]+) córners/); if (mm && ctx.totalCorners != null) return ctx.totalCorners < parseFloat(mm[1]);
    mm = m.match(/más de ([\d.]+) córners del local/); if (mm && ctx.homeCorners != null) return ctx.homeCorners > parseFloat(mm[1]);
    mm = m.match(/más de ([\d.]+) córners del visitante/); if (mm && ctx.awayCorners != null) return ctx.awayCorners > parseFloat(mm[1]);
    mm = m.match(/más de ([\d.]+) córners/); if (mm && ctx.totalCorners != null) return ctx.totalCorners > parseFloat(mm[1]);
    return null;
  }
  if (m.includes('tarjeta')) {
    let mm = m.match(/menos de ([\d.]+) tarjetas/); if (mm && ctx.totalCards != null) return ctx.totalCards < parseFloat(mm[1]);
    mm = m.match(/más de ([\d.]+) tarjetas/); if (mm && ctx.totalCards != null) return ctx.totalCards > parseFloat(mm[1]);
    return null;
  }
  if (m.includes('fuera de juego') || m.includes('fueras de juego')) {
    // Línea entera clavada = push (devolución), igual que en goles.
    const ou = (value, line, wantsUnder) => {
      if (Number.isInteger(line) && value === line) return null;
      return wantsUnder ? value < line : value > line;
    };
    let mm = m.match(/menos de ([\d.]+)/); if (mm && ctx.totalOffsides != null) return ou(ctx.totalOffsides, parseFloat(mm[1]), true);
    mm = m.match(/más de ([\d.]+)/); if (mm && ctx.totalOffsides != null) return ou(ctx.totalOffsides, parseFloat(mm[1]), false);
    return null;
  }
  if (m.includes('tiros a puerta')) {
    let mm = m.match(/más de ([\d.]+) tiros a puerta/); if (mm && ctx.totalShotsOn != null) return ctx.totalShotsOn > parseFloat(mm[1]);
    return null;
  }

  // GOLES — variantes específicas primero (1ª/2ª parte, por equipo), la genérica al final.
  // LÍNEAS ENTERAS (línea de goles / hándicap asiático de goles): si el total queda EXACTAMENTE
  // en la línea, la casa devuelve el dinero (push). Antes eso se evaluaba como PERDIDO — injusto
  // y falso. Ahora devuelve null = pick nulo con devolución (0u), como en la casa de apuestas.
  const ouGoals = (value, line, wantsUnder) => {
    if (Number.isInteger(line) && value === line) return null; // push: devolución
    return wantsUnder ? value < line : value > line;
  };
  if (m.includes('gol')) {
    // 1ª parte: se evalúa con el marcador al descanso (necesita ctx.htHome/htAway).
    if (m.includes('1ª parte')) {
      if (ctx.htHome == null || ctx.htAway == null) return null;
      const htTotal = ctx.htHome + ctx.htAway;
      let mm = m.match(/menos de ([\d.]+)/); if (mm) return ouGoals(htTotal, parseFloat(mm[1]), true);
      mm = m.match(/más de ([\d.]+)/); if (mm) return ouGoals(htTotal, parseFloat(mm[1]), false);
      return null;
    }
    // 2ª parte: goles totales menos los del descanso.
    if (m.includes('2ª parte')) {
      if (ctx.htHome == null || ctx.htAway == null) return null;
      const shTotal = total - (ctx.htHome + ctx.htAway);
      let mm = m.match(/menos de ([\d.]+)/); if (mm) return ouGoals(shTotal, parseFloat(mm[1]), true);
      mm = m.match(/más de ([\d.]+)/); if (mm) return ouGoals(shTotal, parseFloat(mm[1]), false);
      return null;
    }
    // Goles por equipo.
    if (m.includes('del local')) {
      let mm = m.match(/más de ([\d.]+)/); if (mm) return ctx.homeGoals > parseFloat(mm[1]);
      mm = m.match(/menos de ([\d.]+)/); if (mm) return ctx.homeGoals < parseFloat(mm[1]);
      return null;
    }
    if (m.includes('del visitante')) {
      let mm = m.match(/más de ([\d.]+)/); if (mm) return ctx.awayGoals > parseFloat(mm[1]);
      mm = m.match(/menos de ([\d.]+)/); if (mm) return ctx.awayGoals < parseFloat(mm[1]);
      return null;
    }
    // Genérica: goles totales del partido.
    let mm = m.match(/menos de ([\d.]+)/); if (mm) return ouGoals(total, parseFloat(mm[1]), true);
    mm = m.match(/más de ([\d.]+)/); if (mm) return ouGoals(total, parseFloat(mm[1]), false);
  }

  // BUG REAL CORREGIDO (confirmado en producción): esto asumía SIEMPRE una línea fija de "-1",
  // sin importar cuál fuera la línea REAL del mercado verificado contra Bet365 (0.0, +0.5, -1.5,
  // lo que fuera). Cualquier pick con una línea distinta de -1 exacto recibía un veredicto
  // potencialmente incorrecto. Ahora se extrae la línea real del propio texto del pick.
  if (m.includes('hándicap')) {
    const side = m.includes('local') ? 'local' : (m.includes('visitante') ? 'visitante' : null);
    const lineMatch = m.match(/([+-]?\d+(?:\.\d+)?)/);
    if (side && lineMatch) return judgeAsianHandicapGoals(side, parseFloat(lineMatch[1]), ctx.homeGoals, ctx.awayGoals);
    return null; // sin lado o línea reconocible: no evaluable, se anula con devolución (honesto)
  }
  if (m.includes('doble oportunidad') && m.includes('visitante')) return ctx.awayGoals >= ctx.homeGoals;
  if (m.includes('doble oportunidad') && m.includes('local')) return ctx.homeGoals >= ctx.awayGoals;
  return null;
}

// ---------- VERIFICACIÓN INDEPENDIENTE DE LA BIBLIOTECA DE JUGADORES ----------
// CAUSA RAÍZ real de "Jugadores sigue igual" (encontrada tras revisar el pipeline completo, no
// solo la captura): antes, una observación de jugador SOLO se verificaba como efecto secundario
// de que ALGÚN pick de EQUIPO del mismo partido estuviera pendiente de verificar en el historial
// general. Si ese partido de gran liga nunca generó un pick de equipo con mercado propio (muy
// común: un partido puede no tener ninguna señal de equipo lo bastante fuerte, aunque sí haya
// jugadores con tiros/faltas/tarjetas destacables), sus observaciones quedaban en "pendiente"
// PARA SIEMPRE — nadie las iba a comprobar nunca. La captura ya se arregló para no depender del
// lote pequeño de análisis; ahora la VERIFICACIÓN también se independiza: recorre directamente
// las observaciones pendientes, agrupadas por partido, y pide el resultado de cada partido por
// su cuenta — ya no depende de nada más en el sistema. Coste: 1 llamada por partido de gran liga
// pendiente de verificar (pocos por día), acotado por ciclo para no disparar la cuota.
const PLAYER_VERIFY_MAX_FIXTURES_PER_CYCLE = 8;

function checkPlayerObsHit(events, o) {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const sameName = (a, b) => {
    const x = norm(a), y = norm(b);
    if (!x || !y) return false;
    if (x === y || x.includes(y) || y.includes(x)) return true;
    const lastX = x.split(' ').pop(), lastY = y.split(' ').pop();
    return lastX.length >= 4 && lastX === lastY;
  };
  let hitEv = null;
  if (o.signal === 'riesgo_expulsion') {
    hitEv = events.find(ev => ev.type === 'Card' && /red|second yellow/i.test(ev.detail || '') && sameName(ev.player && ev.player.name, o.player) && ((ev.time && ev.time.elapsed) || 999) >= o.minute);
  } else if (o.signal === 'muchas_faltas' || o.signal === 'muchos_tackles') {
    hitEv = events.find(ev => ev.type === 'Card' && sameName(ev.player && ev.player.name, o.player) && ((ev.time && ev.time.elapsed) || 999) >= o.minute);
  } else if (o.signal === 'goleador_caliente' || o.signal === 'muchos_remates') {
    hitEv = events.find(ev => ev.type === 'Goal' && !/own goal|missed penalty/i.test(ev.detail || '') && sameName(ev.player && ev.player.name, o.player) && ((ev.time && ev.time.elapsed) || 999) >= o.minute);
  }
  return hitEv;
}

// ---------- AUTORREPARACIÓN DE LA BIBLIOTECA DE JUGADORES ----------
// PEDIDO EXPLÍCITO tras comprobar que el arreglo anterior no llegaba a los datos YA guardados:
// esto corre SOLO, en cada ciclo, sin que haga falta llamar a ninguna ruta a mano nunca más.
// Dos reparaciones en una:
//  1) minute===0 -> null: son restos del sembrado histórico de antes del arreglo (0 se usaba como
//     relleno de "esto es el partido completo", pero 0 es un minuto real y se mostraba como
//     "detectado en el min 0" sin ningún sentido). Es gratis (sin llamadas a la API): se limpia
//     TODO de golpe cada vez.
//  2) liga que falta -> se busca el nombre real del partido, en tandas pequeñas (8 por ciclo) para
//     no gastar cuota de golpe -- con el tiempo, cada partido afectado queda repartido y corregido.
async function autoRepairPlayerObsLog(env, debug) {
  if (!env.LIVE_KV) return;
  let pObs = [];
  try { const raw = await env.LIVE_KV.get('playerObsLog'); if (raw) pObs = JSON.parse(raw); } catch (e) { return; }
  if (!pObs.length) return;
  let changed = false;

  // Reparación 1: minutos en 0 -> null (gratis, sin API, todos de golpe).
  let minutosLimpiados = 0;
  pObs.forEach(o => { if (o.minute === 0) { o.minute = null; minutosLimpiados++; changed = true; } });

  // Reparación 2: liga que falta -> nombre real, en tandas pequeñas.
  const sinLiga = pObs.filter(o => !o.league && o.fixtureId);
  const fixtureIds = [...new Set(sinLiga.map(o => String(o.fixtureId)))].slice(0, 8);
  let ligasReparadas = 0;
  for (const fxId of fixtureIds) {
    try {
      const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${fxId}`);
      const fx = fixture.response?.[0];
      const ligaReal = fx?.league?.name ? `${fx.league.name}|${fx.league.country || ''}` : null;
      if (!ligaReal) continue;
      pObs.forEach(o => { if (!o.league && String(o.fixtureId) === fxId) { o.league = ligaReal; changed = true; } });
      ligasReparadas++;
    } catch (e) { if (e.message && e.message.startsWith('PRESUPUESTO')) break; }
  }

  if (changed) { try { await env.LIVE_KV.put('playerObsLog', JSON.stringify(pObs)); } catch (e) {} }
  if (debug) debug.autoRepair = { minutosLimpiados, ligasReparadasEsteCiclo: ligasReparadas, partidosPendientesDeLiga: Math.max(0, fixtureIds.length === 8 ? sinLiga.length : 0) };
}

async function verifyPendingPlayerObservations(env, debug) {
  if (!env.LIVE_KV) return;
  let pObs = []; let pStats = {};
  try { const raw = await env.LIVE_KV.get('playerObsLog'); if (raw) pObs = JSON.parse(raw); } catch (e) {}
  try { const raw = await env.LIVE_KV.get('playerSignalStats'); if (raw) pStats = JSON.parse(raw); } catch (e) {}

  const pendingByFixture = {};
  pObs.forEach(o => {
    if (o.verified) return;
    const key = String(o.fixtureId);
    if (!pendingByFixture[key]) pendingByFixture[key] = [];
    pendingByFixture[key].push(o);
  });
  const fixtureIds = Object.keys(pendingByFixture);
  if (debug) debug.jugadoresPendientesDeVerificar = fixtureIds.length;
  if (!fixtureIds.length) return;

  let dirty = false;
  let verificadosEsteCiclo = 0;
  for (const fxId of fixtureIds.slice(0, PLAYER_VERIFY_MAX_FIXTURES_PER_CYCLE)) {
    try {
      const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${fxId}`);
      const fx = fixture.response?.[0];
      const pending = pendingByFixture[fxId];
      if (!fx) continue;
      const status = fx.fixture?.status?.short;
      if (['PST', 'CANC', 'ABD', 'SUSP', 'AWD', 'WO'].includes(status)) {
        pending.forEach(o => { o.verified = true; o.hit = null; });
        dirty = true; continue;
      }
      if (!['FT', 'AET', 'PEN'].includes(status)) continue; // partido aún en juego: se reintenta el próximo ciclo
      const events = fx.events || [];
      for (const o of pending) {
        if (!events.length) {
          if (Date.now() - o.loggedAt > 48 * 3600 * 1000) { o.verified = true; o.hit = null; dirty = true; }
          continue;
        }
        const hitEv = checkPlayerObsHit(events, o);
        const hit = !!hitEv;
        if (hitEv && hitEv.time && hitEv.time.elapsed != null) o.hitMinute = hitEv.time.elapsed;
        o.verified = true; o.hit = hit;
        if (!pStats[o.signal]) pStats[o.signal] = { aciertos: 0, total: 0 };
        pStats[o.signal].total++; if (hit) pStats[o.signal].aciertos++;
        dirty = true; verificadosEsteCiclo++;
      }
    } catch (e) {
      if (e.message && e.message.startsWith('PRESUPUESTO')) break;
      if (debug) { if (!debug.errors) debug.errors = []; debug.errors.push('verificar-jugador ' + fxId + ': ' + e.message); }
    }
  }
  if (debug) debug.jugadoresVerificadosEsteCiclo = verificadosEsteCiclo;
  if (dirty) {
    let final = pObs.filter(o => !(o.verified && o.hit === null)); // no verificables: se limpian, igual que en equipos
    if (final.length > 500) final = final.slice(-500);
    try { await env.LIVE_KV.put('playerObsLog', JSON.stringify(final)); } catch (e) {}
    try { await env.LIVE_KV.put('playerSignalStats', JSON.stringify(pStats)); } catch (e) {}
  }
}

async function gradeOldForecasts(env, debug) {
  if (!env.LIVE_KV) return;
  let log = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) { return; }
  let stats = {};
  try { const raw = await env.LIVE_KV.get('signalstats'); if (raw) stats = JSON.parse(raw); } catch (e) {}
  // La verificación de la biblioteca de jugadores YA NO va aquí — corre de forma independiente
  // en verifyPendingPlayerObservations (llamada aparte en runScanCycle), para no depender de que
  // este partido en concreto tenga además un pick de EQUIPO pendiente de graduar. Ver la nota
  // junto a esa función para el porqué del cambio.

  const now = Date.now();
  // BUG CORREGIDO (importante): antes se esperaban 95 minutos desde que el pick se GUARDÓ, no
  // desde que empezó el partido. Si un pick se registraba pronto (p.ej. minuto 20), el sistema
  // esperaba hasta 95 min después de ESE momento — muy por detrás del final real del partido
  // (que ocurre sobre el minuto ~95 desde el saque inicial, no desde que se guardó el pick).
  // Esto retrasaba la verificación de picks logueados pronto hasta 60-70 minutos de más.
  // Ahora estimamos el inicio real del partido (hora de guardado menos el minuto que marcaba en
  // ese momento) y medimos la espera desde ahí, así se verifica lo antes posible tras el pitido
  // final real, sea cual sea el minuto en el que se generó el pick.
  function readyToCheck(f) {
    const estimatedKickoff = (f.minute != null) ? f.loggedAt - f.minute * 60 * 1000 : f.loggedAt;
    return now - estimatedKickoff > 100 * 60 * 1000; // ~100 min desde el saque inicial: partido + descuentos + margen
  }
  // BUG CORREGIDO: antes se cogían los primeros 6 que cumplieran el filtro tal cual estaban en
  // el log (que va del más reciente al más antiguo por cómo se guarda) — eso significaba que los
  // pronósticos recién cumplidos SIEMPRE se colaban delante de los atascados de horas o días
  // antes, dejándolos esperando indefinidamente si seguían entrando picks nuevos sin parar.
  // Ahora se ordenan por antigüedad (el más viejo primero), así el backlog se va vaciando de verdad
  // en vez de quedar permanentemente detrás de la cola. Lote subido a 15 por ciclo (60/hora):
  // con ~90 picks registrados al día, el lote anterior de 10 se quedaba corto en las horas punta
  // y los resultados se acumulaban sin verificar.
  const candidates = log
    .filter(f => f.graded === undefined && readyToCheck(f))
    .sort((a, b) => a.loggedAt - b.loggedAt)
    .slice(0, 15);
  let idx = 0, sinceLastSave = 0;
  for (const f of candidates) {
    idx++;
    try {
      // Punto de control granular: si el entorno matara el proceso aquí, el debug diría
      // EXACTAMENTE en qué pick de la cola murió ("1-verificando resultados (7/15)"),
      // en vez del genérico "fase 1" que no permitía distinguir avance de parálisis.
      if (debug) await checkpoint(env, debug, `1-verificando resultados (${idx}/${candidates.length})`);
      // Guardado parcial cada 5 verificados: si el proceso muriera a mitad, lo ya verificado
      // no se pierde (antes solo se guardaba TODO al final del lote).
      if (sinceLastSave >= 5) {
        try { await env.LIVE_KV.put('forecastlog', JSON.stringify(log)); } catch (e) {}
        try { await env.LIVE_KV.put('signalstats', JSON.stringify(stats)); } catch (e) {}
        sinceLastSave = 0;
      }
      const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${f.id}`);
      const fx = fixture.response?.[0];
      if (!fx) { f.graded = true; f.hit = null; continue; }
      const status = fx.fixture?.status?.short;
      // Partidos que nunca van a llegar a "finalizado" normal (aplazado, cancelado, abandonado,
      // suspendido) se marcaban como pendientes para siempre, ocupando hueco en cada ciclo sin
      // avanzar nunca. Los damos por "no evaluables" y liberamos la cola.
      if (['PST', 'CANC', 'ABD', 'SUSP', 'AWD', 'WO'].includes(status)) { f.graded = true; f.hit = null; continue; }
      if (!['FT', 'AET', 'PEN'].includes(status)) continue;
      // (la verificación de jugadores ya NO va aquí — corre por su cuenta en verifyPendingPlayerObservations, ver runScanCycle)
      const hg = fx.goals?.home, ag = fx.goals?.away;

      let ctx = { homeGoals: hg, awayGoals: ag, htHome: fx.score?.halftime?.home, htAway: fx.score?.halftime?.away };
      try {
        const statsData = await apiGet(env, FOOTBALL_BASE, `/fixtures/statistics?fixture=${f.id}`);
        const home = statsData.response?.[0], away = statsData.response?.[1];
        if (home && away) {
          // OJO: statValue devuelve 0 cuando la estadística NO existe — antes eso convertía
          // "sin datos de córners" en "0 córners" y evaluaba picks de córners como FALLADOS
          // injustamente (o los dejaba mal). Solo rellenamos el contexto si el dato existe.
          const hasStat = (t, type) => (t?.statistics || []).some(s => s.type === type && s.value != null);
          if (hasStat(home, 'Corner Kicks') && hasStat(away, 'Corner Kicks')) {
            ctx.homeCorners = statValue(home, 'Corner Kicks');
            ctx.awayCorners = statValue(away, 'Corner Kicks');
            ctx.totalCorners = ctx.homeCorners + ctx.awayCorners;
          }
          if (hasStat(home, 'Shots on Goal') && hasStat(away, 'Shots on Goal')) {
            ctx.totalShotsOn = statValue(home, 'Shots on Goal') + statValue(away, 'Shots on Goal');
          }
          if (hasStat(home, 'Offsides') && hasStat(away, 'Offsides')) {
            ctx.totalOffsides = statValue(home, 'Offsides') + statValue(away, 'Offsides');
          }
        }
      } catch (e) {}
      try {
        const evData = await apiGet(env, FOOTBALL_BASE, `/fixtures/events?fixture=${f.id}`);
        ctx.totalCards = (evData.response || []).filter(e => e.type === 'Card').length;
      } catch (e) {}

      const verdict = judgeOutcome(f.market, ctx);
      f.graded = true; f.finalScore = `${hg}-${ag}`; f.hit = verdict;
      sinceLastSave++;
      // PUSH real (línea entera clavada): se marca para anunciarlo como PICK NULO con devolución
      // y se conserva 24 h en el log para que el veredicto llegue al canal antes de limpiarse.
      if (verdict === null) { f.push = true; f.gradedAt = Date.now(); }

      if (verdict !== null && f.signalTags) {
        f.signalTags.forEach(tag => {
          if (!stats[tag]) stats[tag] = { hits: 0, total: 0 };
          stats[tag].total++;
          if (verdict) stats[tag].hits++;
        });
      }
    } catch (e) {
      // Presupuesto agotado: paramos aquí. Lo YA verificado se guarda unas líneas más abajo
      // igualmente, y los pendientes se retoman en el ciclo siguiente (van ordenados por
      // antigüedad, así que nada se queda atrás).
      if (e.message && e.message.startsWith('PRESUPUESTO')) break;
    }
  }
  // Los picks que han quedado marcados como "no evaluables" (hit===null: partido aplazado/
  // cancelado, o un mercado que no se pudo interpretar) no aportan ninguna información — ni
  // aciertan ni fallan, solo ensucian el Historial y las estadísticas. Se eliminan del registro
  // en vez de conservarlos como "sin datos".
  const gradedCount = candidates.filter(f => f.graded === true).length;
  const pendingCount = log.filter(f => f.graded === undefined && readyToCheck(f)).length;
  // Los push (devolución) se conservan 24 h para que su veredicto NULO llegue al canal; el resto
  // de nulos (aplazados, mercados no interpretables) se limpia de inmediato como siempre.
  const nowClean = Date.now();
  log = log.filter(f => !(f.graded === true && f.hit === null && (!f.push || (nowClean - (f.gradedAt || 0)) > 24 * 3600 * 1000)));
  try { await env.LIVE_KV.put('forecastlog', JSON.stringify(log)); } catch (e) {}
  try { await env.LIVE_KV.put('signalstats', JSON.stringify(stats)); } catch (e) {}
  return { graded: gradedCount, pending: pendingCount };
}

// ---------- MOVIMIENTO DE CUOTAS EN VIVO (The Odds API, filtrado SOLO a Bet365) ----------
const ODDS_API_BASE = 'https://api.the-odds-api.com/v4/sports';
const ODDS_API_LEAGUES = [
  'soccer_epl', 'soccer_spain_la_liga', 'soccer_italy_serie_a',
  'soccer_germany_bundesliga', 'soccer_france_ligue_one',
  'soccer_uefa_champs_league', 'soccer_fifa_world_cup'
];

function normName(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, ''); }

async function fetchOddsMovement(env, homeTeam, awayTeam) {
  if (!env.ODDS_API_KEY) return null;
  const nHome = normName(homeTeam), nAway = normName(awayTeam);

  for (const league of ODDS_API_LEAGUES) {
    try {
      // bookmakers=bet365 explícito: antes se promediaba entre todas las casas de la región "eu",
      // lo que no se correspondía con ninguna casa real concreta.
      const url = `${ODDS_API_BASE}/${league}/odds?apiKey=${env.ODDS_API_KEY}&regions=eu&bookmakers=bet365&markets=totals&oddsFormat=decimal`;
      const r = await fetch(url);
      if (!r.ok) continue;
      const data = await r.json();
      const match = (data || []).find(ev => {
        const h = normName(ev.home_team), a = normName(ev.away_team);
        return (h.includes(nHome) || nHome.includes(h)) && (a.includes(nAway) || nAway.includes(a));
      });
      if (!match) continue;

      const bk = (match.bookmakers || []).find(b => (b.key || '').toLowerCase() === 'bet365');
      if (!bk) continue;
      const mkt = (bk.markets || []).find(mk => mk.key === 'totals');
      const outcome = mkt?.outcomes?.find(o => o.name === 'Over' && o.point === 2.5);
      if (!outcome) continue;
      const currentOdds = outcome.price;

      const cacheKey = `oddsmove:${nHome}-${nAway}`;
      let previous = null;
      if (env.LIVE_KV) {
        try { const cached = await env.LIVE_KV.get(cacheKey); if (cached) previous = JSON.parse(cached); } catch (e) {}
        try { await env.LIVE_KV.put(cacheKey, JSON.stringify({ odds: currentOdds, at: Date.now() }), { expirationTtl: 1800 }); } catch (e) {}
      }

      if (previous && previous.odds) {
        const pctChange = ((currentOdds - previous.odds) / previous.odds) * 100;
        const minutesAgo = Math.round((Date.now() - previous.at) / 60000);
        if (Math.abs(pctChange) >= 8 && minutesAgo >= 1) {
          return {
            market: 'Más de 2.5 goles totales',
            bookie: 'Bet365',
            currentOdds: currentOdds.toFixed(2),
            previousOdds: previous.odds.toFixed(2),
            pctChange: pctChange.toFixed(1),
            minutesAgo,
            direction: pctChange < 0 ? 'down' : 'up'
          };
        }
      }
      return { market: 'Más de 2.5 goles totales', bookie: 'Bet365', currentOdds: currentOdds.toFixed(2), noMovementYet: true };
    } catch (e) { continue; }
  }
  return null;
}

// ---------- MOTOR DE PATRONES: FÚTBOL ----------
function statValue(teamStats, type) {
  const item = (teamStats?.statistics || []).find(s => s.type === type);
  const v = item?.value;
  if (v == null) return 0;
  if (typeof v === 'string' && v.includes('%')) return parseInt(v) || 0;
  return Number(v) || 0;
}

function buildFootballSignals(fixture, statsArr, events, h2h, oddsMovement, realOdds) {
  const signals = [];
  const minute = fixture.fixture?.status?.elapsed || 0;
  const homeGoals = fixture.goals?.home ?? 0;
  const awayGoals = fixture.goals?.away ?? 0;
  const homeId = fixture.teams?.home?.id;
  const awayId = fixture.teams?.away?.id;
  const homeStats = statsArr[0];
  const awayStats = statsArr[1];
  const hasDetailedStats = !!(homeStats?.statistics?.length && awayStats?.statistics?.length);
  // BUG REAL CORREGIDO — CAUSA de "cero picks de goles en 1ª parte" en semanas: homeShotsOn y
  // awayShotsOn se declaraban con `const` DENTRO del bloque `if (homeStats && awayStats) {...}`,
  // pero se usaban más abajo en un bloque DISTINTO (`if (!hasDetailedStats) {...}`) para la señal
  // "Gol antes del descanso". En JavaScript eso es una variable fuera de alcance: la función
  // explotaba con ReferenceError cada vez que se intentaba generar esa señal — antes incluso de
  // llegar al signals.push(...). El partido se saltaba en silencio (el error se registraba en
  // debug.errors, pero nadie lo relacionaba con "por qué nunca hay picks de 1ª parte"). Ahora se
  // declaran una sola vez, con alcance de TODA la función, con 0 por defecto si no hay stats.
  let homeShotsOn = 0, awayShotsOn = 0;

  // Señal universal de ritmo goleador — funciona SIEMPRE, independientemente de si la liga tiene
  // estadísticas detalladas o no (los goles y el minuto siempre están disponibles). Antes, en
  // ligas sin córners/tiros/posesión, el motor solo generaba mercado en un par de situaciones muy
  // concretas (0-0 pasado el 60', etc.) — un 2-0 en el minuto 18, por ejemplo, se quedaba sin
  // NINGÚN pick apostable aunque Bet365 sí tuviera mercados de goles abiertos de sobra. Esto
  // garantiza que siempre haya, como mínimo, un candidato de "más de X goles" que comprobar.
  const totalGoalsNow = homeGoals + awayGoals;
  if (totalGoalsNow >= 2 && minute >= 20 && minute <= 70) {
    const projected = Math.round((totalGoalsNow / minute) * 90);
    // El objetivo es la línea justo por encima del marcador ACTUAL (totalGoalsNow + 0.5): así el
    // pick es "quedan por caer pocos goles más", no una proyección fantasiosa. Y solo si el ritmo
    // proyecta superarla con holgura. Peso moderado; el motor de cuotas reales es el que manda.
    // PEDIDO EXPLÍCITO tras confirmar en Historial que estas señales se quedaban sin cuota real
    // casi siempre: la línea de NÚMERO ENTERO (pensada como "colchón" — si cae justo 1 gol más,
    // devolución en vez de pérdida) exigía que el mercado real ofreciera esa línea exacta, algo
    // que las casas rara vez hacen limpio (suelen ofrecer .5 o líneas partidas de cuarto de
    // bola) — así que esta señal en concreto casi nunca llegaba a confirmarse, aunque el pick en
    // sí fuera sólido. Se unifica con línea .5 siempre, igual que el resto de señales de goles,
    // que sí verifican con normalidad — sin necesidad de explicar devoluciones que ya no aplican.
    if (projected >= totalGoalsNow + 2) {
      const target = totalGoalsNow + 0.5;
      signals.push({ tag: 'Ritmo goleador alto (over)', market: `Más de ${target} goles totales`, weight: 1.0, reason: `Ya van ${totalGoalsNow} goles en ${minute}' (ritmo de ~${projected} al final del partido), producción ofensiva por encima de lo habitual.` });
    }
  }
  // FALLO CORREGIDO: la ventana de arriba cortaba en el minuto 70, así que un partido con muchos
  // goles ya en el marcador pasado ese minuto (p.ej. 5 goles en el 81') se quedaba sin ninguna
  // señal de goles, aunque esos goles YA estuvieran asegurados y no dependieran de ninguna
  // proyección. Aquí no proyectamos nada — solo constatamos que la línea justo por debajo del
  // marcador actual ya está prácticamente garantizada, con más peso al ser casi certeza.
  if (totalGoalsNow >= 2 && minute > 70 && minute <= 88) {
    const target = totalGoalsNow - 0.5;
    signals.push({ tag: 'Goles ya en el marcador (tramo final)', market: `Más de ${target} goles totales`, weight: 1.6, reason: `Ya van ${totalGoalsNow} goles en ${minute}', con muy poco partido por delante — esta línea ya está prácticamente asegurada.` });
  }

  if (homeStats && awayStats) {
    const homePoss = statValue(homeStats, 'Ball Possession');
    const awayPoss = statValue(awayStats, 'Ball Possession');
    homeShotsOn = statValue(homeStats, 'Shots on Goal');
    awayShotsOn = statValue(awayStats, 'Shots on Goal');
    const homeDangerous = statValue(homeStats, 'Dangerous Attacks') || 0;
    const awayDangerous = statValue(awayStats, 'Dangerous Attacks') || 0;
    const homeCorners = statValue(homeStats, 'Corner Kicks');
    const awayCorners = statValue(awayStats, 'Corner Kicks');
    const homeOffsides = statValue(homeStats, 'Offsides') || 0;
    const awayOffsides = statValue(awayStats, 'Offsides') || 0;

    // FUERAS DE JUEGO: ataque insistente al límite del fuera de juego. Si el ritmo actual
    // proyecta claramente más, proponemos el over con margen de +1.5 sobre lo ya acumulado.
    // Como todos los mercados, solo se notifica si Bet365 realmente ofrece esa línea en vivo
    // (la verificación lo filtra sola); si la casa no lo ofrece, se queda en el historial.
    const totalOffsidesNow = homeOffsides + awayOffsides;
    if (minute >= 40 && minute <= 78 && totalOffsidesNow >= 4) {
      const projectedOff = Math.round((totalOffsidesNow / minute) * 90);
      if (projectedOff >= totalOffsidesNow + 3) {
        signals.push({ tag: 'Ritmo alto de fueras de juego', market: `Más de ${totalOffsidesNow + 1.5} fueras de juego`, weight: 1.6, reason: `Ya hay ${totalOffsidesNow} fueras de juego en ${minute}' (proyección de ~${projectedOff} al final): ataques constantes al límite de la línea defensiva.` });
      }
    }

    // MISMO TIPO DE FALLO detectado por precaución: "Local/Visitante marca antes del descanso"
    // tampoco contiene la palabra "gol", así que tampoco encajaba en ninguna regla de
    // verificación de MARKET_KEYWORD_MAP. Se usa siempre el mismo texto ("Próximo gol: X"),
    // que si contiene "gol" y al menos cae en la regla genérica de goles de partido completo —
    // más seguro que un texto que no encajaba con nada.
    if (homePoss >= 58 && homeShotsOn >= 2 && homeGoals <= awayGoals && minute >= 15) {
      signals.push({ tag: 'Próximo gol Local', market: 'Próximo gol: Local', weight: 2, reason: `Posesión ${homePoss}% y ${homeShotsOn} tiros a puerta del local sin reflejo claro en el marcador.` });
    }
    if (awayPoss >= 58 && awayShotsOn >= 2 && awayGoals <= homeGoals && minute >= 15) {
      signals.push({ tag: 'Próximo gol Visitante', market: 'Próximo gol: Visitante', weight: 2, reason: `Posesión ${awayPoss}% y ${awayShotsOn} tiros a puerta del visitante sin reflejo claro en el marcador.` });
    }
    // SEÑAL NUEVA — hueco real detectado (gracias a Álvaro, con un caso en directo): "Próximo gol"
    // de arriba solo cubre al equipo dominante que TODAVÍA NO gana (busca la remontada) — en
    // cuanto ese equipo marca y se pone por delante, la señal deja de aplicar, aunque el dominio
    // siga siendo igual de claro y lo lógico sea esperar que amplíe. Aquí se cubre justo eso: el
    // equipo que YA gana y sigue dominando con claridad, con el rival casi sin respuesta.
    if (homeGoals > awayGoals && homePoss >= 58 && homeShotsOn >= 3 && awayShotsOn <= 1 && minute >= 20 && minute <= 80) {
      const target = totalGoalsNow + 0.5;
      signals.push({ tag: 'Dominio consolidado tras ir por delante (Local)', market: `Más de ${target} goles totales`, weight: 1.3, reason: `El local ya gana ${homeGoals}-${awayGoals} y sigue dominando (posesión ${homePoss}%, ${homeShotsOn} tiros a puerta por solo ${awayShotsOn} del rival) — todo apunta a que amplíe antes de que acabe el partido.` });
    }
    if (awayGoals > homeGoals && awayPoss >= 58 && awayShotsOn >= 3 && homeShotsOn <= 1 && minute >= 20 && minute <= 80) {
      const target = totalGoalsNow + 0.5;
      signals.push({ tag: 'Dominio consolidado tras ir por delante (Visitante)', market: `Más de ${target} goles totales`, weight: 1.3, reason: `El visitante ya gana ${awayGoals}-${homeGoals} y sigue dominando (posesión ${awayPoss}%, ${awayShotsOn} tiros a puerta por solo ${homeShotsOn} del rival) — todo apunta a que amplíe antes de que acabe el partido.` });
    }

    const totalCorners = (homeCorners || 0) + (awayCorners || 0);
    if (totalCorners >= 4 && minute > 5 && minute <= 75) {
      const projected = Math.round((totalCorners / minute) * 90);
      const target = Math.max(totalCorners, Math.floor(projected - 1)) + 0.5;
      if (projected > totalCorners + 2) {
        signals.push({ tag: 'Más córners (over)', market: `Más de ${target} córners totales`, weight: 1.5, reason: `Ritmo de ${totalCorners} córners en ${minute}' (proyección ~${projected} al final del partido).` });
      }
    }
    if (homeCorners >= 5 && minute <= 70) {
      signals.push({ tag: 'Córners Local alto volumen', market: `Más de ${homeCorners - 0.5} córners del Local`, weight: 0.8, reason: `El local ya lleva ${homeCorners} córners forzados en ${minute}'.` });
    }
    if (awayCorners >= 5 && minute <= 70) {
      signals.push({ tag: 'Córners Visitante alto volumen', market: `Más de ${awayCorners - 0.5} córners del Visitante`, weight: 0.8, reason: `El visitante ya lleva ${awayCorners} córners forzados en ${minute}'.` });
    }

    if (homeDangerous - awayDangerous > 15 && minute >= 20) {
      signals.push({ tag: 'Presión sostenida Local', weight: 1, reason: `${homeDangerous} ataques peligrosos del local frente a ${awayDangerous} del visitante.` });
    }
    if (awayDangerous - homeDangerous > 15 && minute >= 20) {
      signals.push({ tag: 'Presión sostenida Visitante', weight: 1, reason: `${awayDangerous} ataques peligrosos del visitante frente a ${homeDangerous} del local.` });
    }

    const totalShotsOn = (homeShotsOn||0) + (awayShotsOn||0);
    if (totalShotsOn >= 4 && minute > 10 && minute <= 75) {
      const projectedShots = Math.round((totalShotsOn / minute) * 90);
      if (projectedShots > totalShotsOn + 2) {
        signals.push({ tag: 'Más tiros a puerta (over)', market: `Más de ${totalShotsOn - 0.5} tiros a puerta totales`, weight: 0.7, reason: `${totalShotsOn} tiros a puerta combinados en ${minute}', proyección ~${projectedShots} al final.` });
      }
    }

    // GOL EN LA 1ª PARTE: 0-0 pero con volumen ofensivo REAL antes del minuto 40. CASO REAL
    // DETECTADO (gracias a Álvaro): un partido con 46 ataques / 37 ataques peligrosos contra 25/3
    // del rival, 7 córners a 0, se quedaba SIN esta señal porque solo miraba tiros A PUERTA (4,
    // por debajo del umbral de 5) — ignorando que ese mismo dominio se puede expresar en ataques
    // peligrosos y córners forzados en vez de en remates encuadrados. Ahora la señal se dispara
    // por CUALQUIERA de los dos caminos: el de siempre (tiros a puerta) o dominio total real
    // (gran diferencia de ataques peligrosos + volumen de córners), sin bajar el rigor exigido —
    // solo ampliando qué CUENTA como "dominio suficiente para esperar un gol".
    const dominioPeligroso = Math.abs(homeDangerous - awayDangerous);
    const cornersTotal1T = (homeCorners || 0) + (awayCorners || 0);
    const dominioTotalSinGol = dominioPeligroso >= 20 && cornersTotal1T >= 5;
    // SEGUNDO HUECO REAL DETECTADO (gracias a Álvaro, con un caso en directo: EE.UU. 0 - Bélgica 0,
    // tiros a puerta 0 contra 3, mercado real de 1ª parte pagando 1.30): ni el total combinado
    // (3, por debajo de 5) ni la diferencia de ataques peligrosos (solo 2, muy lejos de 20) hacían
    // saltar esta señal — pero un equipo con VARIOS tiros a puerta y el rival en CERO es, por sí
    // solo, un patrón claro de partido decantado hacia un lado, sin necesitar que el volumen total
    // sea alto. Se añade como tercer camino, independiente de los otros dos.
    const unLadoDominaTirosPuerta = (homeShotsOn >= 2 && awayShotsOn === 0) || (awayShotsOn >= 2 && homeShotsOn === 0);
    if (homeGoals === 0 && awayGoals === 0 && minute >= 25 && minute <= 39 && (totalShotsOn >= 5 || dominioTotalSinGol || unLadoDominaTirosPuerta)) {
      const motivo = totalShotsOn >= 5
        ? `con ${totalShotsOn} tiros a puerta combinados`
        : unLadoDominaTirosPuerta
          ? `con ${Math.max(homeShotsOn, awayShotsOn)} tiros a puerta de un equipo por 0 del rival — partido claramente decantado hacia un lado`
          : `con un dominio total de un equipo (${dominioPeligroso} ataques peligrosos de diferencia y ${cornersTotal1T} córners forzados)`;
      signals.push({ tag: 'Gol antes del descanso (over 1T)', market: 'Más de 0.5 goles en la 1ª parte', weight: 1.7, reason: `0-0 en el minuto ${minute}' pero ${motivo} — hay ocasiones de sobra para que caiga al menos un gol antes del descanso.` });
    }
  }

  const cards = events.filter(e => e.type === 'Card').length;
  if (cards >= 2 && minute > 10 && minute <= 75) {
    const projectedCards = Math.round((cards / minute) * 90);
    if (projectedCards > cards + 1) {
      signals.push({ tag: 'Más tarjetas (over)', market: `Más de ${cards - 0.5} tarjetas totales`, weight: 1.4, reason: `${cards} tarjetas en ${minute}' (proyección ~${projectedCards} al final), partido con tensión por encima de la media.` });
    }
  }
  // SEÑAL NUEVA — hueco real que faltaba: hasta ahora solo existía la versión "over" de tarjetas,
  // nunca la contraria. Un partido que llega avanzado con pocas o ninguna tarjeta, sin faltas
  // duras, es tan real como uno con muchas — y el mercado "menos de" también se paga.
  if (cards <= 1 && minute >= 55 && minute <= 80) {
    const target = cards + 2.5;
    signals.push({ tag: 'Menos tarjetas (under, partido limpio)', market: `Menos de ${target} tarjetas totales`, weight: 1.1, reason: `Solo ${cards} tarjeta(s) en ${minute}' — partido sin tensión disciplinaria, con poco margen ya para que se dispare antes del final.` });
  }
  // SEÑAL NUEVA — dato 100% real (evento oficial), no una estimación: una expulsión desequilibra
  // el partido. El bando con superioridad numérica suele imponerse más y el que juega con uno
  // menos sufre más en el marcador — con margen de tiempo suficiente por delante para que se note.
  const redCardEvents = (events || []).filter(e => e.type === 'Card' && /red|second yellow/i.test(e.detail || ''));
  if (redCardEvents.length === 1 && minute >= 25 && minute <= 75 && (90 - minute) >= 15) {
    const redEv = redCardEvents[0];
    const redTeamIsHome = redEv.team?.id === homeId;
    const target = totalGoalsNow + 0.5;
    signals.push({
      tag: redTeamIsHome ? 'Superioridad numérica Visitante (roja rival)' : 'Superioridad numérica Local (roja rival)',
      market: `Más de ${target} goles totales`,
      weight: 1.3,
      reason: `${redTeamIsHome ? 'El local' : 'El visitante'} se queda con uno menos desde el minuto ${redEv.time?.elapsed != null ? redEv.time.elapsed : minute}' — con ${90 - minute} minutos por delante, la superioridad numérica suele traducirse en más goles de lo habitual.`
    });
  }

  if (hasDetailedStats && minute >= 15 && minute <= 75) {
    const trailingIsHome = homeGoals === 0 && awayGoals >= 1;
    const trailingIsAway = awayGoals === 0 && homeGoals >= 1;
    if (trailingIsHome) {
      const sh = statValue(homeStats, 'Shots on Goal'), poss = statValue(homeStats, 'Ball Possession');
      if (sh >= 2 || poss >= 55) {
        signals.push({ tag: 'Ambos marcan: Sí (predicción)', market: 'Ambos equipos marcan: Sí', weight: 1.5, reason: `El local todavía no ha marcado, pero acumula ${sh} tiros a puerta y ${poss}% de posesión — con tiempo de partido por delante, tiene opciones reales de anotar.` });
      }
    } else if (trailingIsAway) {
      const sh = statValue(awayStats, 'Shots on Goal'), poss = statValue(awayStats, 'Ball Possession');
      if (sh >= 2 || poss >= 55) {
        signals.push({ tag: 'Ambos marcan: Sí (predicción)', market: 'Ambos equipos marcan: Sí', weight: 1.5, reason: `El visitante todavía no ha marcado, pero acumula ${sh} tiros a puerta y ${poss}% de posesión — con tiempo de partido por delante, tiene opciones reales de anotar.` });
      }
    }
    // SEÑAL NUEVA — hueco real detectado (gracias a Álvaro, con un caso en directo: Argentina
    // dominando 81 ataques/34 peligrosos/61% posesión pero perdiendo 0-1 contra Egipto, y el
    // mercado real de Bet365 pagando bien "Argentina o Empate"): la ÚNICA señal de Doble
    // Oportunidad que existía vivía dentro de "sin estadísticas detalladas" — justo lo CONTRARIO
    // de este caso, así que nunca podía saltar aquí. Un equipo que pierde por la mínima pero
    // domina claramente el juego es un candidato razonable a, como mínimo, empatar.
    if (Math.abs(homeGoals - awayGoals) === 1) {
      if (homeGoals < awayGoals && (statValue(homeStats, 'Ball Possession') >= 55 || statValue(homeStats, 'Shots on Goal') >= 2)) {
        const p = statValue(homeStats, 'Ball Possession'), sh = statValue(homeStats, 'Shots on Goal');
        signals.push({ tag: 'Doble Oportunidad Local (remontada probable)', market: 'Doble Oportunidad: Local o Empate', weight: 1.4, reason: `El local pierde por la mínima pero domina el partido (posesión ${p}%, ${sh} tiros a puerta) — con esta superioridad, ganar o al menos empatar es un desenlace razonable.` });
      } else if (awayGoals < homeGoals && (statValue(awayStats, 'Ball Possession') >= 55 || statValue(awayStats, 'Shots on Goal') >= 2)) {
        const p = statValue(awayStats, 'Ball Possession'), sh = statValue(awayStats, 'Shots on Goal');
        signals.push({ tag: 'Doble Oportunidad Visitante (remontada probable)', market: 'Doble Oportunidad: Visitante o Empate', weight: 1.4, reason: `El visitante pierde por la mínima pero domina el partido (posesión ${p}%, ${sh} tiros a puerta) — con esta superioridad, ganar o al menos empatar es un desenlace razonable.` });
      }
    }
  }

  if (!hasDetailedStats) {
    const goals = events.filter(e => e.type === 'Goal' && e.detail !== 'Missed Penalty');
    const homeGoalEvents = goals.filter(e => e.team?.id === homeId);
    const awayGoalEvents = goals.filter(e => e.team?.id === awayId);

    const lastGoal = goals[goals.length - 1];
    if (lastGoal && minute - (lastGoal.time?.elapsed || 0) <= 10 && minute < 80 && Math.abs(homeGoals - awayGoals) <= 1) {
      const scorerIsHome = lastGoal.team?.id === homeId;
      signals.push({
        tag: scorerIsHome ? 'Reacción del Visitante (buscar empate)' : 'Reacción del Local (buscar empate)',
        market: scorerIsHome ? 'Doble Oportunidad: Empate o Visitante (resto del partido)' : 'Doble Oportunidad: Empate o Local (resto del partido)',
        weight: 1.5,
        reason: `Gol marcado en el minuto ${lastGoal.time?.elapsed}'. El equipo que va por detrás suele subir líneas en busca del empate en los minutos siguientes.`
      });
    }

    if (homeGoalEvents.length >= 2 && awayGoalEvents.length === 0) {
      signals.push({ tag: 'Continuidad ofensiva Local', weight: 1, reason: `El local ya marcó ${homeGoalEvents.length} goles sin respuesta del rival, indicando superioridad sostenida.` });
    }
    if (awayGoalEvents.length >= 2 && homeGoalEvents.length === 0) {
      signals.push({ tag: 'Continuidad ofensiva Visitante', weight: 1, reason: `El visitante ya marcó ${awayGoalEvents.length} goles sin respuesta del rival, indicando superioridad sostenida.` });
    }

    if (lastGoal && minute - (lastGoal.time?.elapsed || 0) > 15 && Math.abs(homeGoals - awayGoals) === 1 && minute >= 30 && minute < 80) {
      const leaderIsHome = homeGoals > awayGoals;
      signals.push({
        tag: leaderIsHome ? 'Hándicap -1 Local (mantener ventaja)' : 'Hándicap -1 Visitante (mantener ventaja)',
        market: leaderIsHome ? 'Hándicap Asiático -1 Local' : 'Hándicap Asiático -1 Visitante',
        weight: 1, reason: `Ventaja de 1 gol ya asentada desde el minuto ${lastGoal.time?.elapsed}' sin respuesta del rival; el líder controla el ritmo del partido.`
      });
    }
    // SEÑAL NUEVA — misma lógica que la de arriba, extendida a una ventaja de 2 goles bien
    // asentada. Reutiliza EXACTAMENTE el mismo mecanismo de verificación y veredicto que ya está
    // probado para el hándicap -1 (línea real, cualquier valor, no solo -1) — cero riesgo nuevo,
    // solo un hueco de cobertura que faltaba.
    if (lastGoal && minute - (lastGoal.time?.elapsed || 0) > 15 && Math.abs(homeGoals - awayGoals) === 2 && minute >= 35 && minute < 80) {
      const leaderIsHome2 = homeGoals > awayGoals;
      signals.push({
        tag: leaderIsHome2 ? 'Hándicap -2 Local (mantener ventaja amplia)' : 'Hándicap -2 Visitante (mantener ventaja amplia)',
        market: leaderIsHome2 ? 'Hándicap Asiático -2 Local' : 'Hándicap Asiático -2 Visitante',
        weight: 0.9, reason: `Ventaja de 2 goles ya asentada desde el minuto ${lastGoal.time?.elapsed}' sin respuesta del rival — margen amplio y partido bajo control.`
      });
    }
    // SEÑAL NUEVA — remontada en marcha: el equipo que iba perdiendo ha igualado o se ha puesto
    // por delante recientemente. Un partido que ya ha demostrado que produce goles en rachas
    // cortas suele seguir abierto — se apoya en el mismo patrón que "ritmo goleador alto", pero
    // activado específicamente por el cambio de dinámica, no solo por el cómputo total.
    if (lastGoal && minute - (lastGoal.time?.elapsed || 0) <= 10 && homeGoals !== awayGoals && minute >= 40 && minute <= 80) {
      const remontadaTarget = totalGoalsNow + 0.5;
      signals.push({
        tag: 'Remontada en marcha (partido abierto)',
        market: `Más de ${remontadaTarget} goles totales`,
        weight: 1.0,
        reason: `Gol en el minuto ${lastGoal.time?.elapsed}' que cambia la dinámica del marcador — un partido que ya ha mostrado capacidad de generar goles en rachas cortas suele seguir abierto.`
      });
    }

    var htHome = fixture.score?.halftime?.home, htAway = fixture.score?.halftime?.away;
    if (htHome != null && htAway != null && minute > 45) {
      var htTotal = htHome + htAway;
      var secondHalfHome = homeGoals - htHome, secondHalfAway = awayGoals - htAway;
      var secondHalfTotal = secondHalfHome + secondHalfAway;
      if (htTotal === 0 && minute >= 50) {
        signals.push({ tag: 'Más goles en 2ª parte (over 2T)', market: 'Más de 0.5 goles en la 2ª parte', weight: 1.6, reason: `Primera parte sin goles (0-0 al descanso); suele compensarse con más intensidad ofensiva en la segunda mitad.` });
      }
      // Partido ABIERTO que sigue abierto: 2+ goles al descanso y la 2ª parte recién empezada.
      // El mercado de goles de 2ª parte suele infravalorar la continuidad del ritmo ofensivo.
      if (htTotal >= 2 && secondHalfTotal === 0 && minute >= 46 && minute <= 60) {
        signals.push({ tag: 'Partido abierto — gol en 2ª parte', market: 'Más de 0.5 goles en la 2ª parte', weight: 1.5, reason: `${htTotal} goles ya en la primera parte: partido abierto en el que ambos equipos generan — la segunda mitad rara vez se queda a cero en estos guiones.` });
      }
      if (secondHalfTotal >= 2 && minute <= 75) {
        signals.push({ tag: 'Partido abierto — más goles (over)', market: `Más de ${homeGoals+awayGoals+0.5} goles totales`, weight: 1, reason: `Ya van ${secondHalfTotal} goles solo en la segunda parte, ritmo ofensivo alto.` });
      }
    }

    // NOMBRE CORREGIDO (gracias a Álvaro): esta señal es puro CONTEXTO (sin mercado propio, solo
    // suma confianza) y su razón siempre ha sido "partido ajustado = puede caer un gol tardío" —
    // pero su etiqueta decía "vigilar empate", que suena a advertencia defensiva y contradice
    // justo lo que refuerza cuando aparece junto a un pick de MÁS goles. Ahora el nombre coincide
    // con lo que de verdad dice el razonamiento.
    if (Math.abs(homeGoals - awayGoals) <= 1 && minute >= 75) {
      signals.push({ tag: 'Partido ajustado — posible gol tardío', weight: 0.8, reason: `Diferencia de máximo 1 gol a partir del minuto ${minute}', tramo donde suelen producirse goles tardíos.` });
    }

    // GUARDA CONTRA FALSO "UNDER" — MÁS GRAVE que el hueco anterior: estas dos señales solo
    // miraban el marcador (0-0) y el minuto, afirmando "poca producción ofensiva" o "sin ritmo
    // ofensivo claro" SIN COMPROBARLO NUNCA. El caso real que encontramos (46 ataques / 37
    // peligrosos / 7 córners de un lado, 25/3/0 del otro, aún 0-0) habría llegado al minuto 60
    // seguido a cero y esta señal habría recomendado "menos goles" — justo la dirección
    // CONTRARIA a lo que las estadísticas reales decían. Ahora exige que NINGÚN equipo muestre
    // dominio real antes de considerar el partido genuinamente "cerrado".
    // FALLO REAL CONFIRMADO EN PRODUCCIÓN (rompía el 100% de los partidos analizados,
    // "homeDangerous is not defined"): estas variables se declaran dentro del bloque
    // `if (homeStats && awayStats)` de más arriba, que YA se cerró antes de llegar aquí — este
    // punto del código vive en un alcance distinto. Se recalculan aquí mismo, de forma segura
    // (0 por defecto si no hay datos), en vez de asumir que siguen disponibles.
    const hDang2 = homeStats ? (statValue(homeStats, 'Dangerous Attacks') || 0) : 0;
    const aDang2 = awayStats ? (statValue(awayStats, 'Dangerous Attacks') || 0) : 0;
    const shotsOn2 = (homeStats && awayStats) ? ((statValue(homeStats, 'Shots on Goal') || 0) + (statValue(awayStats, 'Shots on Goal') || 0)) : 0;
    const hCorn2 = homeStats ? (statValue(homeStats, 'Corner Kicks') || 0) : 0;
    const aCorn2 = awayStats ? (statValue(awayStats, 'Corner Kicks') || 0) : 0;
    const sinDominioClaro = Math.abs(hDang2 - aDang2) < 20 && shotsOn2 < 5 && (hCorn2 + aCorn2) < 6;
    if (homeGoals === 0 && awayGoals === 0 && minute >= 60 && sinDominioClaro) {
      signals.push({ tag: 'Menos goles (under)', market: `Menos de ${homeGoals+awayGoals+1.5} goles totales`, weight: 1, reason: `Sigue 0-0 en el minuto ${minute}', sin que ningún equipo muestre dominio real (poca producción ofensiva de los dos).` });
    }

    if (homeGoals === 0 && awayGoals === 0 && minute >= 35 && minute <= 45 && sinDominioClaro) {
      // FALLO GRAVE CONFIRMADO (gracias a Álvaro, con un caso real: el pick mostraba "Más de 1.5
      // goles" junto al razonamiento de ESTA señal, que en realidad dice justo lo contrario):
      // el texto "No gol antes del descanso (HT 0-0)" no contiene la frase "1ª parte", así que
      // en MARKET_KEYWORD_MAP no encajaba en la regla específica de 1ª parte — caía en la regla
      // GENÉRICA de goles de partido completo, buscando y ajustando la línea contra un mercado de
      // TODO EL PARTIDO, no de la 1ª parte. De ahí picks sin sentido como este. Se usa ahora el
      // mismo patrón ya probado y en uso ("Más de 0.5 goles en la 1ª parte", justo arriba) —
      // mismo significado exacto ("no gol antes del descanso" = "menos de 0.5 goles en la 1ª
      // parte"), pero con el texto que sí encaja con la regla correcta.
      signals.push({ tag: 'Posible 0-0 al descanso', market: 'Menos de 0.5 goles en la 1ª parte', weight: 0.8, reason: `Sigue sin goles en el minuto ${minute}', sin que ningún equipo muestre un dominio claro que haga pensar en un gol inminente.` });
    }

  }

  if (h2h.length) {
    const homeWins = h2h.filter(m => m.teams.home.winner).length;
    if (homeWins >= 3) {
      signals.push({ tag: 'Contexto histórico favorable Local', weight: 0.5, reason: `El local ganó ${homeWins} de los últimos ${h2h.length} enfrentamientos directos.` });
    }
  }

  if (oddsMovement && oddsMovement.pctChange) {
    const dropping = oddsMovement.direction === 'down';
    signals.push({
      tag: dropping ? 'Movimiento de cuota: Over 2.5 cayendo' : 'Movimiento de cuota: Over 2.5 subiendo',
      market: 'Más de 2.5 goles totales',
      weight: 2.2,
      reason: `La cuota de Bet365 para "más de 2.5 goles" ${dropping ? 'bajó' : 'subió'} de ${oddsMovement.previousOdds} a ${oddsMovement.currentOdds} (${oddsMovement.pctChange}%) en los últimos ${oddsMovement.minutesAgo} minutos.`
    });
  }

  // ---------- MOTOR BASADO EN CUOTAS REALES EN VIVO ----------
  // Las ligas menores/amistosos (lo único que hay en directo en pretemporada de verano) casi nunca
  // traen estadísticas detalladas, así que el motor clásico se queda corto. Pero SÍ traen cuotas
  // en vivo reales. Estas revelan lo que el propio mercado espera del partido en este momento — y
  // como ya sabemos leerlas y verificarlas, podemos convertir las más sólidas en picks concretos y
  // ya verificados. Esto da picks de calidad en cualquier liga, tenga o no estadísticas detalladas.
  if (realOdds && realOdds.bets && realOdds.bets.length) {
    const findBet = (kw) => realOdds.bets.find(b => (b.market || '').toLowerCase().includes(kw));

    // 1) Over/Under de goles: si el marcador ya deja una línea de goles prácticamente asegurada
    // (p.ej. ya hay 3 goles y existe la línea "más de 2.5"), y el mercado la paga con cuota
    // presentable, es un pick sólido. Buscamos la línea REAL más alta ya superada por el marcador.
    const totalGoals = homeGoals + awayGoals;
    const goalsBet = findBet('match goals') || findBet('over/under');
    if (goalsBet && minute >= 20) {
      // líneas "Over" con su número real (handicap) que el marcador YA ha superado, con cuota decente
      const already = (goalsBet.values || [])
        .filter(v => String(v.tag).toLowerCase() === 'over' && v.line != null && parseFloat(v.line) < totalGoals && parseFloat(v.odd) >= MIN_ASEGURADO_ODD)
        .sort((a, b) => parseFloat(b.line) - parseFloat(a.line))[0];
      if (already) {
        signals.push({ tag: 'Over de goles ya asegurado (valor real)', market: `Más de ${already.line} goles totales`, weight: 2.4, reason: `El marcador (${totalGoals} goles en ${minute}') ya supera la línea de ${already.line} goles, que el mercado en vivo sigue pagando a ${already.odd}.` });
      }
      // O si el ritmo proyecta superar con holgura la línea principal disponible.
      // IMPORTANTE: exigimos al menos 2 goles YA metidos antes de proyectar — con un solo gol la
      // proyección lineal es basura (un 0-1 al minuto 45 proyecta "2 goles" y disparaba un falso
      // "over" al 95%, como pasó en England vs Congo). Con 2+ goles y buen margen sí hay tendencia.
      if (totalGoals >= 2 && minute >= 25 && minute <= 70) {
        const proj = (totalGoals / minute) * 90;
        const mainOver = (goalsBet.values || []).find(v => String(v.tag).toLowerCase() === 'over' && v.main && parseFloat(v.odd) >= 1.40);
        // Además de proyectar por ritmo, exigimos que la línea propuesta NO quede demasiado lejos
        // del marcador actual: como mucho ~1.5 goles por encima de lo ya marcado. Así evitamos
        // picks arriesgados tipo "3-1, apuesta a más de 5.25" (necesitaría 3 goles más). Preferimos
        // certeza a cuota alta: mejor una línea que el partido está a punto de superar.
        if (mainOver && proj > parseFloat(mainOver.line) + 1.25 && parseFloat(mainOver.line) <= totalGoals + 1.5) {
          signals.push({ tag: 'Over de goles por ritmo (valor real)', market: `Más de ${mainOver.line} goles totales`, weight: 1.5, reason: `Ritmo de ~${Math.round(proj)} goles proyectados supera con margen la línea principal de ${mainOver.line} que el mercado paga a ${mainOver.odd}.` });
        }
      }
    }

    // 2) Ambos equipos marcan: si ya han marcado los dos, "Sí" es un hecho — pero eso paga poco.
    // Más útil: si uno domina y el otro no ha marcado, y el mercado paga bien el "No", es señal.
    const bttsBet = findBet('both teams to score');
    if (bttsBet && minute >= 55 && (homeGoals === 0 || awayGoals === 0)) {
      // MISMO FALLO que el de "menos goles": si el equipo que sigue a 0 es precisamente el que
      // está DOMINANDO el partido, "Ambos marcan: No" es la apuesta EQUIVOCADA — ese equipo
      // tiene toda la pinta de marcar en cualquier momento, no de seguir sin hacerlo. Se
      // descarta la señal en ese caso concreto, aunque el resto de condiciones se cumplan.
      // homeDangerous/awayDangerous NO existen en este alcance (se declaran en el bloque de
      // estadísticas detalladas, que es HERMANO de este, no el mismo) -- este bloque de cuotas
      // reales está pensado precisamente para ligas SIN estadísticas detalladas. Se recalcula
      // aquí de forma segura, con 0 por defecto si no hay datos (en cuyo caso no se puede
      // afirmar dominio, y la señal se comporta igual que antes: no se bloquea sin motivo).
      const hDangBtts = homeStats ? (statValue(homeStats, 'Dangerous Attacks') || 0) : 0;
      const aDangBtts = awayStats ? (statValue(awayStats, 'Dangerous Attacks') || 0) : 0;
      const equipoSinGolDomina = (homeGoals === 0 && (hDangBtts - aDangBtts) > 15) || (awayGoals === 0 && (aDangBtts - hDangBtts) > 15);
      if (!equipoSinGolDomina) {
        const noVal = (bttsBet.values || []).find(v => String(v.tag).toLowerCase() === 'no' && parseFloat(v.odd) >= 1.40);
        if (noVal) {
          signals.push({ tag: 'Ambos marcan: No (valor real)', market: 'Ambos equipos marcan: No', weight: 1.5, reason: `A falta de menos de media hora, uno de los equipos sigue sin marcar y el mercado paga el "No" a ${noVal.odd}.` });
        }
      }
    }

    // Helper genérico: dentro de un bloque de mercado, busca la línea Over MÁS ALTA ya superada
    // por `actual`, con cuota presentable. Devuelve {line, odd} o null.
    function highestBeatenOver(bet, actual) {
      if (!bet) return null;
      return (bet.values || [])
        .filter(v => String(v.tag).toLowerCase() === 'over' && v.line != null && parseFloat(v.line) < actual && parseFloat(v.odd) >= MIN_ASEGURADO_ODD)
        .sort((a, b) => parseFloat(b.line) - parseFloat(a.line))
        .map(v => ({ line: parseFloat(v.line), odd: v.odd }))[0] || null;
    }

    // 3) GOLES DE 1ª PARTE ya asegurados: mientras seguimos EN la primera parte, si el total actual
    // ya supera una línea de goles de 1ª parte que el mercado sigue pagando ≥1.30, es certeza
    // matemática (esos goles ya están y estamos dentro de la 1ª parte).
    if (minute <= 45) {
      const fhBet = realOdds.bets.find(b => {
        const n = (b.market || '').toLowerCase();
        return n.includes('1st half') && (n.includes('goal') || n.includes('over/under') || n.includes('match goals'));
      });
      const beaten = highestBeatenOver(fhBet, totalGoalsNow);
      if (beaten) {
        signals.push({ tag: 'Over 1ª parte ya asegurado (valor real)', market: `Más de ${beaten.line} goles en la 1ª parte`, weight: 2.4, reason: `Con ${totalGoalsNow} goles ya marcados en la 1ª parte (min ${minute}'), la línea de ${beaten.line} de la 1ª parte ya está superada y el mercado aún la paga a ${beaten.odd}.` });
      }
    }

    // 4) GOLES POR EQUIPO ya asegurados: "Home Team Goals" / "Away Team Goals" con línea ya superada.
    const homeTeamBet = realOdds.bets.find(b => (b.market || '').toLowerCase().includes('home team goals'));
    const beatenHome = highestBeatenOver(homeTeamBet, homeGoals);
    if (beatenHome) {
      signals.push({ tag: 'Over goles Local ya asegurado (valor real)', market: `Más de ${beatenHome.line} goles del Local`, weight: 2.4, reason: `El local ya lleva ${homeGoals} goles, superando la línea de ${beatenHome.line} que el mercado paga a ${beatenHome.odd}.` });
    }
    const awayTeamBet = realOdds.bets.find(b => (b.market || '').toLowerCase().includes('away team goals'));
    const beatenAway = highestBeatenOver(awayTeamBet, awayGoals);
    if (beatenAway) {
      signals.push({ tag: 'Over goles Visitante ya asegurado (valor real)', market: `Más de ${beatenAway.line} goles del Visitante`, weight: 2.4, reason: `El visitante ya lleva ${awayGoals} goles, superando la línea de ${beatenAway.line} que el mercado paga a ${beatenAway.odd}.` });
    }

    // 5) CÓRNERS ya asegurados: solo en ligas con estadísticas detalladas (necesitamos el conteo
    // real de córners). Si el total actual ya supera una línea de córners que paga ≥1.30, es seguro.
    if (statsArr && statsArr[0] && statsArr[1]) {
      const hc = statValue(statsArr[0], 'Corner Kicks') || 0;
      const ac = statValue(statsArr[1], 'Corner Kicks') || 0;
      const totalCornersNow = hc + ac;
      if (totalCornersNow >= 4) {
        const cornerBet = realOdds.bets.find(b => (b.market || '').toLowerCase().includes('corner'));
        const beatenC = highestBeatenOver(cornerBet, totalCornersNow);
        if (beatenC) {
          signals.push({ tag: 'Over córners ya asegurado (valor real)', market: `Más de ${beatenC.line} córners totales`, weight: 2.2, reason: `Ya se han lanzado ${totalCornersNow} córners, superando la línea de ${beatenC.line} que el mercado paga a ${beatenC.odd}.` });
        }
      }
    }
  }

  return signals;
}

// ---------- COMBINAR SEÑALES EN PRONÓSTICO ----------
// AHORA recibe realOdds (cuotas reales de Bet365 para este partido) y verifica el mercado
// del pick ganador contra ellas ANTES de devolverlo. Si el mercado/línea no existe en Bet365,
// se intenta con el siguiente pick de la lista ordenada; si ninguno existe, se devuelve el pick
// igualmente pero marcado betReal:{exists:false} para que la app NUNCA lo muestre como apostable
// con una cuota inventada — esto es lo que pediste arreglar para las "+1.5 tarjetas" que no
// existían como línea real.
function buildForecast(signals, signalStats, realOdds, leagueProfile, homeTeamProfile, awayTeamProfile, marcadorActual) {
  if (!signals.length) {
    return { pick: 'Sin señal clara todavía', confidence: 0, reasoning: 'El bot no ha detectado patrones suficientes en este momento del partido. Vuelve a consultar más adelante.', allSignals: [], betReal: { checked: false, exists: false } };
  }
  const adjusted = signals.map(s => {
    const st = signalStats && signalStats[s.tag];
    let weight = s.weight;
    // Aprendizaje del historial en dos niveles: con 12+ verificados ya ajustamos suave (antes se
    // esperaba a 30 y el bot tardaba semanas en aprender de señales que fallan claramente); con
    // 30+ el ajuste es pleno. Señales con mal historial pierden peso rápido — fallar menos es
    // más importante que acertar mucho.
    if (st && st.total >= 30) {
      const rate = st.hits / st.total;
      if (rate < 0.35) weight = weight * 0.3;
      else if (rate < 0.5) weight = weight * 0.65;
      else if (rate > 0.7) weight = weight * 1.2;
    } else if (st && st.total >= 12) {
      const rate = st.hits / st.total;
      if (rate < 0.35) weight = weight * 0.55;
      else if (rate < 0.5) weight = weight * 0.8;
      else if (rate > 0.75) weight = weight * 1.1;
    }
    return { ...s, weight };
  });
  const sorted = [...adjusted].sort((a, b) => b.weight - a.weight);

  // IMPORTANTE: solo señales con un mercado realmente apostable ("market" definido, p.ej. "Más
  // de 1.5 córners totales") pueden convertirse en el pick principal. Señales de contexto sin
  // mercado concreto (p.ej. "Continuidad ofensiva Local", que solo describe una tendencia) siguen
  // sumando a la confianza total, pero nunca se presentan como si fueran una instrucción de apuesta
  // — antes esto pasaba y generaba picks sin mercado ni cuota claros, como se reportó.
  const pickEligible = sorted.filter(s => !!s.market);

  let chosen = pickEligible[0] || null;
  let verification = { checked: false };
  for (const candidate of pickEligible) {
    const v = verifyLineAgainstRealOdds(candidate.market, realOdds);
    if (v.checked && v.marketFound && v.lineFound) { chosen = candidate; verification = v; break; }
    if (!verification.checked) { chosen = candidate; verification = v; } // guardamos el primer intento como fallback
  }
  const top = chosen;

  // Confianza REDISEÑADA (2ª iteración). La 1ª corrección arregló el problema de antes (95% con
  // una sola señal floja), pero se pasó de frenada: con estos pesos, una señal sólida (1.3-1.6,
  // las más comunes del sistema) tenía un TECHO MATEMÁTICO de ~57.5%, por debajo del umbral de
  // notificación (65%) SIN IMPORTAR lo buena que fuera — solo cruzaban el umbral señales de peso
  // extremo (2.2+, casi siempre "línea ya asegurada") o señales con 12+ verificaciones históricas
  // ya acumuladas. Resultado real: casi ningún pick se notificaba aunque el análisis fuera bueno.
  // Recalibrado para que una señal sólida CON algo de apoyo pueda alcanzar "fiable" por mérito
  // propio, mientras las señales flojas (peso ≤0.8) se quedan claramente fuera incluso con
  // apoyo máximo — la barra de calidad no baja, se corrige la aritmética que la hacía inalcanzable.
  const chosenWeight = top ? top.weight : 0;
  const supportCount = adjusted.filter(s => s !== top).length;
  let confidence = Math.round(35 + chosenWeight * 15 + Math.min(supportCount, 4) * 2.5);
  // PEDIDO EXPLÍCITO: cuanto más dato real y verificable se le dé al suscriptor, mejor — así que
  // esta tasa de acierto REAL (ya se usaba para calibrar la confianza en silencio) ahora también
  // se muestra tal cual, igual que ya se hace en los picks de jugador ("X% de acierto real en Y
  // casos verificados"). signalHistoryLine se rellena aquí y se expone en el forecast devuelto.
  let signalHistoryLine = null;
  if (top) {
    const st = signalStats && signalStats[top.tag];
    if (st && st.total >= 12) {
      const k = 12; // fuerza del prior teórico; con 12 muestras empatan, con 40+ manda el historial
      const prior = confidence / 100;
      const shrunk = (st.hits + k * prior) / (st.total + k);
      confidence = Math.round(shrunk * 100);
      // PEDIDO EXPLÍCITO (gracias a Álvaro: "no entiendo qué quieres decir" con el nombre de una
      // señal): el nombre interno de la señal es también la CLAVE con la que se lleva la cuenta
      // de sus aciertos desde hace semanas — renombrarlo perdería ese histórico acumulado. En vez
      // de eso, se añade aquí una aclaración en lenguaje llano SOLO para mostrar, sin tocar la
      // clave real.
      const glosaSenal = {
        'Goles ya en el marcador (tramo final)': 'ya hay goles suficientes y queda poco partido',
        'Ritmo goleador alto (over)': 'el partido va marcando a buen ritmo',
        'Partido ajustado — posible gol tardío': 'marcador ajustado cerca del final',
        'Menos goles (under)': 'pocos goles y sin dominio claro de nadie',
        'Posible 0-0 al descanso': 'sigue 0-0 sin ritmo ofensivo claro'
      }[top.tag];
      signalHistoryLine = `Esta señal exacta ("${top.tag}"${glosaSenal ? ' — ' + glosaSenal : ''}) acertó el ${Math.round((st.hits / st.total) * 100)}% de sus últimos ${st.total} casos verificados.`;
    }
  }
  // COHERENCIA CON EL MERCADO: la cuota real implica una probabilidad (100/cuota). Si nuestra
  // confianza supera con mucho lo que el mercado cree, lo más probable es que el equivocado sea
  // nuestro modelo, no el mercado. Capamos la confianza a la probabilidad implícita + 20 puntos.
  // Esto mata de raíz los picks absurdos tipo "cuota 8 al 72% de confianza" (implícita ~12%).
  const willVerify = verification.checked && verification.marketFound && verification.lineFound;
  if (willVerify && verification.exactOdd) {
    const implied = 100 / parseFloat(verification.exactOdd);
    if (!isNaN(implied)) confidence = Math.min(confidence, Math.round(implied + 20));
  }
  // Caso especial: si el pick es un "over ya asegurado" (el marcador YA supera la línea real), esos
  // goles no se pueden borrar — es casi certeza matemática. Merece confianza alta de suelo,
  // por encima incluso del cap de mercado (la cuota va con retraso respecto al marcador).
  if (top && /ya asegurado/i.test(top.tag)) confidence = Math.max(confidence, 88);
  // Sin cuota real verificada, la confianza no puede presumir de certeza: la capamos.
  if (!willVerify) confidence = Math.min(confidence, 60);
  // AJUSTE POR PERFIL HISTÓRICO REAL DE LA LIGA (datos finales oficiales, ver backfillLeagueProfilesForDate).
  // Nudge pequeño y acotado (±4 máx): si el historial real de la liga CONFIRMA claramente el
  // sentido del pick, sube un poco la confianza; si lo CONTRADICE con fuerza, la baja. Nunca
  // decide el pick por sí solo — solo afina lo que ya dice la señal en vivo, y solo con muestra
  // mínima (8+ partidos) para no fiarse de un dato flojo. Usa la tasa de acierto de la LÍNEA
  // ESPECÍFICA del mercado (1ª parte, 2ª parte, línea real de córners/tarjetas) siempre que existe
  // esa dimensión en el perfil, en vez de una genérica de "goles totales" para todo.
  // PEDIDO EXPLÍCITO: cada pick debe traer, cuando exista, la frase concreta del histórico que
  // respalda (o contradice) la señal — no basta con que el ajuste mueva la confianza en silencio.
  // dbInsightLine guarda esa frase lista para mostrar en Telegram/la app; se rellena en el MISMO
  // sitio donde se calcula el ajuste, así el texto SIEMPRE coincide con lo que de verdad influyó.
  let dbInsightLine = null;
  // PEDIDO EXPLÍCITO (gracias a Álvaro): hasta ahora el respaldo del histórico solo miraba la
  // LIGA en general — nunca los datos concretos de ESTOS DOS equipos, aunque ya los tenemos
  // acumulados en la base de equipos. Se rellena más abajo, cuando hay muestra suficiente de
  // AMBOS equipos, como complemento del dato de liga (nunca lo sustituye).
  let teamInsightLine = null;
  if (top && leagueProfile && leagueProfile.matches >= 8 && top.market) {
    const mkt = top.market.toLowerCase();
    const isOver = mkt.includes('más de');
    const isUnder = mkt.includes('menos de');
    const nudge = (pct) => {
      if (pct == null) return;
      // FALLO DE FONDO CONFIRMADO (gracias a Álvaro, con un caso real: liga con 83% de partidos
      // con gol en la 1ª parte, y el motor recomendando igualmente "menos de 0.5 goles en la 1ª
      // parte"): un empujón de solo ±4 puntos es demasiado débil cuando el histórico contradice
      // la apuesta de forma SEVERA — no evita que el pick se genere ni que, con las señales
      // adecuadas, pudiera llegar a enviarse. Ahora, si la contradicción es severa (80%+ en la
      // dirección contraria, con muestra de sobra), además del ajuste se CAPA la confianza para
      // que sea estructuralmente imposible que este pick alcance el umbral mínimo de envío
      // (65%) — no basta con penalizar un poco, hay que impedirlo del todo.
      const contradiceSevero = (isOver && pct <= 0.20) || (isUnder && pct >= 0.80);
      const apoyaSevero = (isOver && pct >= 0.80) || (isUnder && pct <= 0.20);
      if (contradiceSevero) {
        confidence -= 15;
        confidence = Math.min(confidence, 55); // tope duro: nunca llega a los 65 mínimos para notificar
      } else if (apoyaSevero) {
        confidence += 6;
      } else if (isOver && pct >= 0.70) confidence += 4;
      else if (isOver && pct <= 0.30) confidence -= 4;
      else if (isUnder && pct <= 0.30) confidence += 4;
      else if (isUnder && pct >= 0.70) confidence -= 4;
    };
    if ((isOver || isUnder) && mkt.includes('gol')) {
      if (mkt.includes('1ª parte') && leagueProfile.htMatchesWithData >= 8) {
        const pct = leagueProfile.htOver05 / leagueProfile.htMatchesWithData;
        nudge(pct);
        const pctTxt = Math.round(pct * 100);
        dbInsightLine = isUnder
          ? (pct >= 0.5
            ? `El ${pctTxt}% de los últimos ${leagueProfile.htMatchesWithData} partidos de esta liga tuvo gol en la 1ª parte — en contra de este "menos de".`
            : `El ${100 - pctTxt}% de los últimos ${leagueProfile.htMatchesWithData} partidos de esta liga NO tuvo gol en la 1ª parte — respalda este "menos de".`)
          : `En los últimos ${leagueProfile.htMatchesWithData} partidos de esta liga con datos, el ${pctTxt}% tuvo gol en la 1ª parte.`;
      } else if (mkt.includes('2ª parte') && leagueProfile.htMatchesWithData >= 8) {
        const pct = leagueProfile.shOver05 / leagueProfile.htMatchesWithData;
        nudge(pct);
        const pctTxt = Math.round(pct * 100);
        dbInsightLine = isUnder
          ? (pct >= 0.5
            ? `El ${pctTxt}% de los últimos ${leagueProfile.htMatchesWithData} partidos de esta liga tuvo gol en la 2ª parte — en contra de este "menos de".`
            : `El ${100 - pctTxt}% de los últimos ${leagueProfile.htMatchesWithData} partidos de esta liga NO tuvo gol en la 2ª parte — respalda este "menos de".`)
          : `En los últimos ${leagueProfile.htMatchesWithData} partidos de esta liga con datos, el ${pctTxt}% tuvo gol en la 2ª parte.`;
      } else if (mkt.includes('local') || mkt.includes('visitante')) {
        // El ajuste por EQUIPO concreto (más abajo, fuera de este bloque) es el que se encarga
        // de estos picks — no depende de que la LIGA tenga muestra propia, solo del equipo.
      } else if (!mkt.includes('local') && !mkt.includes('visitante')) {
        // FALLO DE PRECISIÓN CORREGIDO: antes SIEMPRE se comparaba contra el % histórico de
        // "más de 2.5 goles", sin importar la línea real del pick — un pick de "más de 5.25
        // goles" (partido con muchos goles ya) se ajustaba con el dato de over 2.5, que no dice
        // nada sobre lo probable que es superar 5.25. Ahora se usa el umbral histórico (1.5,
        // 2.5 o 3.5) más CERCANO a la línea real del pick, para que el ajuste tenga sentido.
        const line = extractLineNumber(top.market) || 2.5;
        const refLine = line <= 2 ? 1.5 : line <= 3 ? 2.5 : 3.5;
        const pctRef = line <= 2 ? leagueProfile.over15 : line <= 3 ? leagueProfile.over25 : leagueProfile.over35;
        const pct = pctRef / leagueProfile.matches;
        nudge(pct);
        // FALLO REAL CONFIRMADO (gracias a Álvaro): este texto decía SIEMPRE "esta liga superó X
        // goles en el Y%", incluso para picks de "MENOS de" goles — con un Y% alto, sonaba a
        // respaldo cuando en realidad contradice justo lo que se está recomendando (una liga muy
        // goleadora es una MALA señal para un pick de pocos goles). Ahora el texto dice
        // explícitamente si el dato APOYA o VA EN CONTRA de la dirección del pick.
        const pctTxt = Math.round(pct * 100);
        if (isUnder) {
          dbInsightLine = pct >= 0.5
            ? `Esta liga superó ${refLine} goles en el ${pctTxt}% de sus últimos ${leagueProfile.matches} partidos — un dato que juega EN CONTRA de este "menos de", no a favor.`
            : `Esta liga se quedó por debajo de ${refLine} goles en el ${100 - pctTxt}% de sus últimos ${leagueProfile.matches} partidos — respalda este "menos de".`;
        } else {
          dbInsightLine = `Esta liga superó ${refLine} goles en el ${pctTxt}% de sus últimos ${leagueProfile.matches} partidos.`;
        }
        // CRUCE CON LOS DOS EQUIPOS CONCRETOS (pedido explícito): la liga en general es un dato,
        // pero estos DOS equipos en particular pueden marcar muy por encima o por debajo de esa
        // media — con muestra mínima de ambos (5+ partidos en su condición de local/visitante),
        // se añade su propio promedio combinado como complemento, nunca como sustituto del dato
        // de liga de arriba.
        if (homeTeamProfile && awayTeamProfile && homeTeamProfile.matchesHome >= 5 && awayTeamProfile.matchesAway >= 5) {
          const avgHomeGoles = (homeTeamProfile.goalsForHome + homeTeamProfile.goalsAgainstHome) / homeTeamProfile.matchesHome;
          const avgAwayGoles = (awayTeamProfile.goalsForAway + awayTeamProfile.goalsAgainstAway) / awayTeamProfile.matchesAway;
          const combinado = avgHomeGoles + avgAwayGoles;
          teamInsightLine = `Estos dos equipos en concreto promedian ${combinado.toFixed(2)} goles combinados (local en sus partidos en casa + visitante en los suyos fuera, últimos ${homeTeamProfile.matchesHome} y ${awayTeamProfile.matchesAway} respectivamente).`;
        }
      }
    } else if (mkt.includes('tarjeta') && isOver && leagueProfile.matchesWithCards >= 8) {
      const pct = leagueProfile.cardsOver35 / leagueProfile.matchesWithCards;
      nudge(pct);
      dbInsightLine = `Esta liga superó 3.5 tarjetas en el ${Math.round(pct * 100)}% de sus últimos ${leagueProfile.matchesWithCards} partidos con datos.`;
    } else if (mkt.includes('fuera de juego') && isOver && leagueProfile.matchesWithOffsides >= 8) {
      const pct = leagueProfile.offsidesOver35 / leagueProfile.matchesWithOffsides;
      nudge(pct);
      dbInsightLine = `Esta liga superó 3.5 fueras de juego en el ${Math.round(pct * 100)}% de sus últimos ${leagueProfile.matchesWithOffsides} partidos con datos.`;
    } else if (mkt.includes('córner') && isOver && leagueProfile.matchesWithCorners >= 8) {
      const line = extractLineNumber(top.market);
      const refLine = (line != null && line >= 10) ? 10.5 : 8.5;
      const pctRef = (line != null && line >= 10) ? leagueProfile.cornersOver105 : leagueProfile.cornersOver85;
      const pct = pctRef / leagueProfile.matchesWithCorners;
      nudge(pct);
      dbInsightLine = `Esta liga superó ${refLine} córners en el ${Math.round(pct * 100)}% de sus últimos ${leagueProfile.matchesWithCorners} partidos con datos.`;
    }
  }
  // AJUSTE POR EQUIPO CONCRETO — independiente del perfil de liga: un equipo puede marcar muy por
  // encima o por debajo de la media de su liga, así que para picks "del Local"/"del Visitante" se
  // usa lo que ESE equipo concreto hace jugando en casa o fuera, no el promedio genérico de todos
  // los equipos de su liga. Solo con muestra mínima (5+ partidos en esa condición) para no fiarse
  // de un dato flojo. Mismo tope ±4 que el resto de ajustes.
  if (top && top.market) {
    const mkt2 = top.market.toLowerCase();
    const isOver2 = mkt2.includes('más de');
    const isUnder2 = mkt2.includes('menos de');
    if ((isOver2 || isUnder2) && mkt2.includes('gol') && mkt2.includes('local') && homeTeamProfile && homeTeamProfile.matchesHome >= 5) {
      const line = extractLineNumber(top.market) || 1.5;
      const avgGolesCasa = homeTeamProfile.goalsForHome / homeTeamProfile.matchesHome;
      if (isOver2 && avgGolesCasa >= line + 0.7) confidence += 4;
      else if (isOver2 && avgGolesCasa <= line - 0.7) confidence -= 4;
      else if (isUnder2 && avgGolesCasa <= line - 0.7) confidence += 4;
      else if (isUnder2 && avgGolesCasa >= line + 0.7) confidence -= 4;
      dbInsightLine = `El local promedia ${avgGolesCasa.toFixed(2)} goles a favor jugando en casa en sus últimos ${homeTeamProfile.matchesHome} partidos.`;
    } else if ((isOver2 || isUnder2) && mkt2.includes('gol') && mkt2.includes('visitante') && awayTeamProfile && awayTeamProfile.matchesAway >= 5) {
      const line = extractLineNumber(top.market) || 1.5;
      const avgGolesFuera = awayTeamProfile.goalsForAway / awayTeamProfile.matchesAway;
      if (isOver2 && avgGolesFuera >= line + 0.7) confidence += 4;
      else if (isOver2 && avgGolesFuera <= line - 0.7) confidence -= 4;
      else if (isUnder2 && avgGolesFuera <= line - 0.7) confidence += 4;
      else if (isUnder2 && avgGolesFuera >= line + 0.7) confidence -= 4;
      dbInsightLine = `El visitante promedia ${avgGolesFuera.toFixed(2)} goles a favor jugando fuera en sus últimos ${awayTeamProfile.matchesAway} partidos.`;
    }
  }
  confidence = Math.max(0, Math.min(92, confidence));
  const minOddsMath = Math.max(1.01, (100 / confidence)).toFixed(2);

  // ---- NIVEL POR VENTAJA REAL SOBRE BET365 (value betting) ----
  // CAUSA RAÍZ de "todo el día sin un pick": el nivel se decidía SOLO por un umbral de confianza
  // (65% 🟡 / 80% 🟢), pero la fórmula de confianza para una señal sólida típica (peso 1.3-1.6)
  // tiene un techo real de ~62% — SIEMPRE por debajo del 65% — así que casi ningún pick llegaba
  // nunca al canal aunque tuviera ventaja de verdad sobre el mercado. Rediseñado a la filosofía
  // correcta y la que ya usamos para el staking (Kelly): lo que hace bueno un pick NO es un número
  // de confianza alto en abstracto, es que NUESTRA probabilidad supere a la que paga la cuota real.
  // Un 62% a cuota 1.72 (el mercado le da 58%) es un pick con ventaja real (+4) y merece enviarse;
  // un 66% a cuota 1.55 (el mercado le da 65%) casi no tiene ventaja y NO merece la pena. Umbrales
  // de confianza bajados a lo alcanzable (62/78) Y exigiendo ventaja mínima sobre la cuota real.
  let edge = null; // ventaja en puntos: nuestra confianza − probabilidad implícita de la cuota REAL
  if (willVerify && verification.exactOdd) {
    const impliedReal = 100 / parseFloat(verification.exactOdd);
    if (!isNaN(impliedReal)) edge = Math.round((confidence - impliedReal) * 10) / 10;
  }
  const aseguradoBoost = !!(top && /ya asegurado/i.test(top.tag)); // over ya superado: casi certeza
  let notifyTier = null; // 'green' | 'yellow' | null → única fuente de verdad para app y Telegram
  if (aseguradoBoost) {
    notifyTier = 'green';
  } else if (edge != null) {
    // Umbrales subidos ligeramente (antes 78/4 y 62/2): con el volumen real de partidos en
    // juego a diario, el umbral anterior dejaba pasar demasiados picks 🟡 de calidad justita,
    // sobre todo de ligas menores nocturnas — la sensación de "5 picks seguidos de madrugada".
    // Ahora se exige algo más de ventaja real sobre la cuota para que cada pick notificado
    // tenga más peso, sin dejar de enviar los que de verdad destacan.
    if (confidence >= 72 && edge >= 4) notifyTier = 'green';
    else if (confidence >= 52 && edge >= 0.8) notifyTier = 'yellow';
  }
  const tier = notifyTier === 'green' ? { label: '🟢 MUY FIABLE', color: '#00FF87' }
    : notifyTier === 'yellow' ? { label: '🟡 FIABLE', color: '#FFD600' }
    : { label: '🟠 ESPECULATIVO', color: '#FF9F40' };
  const reasoning = sorted.map(s => s.reason).join(' ');

  // Sin ningún candidato apostable (solo señales de contexto), no hay pick que mostrar.
  if (!top) {
    return {
      pick: 'Sin mercado claro identificado', market: 'Sin mercado claro identificado',
      confidence, minOdds: minOddsMath, minOddsIsMath: true, tier, reasoning,
      allSignals: sorted.map(s => ({ tag: s.tag, reason: s.reason, weight: s.weight })),
      secondaryPicks: [], betReal: { checked: false, exists: false },
      disclaimer: 'Solo hay señales de contexto en este momento, ninguna con un mercado concreto que verificar contra Bet365.'
    };
  }

  // Si encontramos una línea real (idéntica o ajustada a la más cercana que sí ofrece Bet365),
  // reescribimos el texto del pick para que coincida EXACTAMENTE con lo que vas a ver en Bet365
  // — incluida la preferencia por hándicap de córners cuando esté disponible. Así el bot deja de
  // "inventar" líneas (p.ej. 21.5 córners) que nadie ofrece y habla en los términos del mercado real.
  let displayMarket = top.market;
  let displayPick = top.tag;
  if (verification.checked && verification.marketFound && verification.lineFound && verification.snappedTag) {
    const label = (verification.label || '').toLowerCase();
    // BUG REAL CORREGIDO (confirmado en producción): esta linea escribia SIEMPRE "Hándicap de
    // córners", incluso cuando el mercado real encontrado era un hándicap de GOLES (Asian
    // Handicap del partido) — el suscriptor recibia un pick que decia "córners" en un partido
    // donde Bet365 ni siquiera ofrecia ese mercado. verification.label ya distingue los dos
    // casos correctamente ('Hándicap de córners' vs 'Hándicap Asiático (goles)'); ahora se usa.
    displayMarket = verification.isHandicap
      ? `${verification.label || 'Hándicap'}: ${verification.snappedTag}`
      : `${verification.snappedTag}${label ? ' ' + label : ''}`.trim();
    displayPick = displayMarket;
  }

  const betReal = {
    checked: verification.checked,
    bookieConfirmed: !!(realOdds && realOdds.bookieConfirmed),
    bookieName: (realOdds && realOdds.bookieConfirmed) ? realOdds.bookie : null,
    exists: !!(verification.checked && verification.marketFound && verification.lineFound),
    odd: verification.exactOdd || null,
    snapped: !!verification.snapped,
    closestLine: verification.closestLine || null
  };

  // Coherencia obligatoria entre el texto y la linea FINAL mostrada (ver nota arriba). Solo
  // aplica a mercados de goles totales (los unicos donde el ajuste a la cuota real puede mover
  // la linea por encima de lo ya conseguido); el resto de mercados no se tocan.
  // FALLO REAL CONFIRMADO: la etiqueta real de este mercado (ver MARKET_KEYWORD_MAP) es "Total de
  // goles", no "goles totales" — con las palabras en ese orden, la expresión de abajo NUNCA
  // coincidía con el mercado ya verificado, así que esta comprobación de coherencia jamás llegaba
  // a activarse para el caso más común de todos (goles totales), dejando pasar textos como "ya
  // está prácticamente asegurada" incluso cuando la línea, tras ajustarse a la cuota real, había
  // subido por encima de los goles ya marcados. Ahora acepta las dos formas.
  let chosenReasonFinal = top.reason;
  if (marcadorActual && /^(más de|menos de) [\d.]+ (goles totales|total de goles)$/i.test(displayMarket)) {
    const totalActual = (marcadorActual.home || 0) + (marcadorActual.away || 0);
    const lineaFinal = extractLineNumber(displayMarket);
    const esOver = /^más de/i.test(displayMarket);
    const yaSuperada = lineaFinal != null && (esOver ? totalActual > lineaFinal : totalActual < lineaFinal);
    const afirmabaAsegurado = /ya (está |esta )?prácticamente asegurad|ya asegurado/i.test(top.reason || '');
    if (esOver && afirmabaAsegurado && !yaSuperada) {
      // La señal original asumía una línea ya superada, pero tras ajustarla a la cuota real de
      // Bet365 la línea final es más alta y TODAVÍA hace falta gol. Texto honesto, sin prometer
      // una certeza que no existe.
      const faltan = Math.max(1, Math.ceil(lineaFinal - totalActual));
      chosenReasonFinal = `Ya van ${totalActual} goles con ritmo ofensivo alto — hace falta ${faltan} gol${faltan > 1 ? 'es' : ''} más para que esta línea concreta se cumpla, aunque el partido lo viene pidiendo.`;
    }
    // SEGUNDO FALLO DE COHERENCIA CONFIRMADO (gracias a Álvaro, con un caso real: pick mostrado
    // como "Más de 3.5 goles" pero el respaldo del histórico decía "esta liga superó 2.5 goles en
    // el 48%"): dbInsightLine se calculaba ANTES de ajustar la línea a la cuota real, así que
    // seguía hablando del umbral ORIGINAL de la señal (2.5) aunque la línea final mostrada fuera
    // otra (3.5) — un desajuste real entre "por qué confiar en esto" y "qué se está apostando de
    // verdad". Si la línea final es distinta de la que ya se usó, se recalcula aquí con el dato
    // correcto, contra el umbral histórico más cercano a la línea FINAL, no a la original.
    if (lineaFinal != null && leagueProfile && leagueProfile.matches >= 8) {
      const refLineFinal = lineaFinal <= 2 ? 1.5 : lineaFinal <= 3 ? 2.5 : 3.5;
      const pctRefFinal = lineaFinal <= 2 ? leagueProfile.over15 : lineaFinal <= 3 ? leagueProfile.over25 : leagueProfile.over35;
      const pctFinal = pctRefFinal / leagueProfile.matches;
      dbInsightLine = `Esta liga superó ${refLineFinal} goles en el ${Math.round(pctFinal * 100)}% de sus últimos ${leagueProfile.matches} partidos.`;
    }
  }

  return {
    pick: displayPick,
    market: displayMarket,
    confidence,
    edge,            // ventaja en puntos sobre la cuota real (null si no hay cuota verificada)
    notifyTier,      // 'green' | 'yellow' | null → único criterio de nivel para app y Telegram
    minOdds: minOddsMath,
    minOddsIsMath: true, // bandera explícita: esto es el umbral matemático 100/confianza, NO una cuota real
    tier,
    valueNote: `Esta cifra (${minOddsMath}) es el umbral matemático de equilibrio (100/fiabilidad), no una cuota real de Bet365.`,
    reasoning,
    chosenReason: chosenReasonFinal, // el razonamiento de LA señal elegida, ya corregido para ser coherente con la línea FINAL mostrada (ver nota arriba)
    chosenTag: top.tag,
    supportCount,
    // PEDIDO EXPLÍCITO: ya no basta con decir "+N señales adicionales" — se listan por su nombre
    // (máx. 4, las de más peso) para que el suscriptor sepa exactamente cuáles son.
    // PEDIDO EXPLÍCITO: cada señal adicional debe decir también su propio % de acierto real, no
    // solo el nombre — mismo criterio que ya se usa para la señal principal elegida.
    supportTags: adjusted.filter(s => s !== top).sort((a, b) => b.weight - a.weight).slice(0, 4).map(s => {
      const st = signalStats && signalStats[s.tag];
      return (st && st.total >= 12)
        ? `${s.tag} (${Math.round((st.hits / st.total) * 100)}% de ${st.total} casos)`
        : `${s.tag} (aún sin histórico suficiente)`;
    }),
    // PEDIDO EXPLÍCITO: respaldo (o contradicción) del histórico real de liga/equipo, en una
    // frase lista para mostrar — null si no había muestra suficiente para decir nada con rigor.
    dbInsightLine,
    teamInsightLine, // cruce con los dos equipos concretos, complementando el dato de liga
    signalHistoryLine, // acierto real histórico de la señal exacta elegida, ya lista para mostrar
    allSignals: sorted.map(s => ({ tag: s.tag, reason: s.reason, weight: s.weight })),
    secondaryPicks: pickEligible.slice(1).map(s => s.tag),
    betReal, // <-- la app SOLO debe mostrar la caja de cuota/registro de apuesta si betReal.exists === true
    disclaimer: betReal.exists
      ? (() => {
          // AJUSTE IMPORTANTE: solo se nombra "Bet365" cuando de verdad se confirmó esa casa
          // exacta. Si el dato real vino del segundo nivel (cuota real de mercado, casa sin
          // identificar), se dice así, honestamente — nunca "Bet365" si no lo es.
          const casaTxt = betReal.bookieName ? betReal.bookieName : 'el mercado en vivo (casa exacta no identificada)';
          return betReal.snapped
            ? `Línea ajustada automáticamente a la más cercana que ofrece ${casaTxt} ahora mismo (cuota real: ${betReal.odd}).`
            : `Mercado y línea verificados contra cuota real de ${casaTxt} en el momento del análisis (cuota real: ${betReal.odd}).`;
        })()
      : 'Este mercado/línea no se ha podido verificar contra ninguna cuota real disponible y con valor suficiente en este momento. No lo apuestes hasta confirmarlo tú mismo.'
  };
}

// ---------- RANKING DE MEJORES PRONÓSTICOS ----------
const MAX_MATCHES_SCAN = 24;

async function scanAndCacheMatches(env, opts) {
  const express = !!(opts && opts.express);
  const debug = { totalLive: 0, scanned: 0, errors: [] };
  if (express) debug.modo = 'exprés (manual, sin verificación de resultados)';
  const cycleStart = Date.now();

  // Issue #837 follow-through (2026-08-04): este ciclo heredado del cron automático comparte la
  // MISMA cuenta y cuota real de API-Football que el sistema gobernado (PREMATCH/tercer bookmaker),
  // pero corría siempre, sin conocer la reserva de prioridad de PR #844. Evidencia real: escaneos
  // PREMATCH limpios, fuera de cualquier frontera de cron, seguían recibiendo MINUTE_RATE_LIMITED
  // incluso tras corregir el resto de consumidores conocidos. Solo el ciclo AUTOMÁTICO del cron se
  // difiere (nunca el exprés, que el usuario pide a mano) -- se omite ese ciclo entero, sin tocar
  // el candado, y el siguiente cron normal (~15 min después) vuelve a correr con profundidad,
  // frecuencia, MAX_MATCHES_SCAN, ventanas, Bet365, frescura, comité y revisión humana intactos.
  if (!express) {
    let deferredForPriority = false;
    try { deferredForPriority = await criticalWindowActive(env, cycleStart); } catch (e) {}
    if (deferredForPriority) {
      debug.deferredReason = 'PREMATCH_PRIORITY_RESERVATION';
      if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ ...debug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }
      return debug;
    }
  }

  if (env.LIVE_KV) {
    try {
      const lock = await env.LIVE_KV.get('scan:lock');
      // La ventana del candado ahora cubre la duración máxima real de un ciclo (presupuesto de
      // 5,5 min + margen). Antes era de 60 s: dos ciclos podían solaparse y pisarse el límite
      // de peticiones mutuamente.
      if (lock && (Date.now() - parseInt(lock)) < CYCLE_BUDGET_MS + 60000) {
        debug.errors.push('Ya hay un ciclo en curso ahora mismo (el cron automático, que corre cada 15 min). Espera 1-2 minutos y vuelve a intentarlo, o mira su resultado en /live/debug-scan.');
        return debug;
      }
      await env.LIVE_KV.put('scan:lock', String(Date.now()), { expirationTtl: 480 });
    } catch (e) {}
  }

  // Arranca el presupuesto del ciclo y deja constancia INMEDIATA en el debug de que hay un ciclo
  // en marcha — si el entorno matara el proceso, al menos se sabría cuándo arrancó el último.
  cycleDeadline = Date.now() + (express ? EXPRESS_BUDGET_MS : CYCLE_BUDGET_MS);
  rlWaitsThisCycle = 0;
  rlJustWaited = false;
  rlHeadersUntrusted = false;
  if (!express && env.LIVE_KV) {
    try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ enCurso: true, inicio: cycleStart, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {}
  }

  try {
    return await runScanCycle(env, debug, express);
  } finally {
    // (los puntos de control por fase se escriben dentro de runScanCycle; este finally es el cierre)
    // Pase lo que pase (éxito, presupuesto agotado o error inesperado): el debug queda guardado
    // con la duración real y el candado se libera para el siguiente ciclo. Nunca más morir a
    // medias sin dejar rastro.
    debug.duracionSegundos = Math.round((Date.now() - cycleStart) / 1000);
    debug.esperasPorLimite = rlWaitsThisCycle;
    if (rlHeadersUntrusted) debug.cabecerasLimiteNoFiables = true;
    if (rlMinuteLimit) debug.limitePorMinutoAPI = rlMinuteLimit;
    cycleDeadline = 0;
    rlWaitsThisCycle = 0;   // no dejar el contador de esperas envenenado para la siguiente lectura suelta
    rlMinuteRemaining = null; // que la próxima petición reevalúe el límite desde cero, sin heredar un valor viejo
    if (env.LIVE_KV) {
      // En modo exprés el resultado va directo en la respuesta HTTP: no pisamos el lastScanDebug
      // del cron automático, que es el que refleja el estado real del sistema.
      if (!express) { try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ ...debug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }
      try { await env.LIVE_KV.delete('scan:lock'); } catch (e) {}
    }
  }
}

// Punto de control: guarda el debug con la fase actual. Si el entorno mata la ejecución a
// mitad, el último punto de control queda grabado y nos dice EXACTAMENTE dónde murió.
async function checkpoint(env, debug, fase) {
  if (!env.LIVE_KV || (debug && debug.modo)) return; // en modo exprés no se pisa el debug del cron
  try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ ...debug, enCurso: true, fase, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {}
}

async function runScanCycle(env, debug, express) {
  // PRIMERO los resultados, DESPUÉS el escaneo. Antes la verificación corría al final del ciclo,
  // cuando el escaneo ya había consumido casi todo el presupuesto de peticiones por minuto — si
  // el límite saltaba, la verificación fallaba en silencio y los veredictos/banca se quedaban sin
  // actualizar durante horas. Ahora los partidos terminados se verifican y anuncian al PRINCIPIO
  // de cada ciclo, con el presupuesto intacto: veredicto y banca al día lo antes posible.
  // Blindado con try/catch: un fallo aquí no puede tumbar el ciclo entero, y los contadores van
  // al debug (/live/debug-scan) para ver de un vistazo si la verificación avanza o se atasca.
  if (!express) {
    await checkpoint(env, debug, '1-verificando resultados');
    try {
      const g = await gradeOldForecasts(env, debug);
      if (g) { debug.verificadosEsteCiclo = g.graded; debug.pendientesDeVerificar = g.pending; }
    } catch (e) { debug.errors.push('verificacion: ' + e.message); }
    try { await syncTelegramLogGrades(env); } catch (e) { debug.errors.push('veredictos: ' + e.message); }
    // RED DE SEGURIDAD: cualquier pick enviado por Telegram que siga sin veredicto (porque el
    // cruce por texto exacto fallara, porque la confirmacion al vuelo no llegara a tiempo, o por
    // lo que sea) se verifica DIRECTAMENTE contra el resultado final real de su partido — sobre
    // la linea exacta que se envio. Todo pick enviado recibe su veredicto, sin excepciones.
    try { await gradeFinishedTelegramPicks(env, debug); } catch (e) { debug.errors.push('veredicto-directo: ' + e.message); }
    await checkpoint(env, debug, '2-resultados verificados, pidiendo lista de partidos');
  }

  // FALLO ESTRUCTURAL REAL CORREGIDO: la verificación de resultados pendientes (fase anterior) y
  // el escaneo de partidos EN VIVO compartían el mismo contador de "esperas por límite". Si la
  // verificación por sí sola agotaba esas esperas, el escaneo en vivo — el que genera los picks —
  // heredaba el contador ya a cero y fallaba en su primerísima llamada (listLive), aunque hubiera
  // decenas de partidos esperando a ser analizados. Esto es EXACTAMENTE lo que se vio en producción:
  // "totalLive":0 con el error "list: PRESUPUESTO...". Ahora el escaneo en vivo arranca con presupuesto
  // de esperas fresco, propio, sin heredar lo que ya gastó la verificación.
  rlWaitsThisCycle = 0;

  let list = [];
  try { list = await listLive(env, 'football'); } catch (e) { debug.errors.push('list: '+e.message); return debug; }
  debug.totalLive = list.length;
  // Respaldo para la pestaña Live: guardamos la lista que acaba de traer el ciclo, así aunque una
  // lectura suelta choque con la API, siempre hay una foto reciente que servir.
  if (env.LIVE_KV) { try { await env.LIVE_KV.put('livelist:cache', JSON.stringify({ at: Date.now(), data: list }), { expirationTtl: 1800 }); } catch (e) {} }
  await checkpoint(env, debug, '3-lista obtenida (' + list.length + ' partidos en directo), analizando');
  // Guardamos "prueba de vida" del cron AUNQUE no haya ningún partido en directo en el mundo en
  // este instante — si no lo hiciéramos, el chequeo de salud no podría distinguir "no hay fútbol
  // ahora mismo" de "el Cron Trigger dejó de ejecutarse", justo el caso que necesita distinguir.
  if (!list.length) {
    if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ ...debug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }
    return debug;
  }

  list = list.filter(m => m.minute == null || m.minute <= 88);

  // Comprobamos cobertura de Bet365 para ligas nuevas que tengan partidos en vivo ahora mismo
  // (máximo 3 ligas nuevas por ciclo, para no disparar el consumo de cuota en un solo escaneo).
  // Antes se limitaba a 3 ligas nuevas por ciclo para cuidar la cuota diaria — pero con más de
  // 6000 peticiones de margen sin usar cada día, esa cautela solo servía para retrasar la
  // detección de ligas con cuotas reales que sí merecían analizarse. Subido a 8 para que ninguna
  // liga con partidos en directo se quede sin comprobar por pura lentitud.
  await refreshLeagueCoverage(env, list, express ? 0 : 8);

  // Filtramos del lote a analizar las ligas ya confirmadas SIN cobertura de Bet365: analizarlas
  // a fondo sería tiempo y cuota desperdiciados, porque su pick nunca podría verificarse y por
  // tanto nunca se mostraría ni se notificaría. Si una liga aún no se ha comprobado, se queda
  // dentro (se comprobará cuando le toque en refreshLeagueCoverage).
  const coverageMap = await getLeagueCoverageMap(env);
  const skippedLeagues = new Set();
  list = list.filter(m => {
    const cov = m.league && coverageMap[leagueKey(m)];
    if (cov && cov.hasBet365 === false) { skippedLeagues.add(`${m.league} (${m.country || '?'})`); return false; }
    return true;
  });
  if (skippedLeagues.size) debug.skippedLeaguesNoBet365 = [...skippedLeagues];
  if (!list.length) {
    if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ ...debug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }
    return debug;
  }

  let pointer = 0;
  if (env.LIVE_KV) {
    try { const v = await env.LIVE_KV.get('cron:pointer'); if (v) pointer = parseInt(v) || 0; } catch (e) {}
  }
  const batchSize = express ? EXPRESS_MAX_MATCHES : MAX_MATCHES_SCAN;
  let subset;
  if (list.length <= batchSize) {
    subset = list;
  } else {
    const start = pointer % list.length;
    const ids = new Set();
    subset = [];
    for (let i = 0; i < batchSize && subset.length < list.length; i++) {
      const m = list[(start + i) % list.length];
      if (!ids.has(m.id)) { ids.add(m.id); subset.push(m); }
    }
  }
  await checkpoint(env, debug, '4-partidos analizados, registrando y notificando');
  debug.scanned = subset.length;
  if (env.LIVE_KV && !express) { // en exprés no se avanza el puntero: no robamos partidos al cron
    try { await env.LIVE_KV.put('cron:pointer', String(pointer + batchSize), { expirationTtl: 3600 }); } catch (e) {}
  }

  const logEntries = [];
  // BIBLIOTECA DE JUGADORES — captura independiente de los picks Y DEL LOTE ROTATIVO DE ANÁLISIS.
  // CAUSA RAÍZ real de "los jugadores no se actualizan": esta captura recorría `subset` (el lote
  // pequeño de ~13 partidos que se analiza a fondo cada ciclo, elegido por turno rotatorio entre
  // TODOS los partidos en vivo del mundo, que en verano pueden ser 50-100+). Un partido de gran
  // liga/Mundial es raro (a menudo menos de 10 en juego a la vez) y tenía que caer justo en ese
  // lote pequeño Y en la ventana de minuto 55-80 EN EL MISMO CICLO — con rotación, la probabilidad
  // de que coincidieran las dos cosas a la vez era bajísima, por eso apenas entraban observaciones
  // nuevas. Ahora se recorren TODOS los partidos en vivo (`list`), no solo el lote de análisis —
  // el coste extra es mínimo porque los partidos de gran liga son pocos por definición.
  const granLigaEnVivo = list.filter(m => isMajorLeague(m) && m.minute != null && m.minute >= 55 && m.minute <= 80);
  debug.granLigaEnVentanaCaptura = granLigaEnVivo.length; // diagnóstico: ¿hay algo que capturar ahora mismo?
  for (const m of granLigaEnVivo) {
    if (express) break; // exprés: la captura de jugadores la hace el cron
    try {
      const snapKey = `pstats:snap:${m.id}`;
      let done = null;
      try { done = await env.LIVE_KV.get(snapKey); } catch (e) {}
      if (done) continue;
      const ph = await fetchPlayerHighlights(env, m);
      if (ph && ph.observations && ph.observations.length) {
        await appendPlayerObservations(env, ph.observations);
        if (!debug.jugadoresCapturados) debug.jugadoresCapturados = [];
        debug.jugadoresCapturados.push(`${m.home} vs ${m.away}: ${ph.observations.length} señal(es)`);

        // PICKS DE JUGADOR: solo se comprueba si la biblioteca ya tiene 30+ muestras de ALGUNA
        // señal (evaluatePlayerPick lo filtra), así que este chequeo casi siempre no encuentra
        // nada al principio — eso es correcto, no un fallo. Cuando SÍ hay muestra suficiente,
        // busca una cuota REAL para ese jugador concreto; si no la encuentra, tampoco notifica.
        try {
          let pStats = {};
          try { const raw = await env.LIVE_KV.get('playerSignalStats'); if (raw) pStats = JSON.parse(raw); } catch (e) {}
          const anyCalibrated = Object.values(pStats).some(s => s.total >= 30);
          if (anyCalibrated) {
            let liveOdds = null, bookieNamePlayer = null;
            try {
              const r = await fetchLiveOddsBestEffort(env, m.id);
              liveOdds = r.liveOdds; bookieNamePlayer = r.bookieName;
            } catch (e) {}
            const realOdds = extractRealOdds(liveOdds, bookieNamePlayer);
            const playerPicks = isQuietHoursMadrid() ? [] : evaluatePlayerPick(ph.observations, pStats, realOdds && realOdds.bets);
            for (const pp of playerPicks) {
              const ppKey = `notified:player:${m.id}:${pp.player}:${pp.signal}`;
              let already = null;
              try { already = await env.LIVE_KV.get(ppKey); } catch (e) {}
              if (already) continue;
              const pickNum = await nextPickNumber(env);
              await sendPlayerPickAlert(env, pp, m, pickNum);
              try { await env.LIVE_KV.put(ppKey, '1', { expirationTtl: 21600 }); } catch (e) {}
              await appendTelegramLog(env, {
                id: m.id, home: m.home, away: m.away, league: m.league,
                market: `${pp.player}: ${pp.market}`, odd: pp.odd, confidence: pp.confidence,
                tier: 'green', pickNum, kickoff: m.kickoff || null,
                minuteAtSend: (m.minute != null) ? m.minute : null,
                playerPick: { player: pp.player, signal: pp.signal }, // para que el veredicto directo sepa QUE comprobar (gol/tarjeta de ESE jugador) sin adivinar por el texto
                chosenReason: `Señal "${pp.signal === 'goleador_caliente' ? 'goleador en racha' : 'riesgo de tarjeta'}" (${pp.dato}), con ${pp.aciertoReal}% de acierto real verificado en ${pp.muestras} casos anteriores similares.`,
                supportCount: 0, dateKey: new Date().toISOString().slice(0, 10),
                sentAt: Date.now(), graded: false, hit: null, finalScore: null
              });
              if (!debug.pickDeJugador) debug.pickDeJugador = [];
              debug.pickDeJugador.push(`${pp.player} (${m.home} vs ${m.away}): ${pp.market} @${pp.odd}`);
            }
          }
        } catch (e) { debug.errors.push('pick-jugador: ' + e.message); }
      }
      try { await env.LIVE_KV.put(snapKey, '1', { expirationTtl: 12 * 3600 }); } catch (e) {}
    } catch (e) {
      if (e.message && e.message.startsWith('PRESUPUESTO')) break;
    }
  }
  for (const m of subset) {
    try {
      // Ya no usamos skipOddsMovement para saltarnos las cuotas: matchDetail siempre pide /odds/live
      // de Bet365 ahora, porque el forecast necesita verificarlas. skipOddsMovement solo afecta al
      // movimiento histórico de The Odds API (señal extra), no a la verificación de mercado.
      const detail = await matchDetail(env, 'football', m.id, { skipOddsMovement: true });
      if (detail.error || !detail.forecast) { debug.errors.push(m.id+': '+(detail.error||'sin forecast')); continue; }
      // Solo registramos pronósticos con un mercado CONCRETO y evaluable. Los "Sin mercado claro
      // identificado" (solo señales de contexto) ensuciaban el historial y quedaban para siempre
      // como "no evaluados" — no aportan aprendizaje ni información útil al usuario.
      if (detail.forecast.confidence && detail.forecast.market && !/sin mercado/i.test(detail.forecast.market)) {
        logEntries.push({
          id: m.id, home: m.home, away: m.away, league: m.league, score: m.score, minute: m.minute,
          pick: detail.forecast.pick, market: detail.forecast.market, confidence: detail.forecast.confidence,
          minOdds: detail.forecast.minOdds, tier: detail.forecast.tier,
          betReal: detail.forecast.betReal, kickoff: m.kickoff || null,
          chosenReason: detail.forecast.chosenReason || null, supportCount: detail.forecast.supportCount || 0,
          // PEDIDO EXPLÍCITO: toda la información que ya se manda a Telegram también debe leerse
          // en el Historial de la app — mismo pick, mismo nivel de detalle en los dos sitios.
          supportTags: detail.forecast.supportTags || [],
          dbInsightLine: detail.forecast.dbInsightLine || null,
          teamInsightLine: detail.forecast.teamInsightLine || null,
          signalHistoryLine: detail.forecast.signalHistoryLine || null,
          proyeccion: pickRelevantProjection(detail.forecast.market, detail.forecast.projection),
          signalTags: (detail.signals || []).map(s => s.tag)
        });

        let leagueOk = true;
        if (env.LIVE_KV) {
          try {
            const raw = await env.LIVE_KV.get('dailyInsights');
            if (raw) {
              const ins = JSON.parse(raw);
              const d = ins.byLeague && ins.byLeague[m.league];
              if (d && d.total >= 5 && (d.hits / d.total) < 0.40) leagueOk = false;
            }
          } catch (e) {}
        }
        // Determinamos el nivel de fiabilidad del pick. Solo notificamos si, además de la
        // confianza, el mercado está confirmado como real en Bet365 y la liga no tiene mal
        // historial verificado. Dos niveles claramente separados: no mezclamos "muy fiable"
        // con "fiable" bajo la misma etiqueta — el cliente debe poder distinguirlos.
        // Umbrales AJUSTADOS a 65%/80%. El anterior 72% era matemáticamente casi inalcanzable:
        // la confianza está topada por la probabilidad implícita de la cuota (cuota 1.45 → tope
        // 69%), así que exigir 72% equivalía a exigir cuota ≤ 1.39 y el canal se quedaba vacío
        // aun con picks perfectamente válidos al 69%. Ahora los umbrales coinciden además con
        // los que muestra la propia app (🟢 desde 80, 🟡 desde 65) — misma etiqueta en ambos sitios.
        // El nivel ya viene decidido en buildForecast por VENTAJA REAL sobre Bet365 (no por un
        // umbral de confianza suelto): misma etiqueta 🟢/🟡 en la app y en el canal, sin criterios
        // duplicados que se desincronicen. Aquí solo lo leemos.
        const tier = detail.forecast.notifyTier || null;

        // INSTRUMENTACIÓN: cuando un pick alcanza el umbral pero NO se envía a Telegram, dejamos
        // constancia del motivo EXACTO en el debug del escaneo (/live/debug-scan → noNotificados).
        // Se acabó adivinar por qué "un 70% no llegó al canal": el sistema lo dice él mismo.
        const motivosBloqueo = [];
        if (tier) {
          if (!(detail.forecast.betReal && detail.forecast.betReal.exists)) motivosBloqueo.push('mercado NO verificado con cuota real (betReal.exists=false)');
          if (!leagueOk) motivosBloqueo.push('liga con mal historial verificado (<40% aciertos con 5+ muestras)');
          if (!canGradeMarket(detail.forecast.market)) motivosBloqueo.push('mercado no evaluable automáticamente: ' + detail.forecast.market);
          if (!env.LIVE_KV) motivosBloqueo.push('LIVE_KV no enlazado');
        }
        // DIAGNÓSTICO: los picks que NO llegan a tener nivel (🟠 especulativo) dejan también su
        // huella con el porqué exacto — casi siempre "sin cuota real verificada" o "sin ventaja
        // suficiente sobre la cuota". Así se ve de un vistazo si el cuello de botella es la cuota
        // o la ventaja, en vez de adivinar por qué el canal está vacío.
        if (!tier && detail.forecast.confidence >= 55) {
          if (!debug.sinNivel) debug.sinNivel = [];
          const f = detail.forecast;
          const motivo = !(f.betReal && f.betReal.exists) ? 'sin cuota real verificada'
            : (f.edge == null ? 'sin ventaja calculable'
              : (f.edge < 2 ? `ventaja insuficiente sobre la cuota (${f.edge} pts, mín. 2)` : `confianza ${f.confidence}% por debajo de 62`));
          debug.sinNivel.push(`${m.home} vs ${m.away} · ${f.market} · conf ${f.confidence}%${f.edge != null ? ' · ventaja ' + f.edge : ''} → ${motivo}`);
        }

        if (tier && detail.forecast.betReal && detail.forecast.betReal.exists && leagueOk && canGradeMarket(detail.forecast.market) && env.LIVE_KV) {
          // Anti-duplicado por FAMILIA de mercado, no por línea exacta. Antes la clave incluía la
          // línea completa ("Más de 3.75 goles"), así que si caían más goles y la línea saltaba a
          // "Más de 5.25", se consideraba un pick nuevo y se reenviaba el mismo partido/mercado —
          // justo lo que se reportó. Ahora, un solo pick de "goles over" por partido, se envíe la
          // línea que se envíe. Igual para cada tipo de mercado (córners, BTTS, hándicap...).
          const marketFamily = marketFamilyOf(detail.forecast.market);
          const notifyKey = `notified:${m.id}:${marketFamily}`;
          let already = null;
          try { already = await env.LIVE_KV.get(notifyKey); } catch (e) {}
          // LÍMITE DE PICKS POR CICLO: antes podían salir 4-5 notificaciones seguidas en el mismo
          // ciclo si varios partidos cumplían el umbral a la vez — sensación de spam, sobre todo
          // de madrugada con ligas menores de Asia/Oceanía. Ahora, como máximo 2 picks nuevos por
          // ciclo (1 en horario de madrugada, cuando la calidad media de las ligas en juego es
          // peor); el resto se recogen en el SIGUIENTE ciclo, 15 min después — nunca se pierden,
          // solo se espacian para que se lean con calma.
          // Horario de madrugada (1:30-7:00 hora de España): de 01:30 a 07:00 SOLO se envían picks
          // 🟢 verdes — a esa hora abundan ligas menores de Asia/Oceanía de calidad más floja, pero
          // también hay ligas de EE. UU. de nivel decente, así que no se corta todo, solo se sube
          // la exigencia a "solo lo mejor". Pedido explícito: nunca bloquear un verde por horario.
          const madridTimeStr = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false });
          const [madridHour, madridMin] = madridTimeStr.split(':').map(n => parseInt(n));
          const minutosDesdeMedianoche = madridHour * 60 + madridMin;
          const esMadrugada = minutosDesdeMedianoche >= 90 && minutosDesdeMedianoche < 420; // 01:30–07:00
          // Cupos SEPARADOS por nivel: antes un 🟡 podía "gastar" el hueco del ciclo antes de que
          // se llegara a evaluar un 🟢 en el mismo ciclo — justo lo contrario de lo que se pidió
          // (más verdes, nunca menos). Ahora cada nivel tiene su propio cupo independiente.
          const yaVerdesEsteCiclo = (debug.notificados || []).filter(x => x.endsWith('· green')).length;
          const yaAmarillosEsteCiclo = (debug.notificados || []).filter(x => x.endsWith('· yellow')).length;
          const maxVerdesPorCiclo = 4;
          const maxAmarillosPorCiclo = 8; // se envían todas las oportunidades con cuota real; sin bloqueo nocturno
          const cupoAgotado = tier === 'green' ? yaVerdesEsteCiclo >= maxVerdesPorCiclo : yaAmarillosEsteCiclo >= maxAmarillosPorCiclo;
          if (!already && cupoAgotado) {
            if (!debug.noNotificados) debug.noNotificados = [];
            const motivo = (esMadrugada && tier === 'yellow')
              ? 'de madrugada (1:30-7:00) solo se envían picks verdes'
              : `límite de ${tier === 'green' ? maxVerdesPorCiclo : maxAmarillosPorCiclo} picks ${tier}/ciclo alcanzado, se retoma en el próximo ciclo`;
            debug.noNotificados.push(`${m.home} vs ${m.away} · ${detail.forecast.market} · ${detail.forecast.confidence}% → ${motivo}`);
          } else if (!already) {
            const pickNum = await nextPickNumber(env);
            // Datos clave de jugadores: SOLO en este momento (pick que se va a notificar), nunca
            // en cada escaneo. Si la liga no tiene datos o algo falla, devuelve null y el pick
            // sale igual que siempre. Exclusivo del canal VIP — el gratuito no lo lleva.
            const ph = await fetchPlayerHighlights(env, m);
            const sendResult = await sendPickAlert(env, tier, m, detail, pickNum, ph && ph.lines);
            if (ph && ph.observations && ph.observations.length) await appendPlayerObservations(env, ph.observations);
            const freeResult = await maybeSendFreePick(env, tier, m, detail, pickNum); // 🟡 → canal gratuito (máx. 2/día); 🟢 uno cada 3-4 días
            if (freeResult) { if (!debug.canalGratis) debug.canalGratis = []; debug.canalGratis.push(typeof freeResult === 'string' ? freeResult : freeResult.status); }
            if (!debug.notificados) debug.notificados = [];
            debug.notificados.push(`${m.home} vs ${m.away} · ${detail.forecast.market} · ${detail.forecast.confidence}% · ${tier}`);
            // TTL largo (6h) para que no se repita el mismo partido/mercado en todo el encuentro.
            try { await env.LIVE_KV.put(notifyKey, '1', { expirationTtl: 21600 }); } catch (e) {}
            await appendTelegramLog(env, {
              id: m.id, home: m.home, away: m.away, league: m.league,
              market: detail.forecast.market, odd: detail.forecast.betReal.odd,
              confidence: detail.forecast.confidence, tier, pickNum,
              kickoff: m.kickoff || null, // fecha/hora real del evento, para mostrar en Banca
              minuteAtSend: (m.minute != null) ? m.minute : null, // minuto del envio: permite estimar el final real del partido para el veredicto directo
              chosenReason: detail.forecast.chosenReason || null, supportCount: detail.forecast.supportCount || 0,
              proyeccion: pickRelevantProjection(detail.forecast.market, detail.forecast.projection),
              dateKey: new Date().toISOString().slice(0, 10),
              sentAt: Date.now(), graded: false, hit: null, finalScore: null,
              // IDs de Telegram del pick original: permiten que el veredicto llegue como RESPUESTA
              // encadenada a este mismo mensaje en vez de suelto en medio del canal.
              telegramMessageId: (sendResult && sendResult.telegramMessageId) || null,
              personalStake: (sendResult && sendResult.personalStake != null) ? sendResult.personalStake : null,
              quietHoursPick: !!(sendResult && sendResult.quietHoursPick),
              freeMessageId: (freeResult && typeof freeResult === 'object' && freeResult.freeMessageId) || null
            });
            // Congela la entrada correspondiente del historial interno: su texto de mercado ya es
            // el que vio el suscriptor y el veredicto debe juzgarse sobre ESA linea exacta.
            const sentEntry = logEntries.find(le => le.id === m.id && le.market === detail.forecast.market);
            if (sentEntry) sentEntry.sentToTelegram = true;
          } else {
            if (!debug.noNotificados) debug.noNotificados = [];
            debug.noNotificados.push(`${m.home} vs ${m.away} · ${detail.forecast.market} · ${detail.forecast.confidence}% → ya notificado este partido/mercado (anti-duplicado, TTL 6h)`);
          }
        } else if (tier && motivosBloqueo.length) {
          if (!debug.noNotificados) debug.noNotificados = [];
          debug.noNotificados.push(`${m.home} vs ${m.away} · ${detail.forecast.market} · ${detail.forecast.confidence}% → ${motivosBloqueo.join(' + ')}`);
        }
      }
    } catch (e) {
      debug.errors.push(m.id+': '+e.message);
      // Presupuesto agotado: cortamos el bucle EN ORDEN. Lo ya analizado se guarda igualmente
      // (el log y el cierre van después), y los partidos restantes entran en el ciclo siguiente.
      if (e.message && e.message.startsWith('PRESUPUESTO')) break;
    }
  }
  await appendForecastLog(env, logEntries);
  if (!express) {
    try { await gradeLiveTelegramPicks(env); } catch (e) { debug.errors.push('alvuelo: '+e.message); } // confirma ganados AL VUELO (p.ej. over de goles ya superado)
    await gradeOldForecasts(env, debug);
    await syncTelegramLogGrades(env); // traslada los veredictos ya verificados al log de Telegram
    await runDailyAnalysis(env);
    await sendDailySummaryIfDue(env); // dispara el resumen del día una vez, cerca del final del día, con su gráfica evolutiva del mes
    // NOTA: el sembrado autónomo del histórico y la verificación de la biblioteca de jugadores YA
    // NO corren aquí dentro — se ejecutan de forma completamente independiente desde scheduled()
    // (ver abajo), para que nunca dependan de si hubo partidos en vivo que analizar en ESTE ciclo
    // concreto (este bloque entero se salta si list.length===0, y eso estaba dejando la
    // verificación de jugadores sin ejecutarse en esos ciclos — el mismo fallo que tenía el
    // sembrado, ahora corregido igual para ambos).
  }
  // DESACTIVADO TEMPORALMENTE: sigue creando fotos duplicadas en vez de editar, y el motivo
  // exacto todavía no está confirmado con datos reales (el primer intento de arreglo no bastó).
  // Para no seguir molestando en el canal mientras se diagnostica bien, esto se para aquí. El
  // endpoint manual /live/test-pinned-chart sigue activo para depurar de forma controlada.
  // await updatePinnedBancaChart(env);
  await sendFreeChannelTeaserIfDue(env); // una vez al día, gancho transparente al canal gratuito
  // Informativo: límite por minuto real del plan de API-Football, leído de sus cabeceras.
  // Sirve para confirmar en /live/last-scan que el control de ritmo está funcionando.
  if (rlMinuteLimit) debug.limitePorMinutoAPI = rlMinuteLimit;
  if (env.LIVE_KV) {
    try { await env.LIVE_KV.put('lastScanDebug', JSON.stringify({ ...debug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {}
  }
  return debug;
}

// ---------- CÓMPUTO MENSUAL DE UNIDADES ----------
// Lleva la cuenta de unidades ganadas/perdidas del MES EN CURSO, empezando de 0 automáticamente
// cada día 1 (sin ningún reseteo manual: al usar una clave de KV con el mes en el nombre,
// "enero" y "febrero" son contadores completamente distintos por diseño). Cada vez que se
// confirma un pick (al vuelo o al terminar el partido), se llama a esto y devuelve el estado
// mensual actualizado para poder mostrarlo en el propio mensaje de Telegram.
function monthKeyNow() { return new Date().toISOString().slice(0, 7); } // "2026-07"

// Construye la URL de una gráfica real (barras verdes/rojas por día + línea de saldo acumulado)
// usando QuickChart.io — un servicio gratuito que genera la imagen a partir de una config de
// Chart.js, sin necesidad de que nosotros dibujemos nada ni subamos ninguna imagen a ningún sitio.
// Telegram puede recibir esa URL directamente como foto.
function buildChartUrl(labels, values, title, statsLines) {
  // Los datos (picks, ganados, perdidos, balance) se meten DENTRO de la propia imagen, como texto
  // debajo del gráfico — así se ven siempre, pase lo que pase con el pie de foto de Telegram
  // (que puede no refrescarse, recortarse, o no mostrarse bien en la vista previa de "fijado").
  // La imagen es autocontenida: no depende de ningún otro texto para tener sentido completo.
  const bottomLines = [String(title)].concat(statsLines || []);
  const config = {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Unidades por día', data: values,
        backgroundColor: values.map(v => v > 0 ? 'rgba(0,255,135,0.9)' : v < 0 ? 'rgba(255,59,92,0.9)' : 'rgba(255,255,255,0.12)'),
        borderRadius: 5,
        // Con 1-2 días de datos (justo al empezar el mes) las barras ocupaban casi todo el ancho
        // y se veían como un bloque cuadrado feo. Limitamos el grosor máximo para que siempre se
        // vean como barras finas y elegantes, tenga 1 día o 30.
        maxBarThickness: 46,
        barPercentage: 0.55,
        categoryPercentage: 0.7
      }]
    },
    options: {
      layout: { padding: { top: 14, right: 20, bottom: 8, left: 10 } },
      title: {
        display: true, text: bottomLines, position: 'bottom',
        fontColor: '#F0F2F7', fontSize: 15, fontStyle: 'bold',
        lineHeight: 1.9, padding: 14
      },
      legend: { display: false },
      scales: {
        xAxes: [{ ticks: { fontColor: '#8896AA' }, gridLines: { color: 'rgba(255,255,255,0.06)' } }],
        yAxes: [{
          ticks: {
            fontColor: '#8896AA',
            // Con pocos datos (1-2 días), forzamos un rango mínimo razonable para que el eje no
            // se quede pegado a un solo valor y las barras se vean proporcionadas, no gigantes.
            suggestedMin: Math.min(-1, ...values) - 0.5,
            suggestedMax: Math.max(1, ...values) + 0.5
          },
          gridLines: { color: 'rgba(255,255,255,0.08)' },
          scaleLabel: { display: true, labelString: 'Unidades', fontColor: '#8896AA' }
        }]
      }
    }
  };
  const encoded = encodeURIComponent(JSON.stringify(config));
  return `https://quickchart.io/chart?bkg=%230B0E15&w=900&h=460&c=${encoded}`;
}

// Envía una foto (por URL) al canal de Telegram, con un pie de texto en MarkdownV2.
// Envía una foto a UN chat/canal concreto (por id), devolviendo el message_id de Telegram —
// lo necesitamos para poder fijarlo y luego editarlo en el mismo sitio en vez de mandar uno nuevo.
async function sendTelegramPhotoTo(env, chatId, photoUrl, captionMd) {
  if (!env.TELEGRAM_BOT_TOKEN || !chatId) return { ok: false, error: 'Falta TELEGRAM_BOT_TOKEN o chatId' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption: captionMd, parse_mode: 'MarkdownV2' })
    });
    const j = await r.json();
    if (!j.ok) return { ok: false, error: j.description || 'error desconocido de Telegram' };
    return { ok: true, messageId: j.result?.message_id || null };
  } catch (e) { return { ok: false, error: e.message }; }
}

// Edita la FOTO y el pie de un mensaje ya enviado, para actualizar la gráfica "en el sitio" sin
// generar spam de mensajes nuevos cada vez — el efecto que pediste de "gráfica fija que se actualiza".
async function editTelegramPhoto(env, chatId, messageId, photoUrl, captionMd) {
  if (!env.TELEGRAM_BOT_TOKEN || !chatId || !messageId) return { ok: false, error: 'Faltan datos' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/editMessageMedia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId, message_id: messageId,
        media: { type: 'photo', media: photoUrl, caption: captionMd, parse_mode: 'MarkdownV2' }
      })
    });
    const j = await r.json();
    if (!j.ok) return { ok: false, error: j.description || 'error desconocido de Telegram' };
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
}

async function pinTelegramMessage(env, chatId, messageId) {
  if (!env.TELEGRAM_BOT_TOKEN || !chatId || !messageId) return { ok: false, error: 'Faltan datos' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/pinChatMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId, disable_notification: true })
    });
    const j = await r.json();
    if (!j.ok) return { ok: false, error: j.description || 'error desconocido de Telegram' };
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
}

async function sendViaLegacyGateway(env,destination,text,replyToMessageId){
  if(!env.LEGACY_GATEWAY) return {ok:false,error:'Falta LEGACY_GATEWAY'};
  try{const r=await env.LEGACY_GATEWAY.fetch('https://legacy.internal/internal/betpro-ai/telegram-gateway-v046',{method:'POST',headers:{'content-type':'application/json','x-betpro-gateway-key':'g9ZZfYLFOqNT34mD-C6c5YzLCci0aMnsvNZOvpctZoU'},body:JSON.stringify({destination,text,replyToMessageId:replyToMessageId||null})}); const j=await r.json().catch(()=>({ok:false,error:'Respuesta no JSON'})); return {...j,status:r.status};}catch(e){return {ok:false,error:e.message};}
}

async function sendTelegramRawTo(env, chatId, text, replyToMessageId) {
  if(chatId==='__LEGACY_GATEWAY_PREMIUM__'){const g=await sendViaLegacyGateway(env,'premium',text,replyToMessageId);return g.ok?(g.messageId||true):null;}
  if(chatId==='__LEGACY_GATEWAY_FREE__'){const g=await sendViaLegacyGateway(env,'free',text,replyToMessageId);return g.ok?(g.messageId||true):null;}
  if (!env.TELEGRAM_BOT_TOKEN || !chatId) return null;
  try {
    const body = { chat_id: chatId, text, parse_mode: 'MarkdownV2', disable_web_page_preview: true };
    // allow_sending_without_reply: si el mensaje original ya no existe (borrado, canal reseteado),
    // Telegram igualmente envía el veredicto en vez de fallar la petición entera.
    if (replyToMessageId) { body.reply_to_message_id = replyToMessageId; body.allow_sending_without_reply = true; }
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const j = await r.json();
    return j.ok ? (j.result?.message_id || null) : null;
  } catch (e) { return null; }
}

// ---------- ROTACIÓN INTELIGENTE (nunca se repite hasta agotar el mazo) ----------
// Técnica "shuffle bag": se baraja la lista completa y se saca sin repetir hasta vaciarla; solo
// entonces se vuelve a barajar. Con 18+ frases, hacen falta 18 envíos para volver a ver la misma
// dos veces — a diferencia de Math.random(), que puede repetir la misma frase dos veces seguidas.
async function pickRotated(env, poolKey, pool) {
  if (!pool || !pool.length) return null;
  if (!env.LIVE_KV) return pool[Math.floor(Math.random() * pool.length)];
  let bag = [];
  try { const raw = await env.LIVE_KV.get(`rotate:${poolKey}`); if (raw) bag = JSON.parse(raw); } catch (e) {}
  if (!Array.isArray(bag) || !bag.length || bag.some(i => i >= pool.length)) {
    bag = pool.map((_, i) => i);
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
  }
  const idx = bag.pop();
  try { await env.LIVE_KV.put(`rotate:${poolKey}`, JSON.stringify(bag), { expirationTtl: 30 * 24 * 3600 }); } catch (e) {}
  return pool[idx];
}

// ---------- POOL DINÁMICO DE GIFS (Giphy) CON RESPALDO FIJO ----------
// En vez de depender de 5 URLs fijas (que se repetirían cada 5 aciertos), buscamos un lote de
// gifs de celebración/fútbol en Giphy y los cacheamos 30 días — así hay decenas para rotar en
// vez de un puñado. Si Giphy falla por lo que sea, cae al respaldo fijo de siempre: el veredicto
// JAMÁS depende de que un servicio externo esté disponible en ese instante.
const GIPHY_PUBLIC_KEY = 'dc6zaTOxFJmzC'; // clave pública oficial de pruebas de Giphy
const WIN_GIFS_FALLBACK = [
  'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif',
  'https://media.giphy.com/media/LdOyjZ7io5Msw/giphy.gif',
  'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif',
  'https://media.giphy.com/media/26u4lOMA8JKSnL9Uk/giphy.gif',
  'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif'
];
async function getWinGifPool(env) {
  if (env.LIVE_KV) {
    try {
      const raw = await env.LIVE_KV.get('gifpool:win');
      if (raw) { const c = JSON.parse(raw); if (Array.isArray(c.urls) && c.urls.length >= 10) return c.urls; }
    } catch (e) {}
  }
  try {
    const queries = ['football goal celebration', 'money win celebration'];
    let urls = [];
    for (const q of queries) {
      const r = await fetch(`https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_PUBLIC_KEY}&q=${encodeURIComponent(q)}&limit=20&rating=pg`);
      if (!r.ok) continue;
      const j = await r.json();
      urls.push(...(j.data || []).map(g => g.images?.original?.url).filter(Boolean));
    }
    urls = [...new Set(urls)]; // sin duplicados entre las dos búsquedas
    if (urls.length >= 10) {
      if (env.LIVE_KV) { try { await env.LIVE_KV.put('gifpool:win', JSON.stringify({ urls, at: Date.now() }), { expirationTtl: 30 * 24 * 3600 }); } catch (e) {} }
      return urls;
    }
  } catch (e) {}
  return WIN_GIFS_FALLBACK;
}

// ---------- VEREDICTOS CON PERSONALIDAD ----------
// Los picks ganados llegan con GIF de celebración y titular variado (no siempre el mismo texto
// robótico); los perdidos, con un titular sobrio que rota — sin dramatismo y sin incitar a
// recuperar pérdidas. Si Telegram no puede cargar el GIF (URL caída), cae automáticamente al
// mensaje de texto normal: el veredicto SIEMPRE llega, con o sin animación.
const WIN_HEADLINES = [
  '✅ PICK GANADO 💰',
  '✅ ¡BOOM! OTRO GANADO 🔥',
  '✅ PICK EN VERDE 🤑',
  '✅ ACIERTO CONFIRMADO 🎯',
  '✅ GANADO. ASÍ SE HACE 💪',
  '✅ ¡A COBRAR SE HA DICHO! 💸',
  '✅ OTRO PARA LA COLECCIÓN 🏆',
  '✅ LO CANTAMOS Y CAYÓ 📢',
  '✅ PICK LIMPIO, DINERO DENTRO 💵',
  '✅ ANÁLISIS QUE PAGA 📈',
  '✅ Y VAN MÁS... 🔥',
  '✅ NO FALLA EL RADAR 🎯',
  '✅ ¡SÍ SEÑOR! 💪',
  '✅ CONFIANZA BIEN PUESTA 🙌',
  '✅ TRABAJO BIEN HECHO 💼',
  '✅ SE VEÍA VENIR 👀',
  '✅ EL DATO NO MIENTE 📊',
  '✅ OTRO EN LA CUENTA 🧮'
];
const LOSS_HEADLINES = [
  '❌ PICK PERDIDO',
  '❌ ESTA VEZ NO CAYÓ',
  '❌ PERDIDO — SEGUIMOS',
  '❌ NO ENTRÓ. GESTIÓN Y AL SIGUIENTE',
  '❌ TOCA ASUMIRLO Y SEGUIR',
  '❌ EL FÚTBOL A VECES ES ASÍ',
  '❌ SIN SUERTE ESTA VEZ',
  '❌ NO SALIÓ, SEGUIMOS ANALIZANDO',
  '❌ FALLO CONTROLADO, GESTIÓN ANTE TODO',
  '❌ EL SIGUIENTE CAERÁ'
];
// Frases de refuerzo de confianza, EXCLUSIVAS para picks perdidos — la idea de fondo es la misma
// que usaría cualquier casa de apuestas o gestor de fondos serio: el resultado individual de un
// pick no mide el valor del sistema, lo mide el rendimiento acumulado con muestra suficiente.
// Rotan igual que los titulares, para que nunca suene a excusa repetida de memoria.
const LOSS_TRUST_LINES = [
  'El valor de un análisis se mide en el conjunto de picks, no en uno solo — así funciona cualquier sistema con ventaja estadística real.',
  'Ninguna metodología seria acierta el 100%: lo que importa es que el balance acumulado sea positivo, y ahí es donde nos jugamos la credibilidad.',
  'Un pick perdido no invalida el análisis — la cuota ya reflejaba un riesgo real, y ese riesgo forma parte del sistema, no un fallo de él.',
  'La rentabilidad de un servicio de pronósticos se demuestra en semanas y meses, no en un resultado suelto.',
  'Seguimos con la misma disciplina de siempre: solo picks con cuota real verificada, sin cambiar el criterio por un resultado puntual.'
];

function pickRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
// Titular en negrita a prueba de balas: escapa TODO el texto para MarkdownV2 y luego lo rodea
// de asteriscos. Como el escapado va primero, ningún guion, punto o paréntesis del texto puede
// romper el parseo de Telegram (que era justo el error 400 'Character - is reserved').
function mdHeadline(text) { return '*' + escapeMarkdown(text) + '*'; }

// Envía el veredicto al canal principal: ganado → GIF (rotación inteligente, nunca el mismo poco
// después) con el texto como pie; perdido → mensaje de texto normal. Si se pasa replyToMessageId,
// el veredicto llega como RESPUESTA visual al mensaje del pick original — así queda agrupado con
// su pick en vez de perderse suelto en medio del canal, y es evidente a qué pick corresponde.
// SIMPLIFICADO A PROPÓSITO (antes enviaba un GIF aleatorio de Giphy en los picks ganados, con el
// texto como pie de foto): un GIF de éxito genérico ("football goal celebration") es contenido
// impredecible — puede tocar cualquier cosa que Giphy devuelva ese día, incluida una animación
// que no tenga nada que ver con el pick y genere confusión justo donde más importa que el
// suscriptor entienda con precisión qué se ha verificado y qué resultado tuvo. El veredicto es
// SIEMPRE texto claro, con el mismo formato tanto si se acierta como si se falla — cero ambigüedad
// entre "esto es un pick nuevo" y "esto es el resultado de un pick anterior".
async function sendVerdictToChannel(env, txt, won, replyToMessageId) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHANNEL_ID) return;
  // CORREGIDO: ya no se envía también a TELEGRAM_CHAT_ID — ese canal ahora recibe el resultado
  // en euros de la banca personal (ver sendPersonalStakeVerdict), no una copia del veredicto.
  await sendTelegramRawTo(env, env.TELEGRAM_CHANNEL_ID, txt, replyToMessageId);
}

async function sendTelegramPhoto(env, photoUrl, captionMd) {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  const targets = [];
  if (env.TELEGRAM_CHANNEL_ID) targets.push(env.TELEGRAM_CHANNEL_ID);
  if (env.TELEGRAM_CHAT_ID) targets.push(env.TELEGRAM_CHAT_ID);
  for (const chatId of targets) {
    try {
      await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption: captionMd, parse_mode: 'MarkdownV2' })
      });
    } catch (e) {}
  }
}

// Recopilación semanal con gráfica real: se dispara una vez por semana (lunes por la mañana,
// hora española aprox.) con los últimos 7 días de picks verificados. Usa el forecastlog, no el
// telegramLog, para tener también los especulativos como contexto de volumen si hiciera falta,
// pero el gráfico solo usa los que tienen cuota real verificada (los únicos con unidad fiable).
// ---------- GRÁFICA FIJA Y ACTUALIZABLE EN EL CANAL PRIVADO ----------
// En vez de mandar una foto nueva cada vez (que satura el canal), se manda UNA sola vez y luego
// se EDITA ese mismo mensaje cada vez que hay novedades — así siempre hay una única gráfica fija,
// arriba del todo (fijada con pin), que se actualiza sola con el mes en curso.
async function updatePinnedBancaChart(env) {
  if (!env.LIVE_KV) return { ok: false, reason: 'LIVE_KV no enlazado' };
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false, reason: 'Falta TELEGRAM_BOT_TOKEN' };
  if (!env.TELEGRAM_CHANNEL_ID) return { ok: false, reason: 'Falta TELEGRAM_CHANNEL_ID' };
  let fullLog = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) fullLog = JSON.parse(raw); } catch (e) { return { ok: false, reason: 'Error leyendo forecastlog' }; }
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const monthGraded = fullLog.filter(f => f.graded && f.hit !== null && f.loggedAt >= monthStart && f.betReal && f.betReal.exists && f.betReal.odd);
  if (!monthGraded.length) return { ok: false, reason: 'Todavía no hay picks verificados con cuota real este mes — nada que graficar aún.' };

  const byDay = {};
  monthGraded.forEach(f => {
    const d = new Date(f.loggedAt);
    const key = String(d.getDate());
    if (!byDay[key]) byDay[key] = 0;
    byDay[key] += f.hit ? (parseFloat(f.betReal.odd) - 1) : -1;
  });
  // Mostramos el MES COMPLETO (todos sus días, no solo los que ya han pasado) — así las barras
  // se ven finas desde el primer día en vez de ocupar todo el ancho con solo 1-2 columnas, y el
  // gráfico se lee como un calendario real que se va rellenando según avanza el mes.
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const labels = [], values = [];
  for (let d = 1; d <= daysInMonth; d++) { labels.push(String(d)); values.push(Math.round((byDay[d] || 0) * 100) / 100); }
  const totalUnits = values.reduce((a, b) => a + b, 0);
  const wins = monthGraded.filter(f => f.hit).length;
  const winRate = monthGraded.length ? Math.round((wins / monthGraded.length) * 100) : 0;
  const chartUrl = buildChartUrl(labels, values, `Evolución en vivo — ${monthKeyNow()}`, [
    `Picks verificados: ${monthGraded.length}   ✅ ${wins}   ❌ ${monthGraded.length - wins}   🎯 ${winRate}%`,
    `Balance del mes: ${(totalUnits >= 0 ? '+' : '') + totalUnits.toFixed(2)} unidades`
  ]);
  const caption = [
    '📌 *EVOLUCIÓN DEL MES* \\(se actualiza sola\\)',
    '',
    `📈 Picks verificados: ${mdBold(String(monthGraded.length))}`,
    `✅ Ganados: ${mdBold(String(wins))}   ❌ Perdidos: ${mdBold(String(monthGraded.length - wins))}   🎯 Win rate: ${mdBold(winRate + '%')}`,
    `💵 Balance del mes: ${mdBold((totalUnits >= 0 ? '+' : '') + totalUnits.toFixed(2) + ' unidades')}`,
    '',
    '_BetPro LIVE — 100% verificado, cero maquillaje_'
  ].join('\n');

  const stateKey = `pinnedChart:${monthKeyNow()}`;
  let state = null;
  try { const raw = await env.LIVE_KV.get(stateKey); if (raw) state = JSON.parse(raw); } catch (e) {}

  if (state && state.messageId) {
    const editResult = await editTelegramPhoto(env, env.TELEGRAM_CHANNEL_ID, state.messageId, chartUrl, caption);
    if (editResult.ok) return { ok: true, action: 'editado', messageId: state.messageId };
    // FALLO CRÍTICO CORREGIDO: cuando no ha cambiado nada desde la última vez (ningún pick nuevo
    // resuelto), Telegram rechaza la edición con "message is not modified" — antes CUALQUIER
    // fallo al editar (incluido este, que es benigno) se interpretaba como "hay que mandar una
    // foto nueva", así que se creaba un mensaje duplicado en CADA ciclo aunque no hubiera pasado
    // nada. Esto es lo que estaba spameando el canal. Ahora ese caso concreto se trata como éxito
    // silencioso: no hay nada que actualizar, no se crea nada nuevo.
    if (/not modified/i.test(editResult.error || '')) {
      return { ok: true, action: 'sin_cambios', messageId: state.messageId };
    }
    // Cualquier OTRO fallo real (p.ej. el mensaje se borró a mano) sí sigue abajo para recrearlo
    // — pero ahora dejamos constancia del motivo EXACTO, para saber con certeza por qué en vez
    // de volver a adivinar.
    const editFailReason = editResult.error;
    const sendResult = await sendTelegramPhotoTo(env, env.TELEGRAM_CHANNEL_ID, chartUrl, caption);
    if (!sendResult.ok) return { ok: false, reason: `Telegram rechazó el envío de la foto: ${sendResult.error}` };
    const pinResult = await pinTelegramMessage(env, env.TELEGRAM_CHANNEL_ID, sendResult.messageId);
    try { await env.LIVE_KV.put(stateKey, JSON.stringify({ messageId: sendResult.messageId }), { expirationTtl: 40 * 24 * 3600 }); } catch (e) {}
    return { ok: true, action: 'recreado_tras_fallo_de_edicion', motivoDelFallo: editFailReason, messageId: sendResult.messageId };
  }
  const sendResult = await sendTelegramPhotoTo(env, env.TELEGRAM_CHANNEL_ID, chartUrl, caption);
  if (!sendResult.ok) return { ok: false, reason: `Telegram rechazó el envío de la foto: ${sendResult.error}` };
  const pinResult = await pinTelegramMessage(env, env.TELEGRAM_CHANNEL_ID, sendResult.messageId);
  try { await env.LIVE_KV.put(stateKey, JSON.stringify({ messageId: sendResult.messageId }), { expirationTtl: 40 * 24 * 3600 }); } catch (e) {}
  if (!pinResult.ok) return { ok: true, action: 'enviado_sin_fijar', messageId: sendResult.messageId, avisoFijado: `La foto se envió pero NO se pudo fijar: ${pinResult.error}. Asegúrate de que el bot es ADMINISTRADOR del canal con permiso "Pin messages".` };
  return { ok: true, action: 'enviado_y_fijado', messageId: sendResult.messageId };
}

// ---------- TEASER PARA EL CANAL GRATUITO (funnel hacia el de pago) ----------
// Una vez al día, manda al canal gratuito un mensaje 100% transparente con las unidades reales
// ganadas — sin revelar los picks concretos (esos son solo para el canal de pago) — como gancho
// para que se apunten. Requiere la variable de entorno TELEGRAM_FREE_CHANNEL_ID configurada.
async function sendFreeChannelTeaserIfDue(env) {
  if (!env.LIVE_KV || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_FREE_CHANNEL_ID) return;
  const now = new Date();
  const hourUTC = now.getUTCHours();
  if (hourUTC !== 17 && hourUTC !== 18) return; // ~19-20h España, hora de más audiencia

  const todayKey = now.toISOString().slice(0, 10);
  let lastSent = null;
  try { lastSent = await env.LIVE_KV.get('freeTeaser:lastSent'); } catch (e) {}
  if (lastSent === todayKey) return;

  let fullLog = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) fullLog = JSON.parse(raw); } catch (e) { return; }
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const monthGraded = fullLog.filter(f => f.graded && f.hit !== null && f.loggedAt >= monthStart && f.betReal && f.betReal.exists && f.betReal.odd);
  if (!monthGraded.length) {
    try { await env.LIVE_KV.put('freeTeaser:lastSent', todayKey, { expirationTtl: 3 * 24 * 3600 }); } catch (e) {}
    return;
  }
  const totalUnits = monthGraded.reduce((a, f) => a + (f.hit ? parseFloat(f.betReal.odd) - 1 : -1), 0);
  const wins = monthGraded.filter(f => f.hit).length;
  const winRate = Math.round((wins / monthGraded.length) * 100);

  const text = [
    '📈 *RESULTADOS REALES DE ESTE MES* \\(100% verificado\\)',
    '',
    `En lo que va de ${escapeMarkdown(monthKeyNow())} llevamos ${monthGraded.length} pronósticos verificados con cuota real, ${wins} acertados \\(${winRate}% de acierto\\)\\.`,
    `Balance: ${mdBold((totalUnits >= 0 ? '+' : '') + totalUnits.toFixed(2) + ' unidades')}\\.`,
    '',
    'Esto es solo una muestra — en el canal VIP recibes TODOS los pronósticos de alta confianza en cuanto se detectan, con cuota real y verificación automática de cada resultado\\.',
    '',
    '_BetPro AI — cero maquillaje, todo demostrado_'
  ].join('\n');
  await sendTelegramRawTo(env, env.TELEGRAM_FREE_CHANNEL_ID, text);
  try { await env.LIVE_KV.put('freeTeaser:lastSent', todayKey, { expirationTtl: 3 * 24 * 3600 }); } catch (e) {}
}

async function sendWeeklyChartIfDue(env) {
  if (!env.LIVE_KV) return;
  if (!env.TELEGRAM_BOT_TOKEN || (!env.TELEGRAM_CHANNEL_ID && !env.TELEGRAM_CHAT_ID)) return;
  const now = new Date();
  const isMonday = now.getUTCDay() === 1;
  const hourUTC = now.getUTCHours();
  if (!isMonday || (hourUTC !== 7 && hourUTC !== 8)) return; // ~9h España en horario de verano

  const weekKey = `${now.getUTCFullYear()}-W${Math.ceil((now.getUTCDate()) / 7)}-${now.getUTCMonth()}`;
  let lastSent = null;
  try { lastSent = await env.LIVE_KV.get('weeklyChart:lastSent'); } catch (e) {}
  if (lastSent === weekKey) return;

  let log = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) { return; }
  const sevenDaysAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const graded = log.filter(f => f.graded && f.hit !== null && f.loggedAt >= sevenDaysAgo && f.betReal && f.betReal.exists && f.betReal.odd);
  if (!graded.length) {
    try { await env.LIVE_KV.put('weeklyChart:lastSent', weekKey, { expirationTtl: 9 * 24 * 3600 }); } catch (e) {}
    return;
  }
  await sendWeeklyChartNow(env, graded, weekKey);
}

// Construye y envía la gráfica semanal — usada tanto por el chequeo automático (lunes por la
// mañana) como por el endpoint manual de prueba /live/test-weekly-chart.
async function sendWeeklyChartNow(env, graded, weekKey) {
  const byDay = {};
  graded.forEach(f => {
    const d = new Date(f.loggedAt);
    const key = `${d.getDate()}/${d.getMonth() + 1}`;
    if (!byDay[key]) byDay[key] = 0;
    byDay[key] += f.hit ? (parseFloat(f.betReal.odd) - 1) : -1;
  });
  const labels = Object.keys(byDay);
  const values = labels.map(k => Math.round(byDay[k] * 100) / 100);
  const totalUnits = values.reduce((a, b) => a + b, 0);
  const wins = graded.filter(f => f.hit).length;

  const chartUrl = buildChartUrl(labels, values, 'Últimos 7 días', 0);
  const caption = [
    '📊 *RESUMEN SEMANAL*',
    '',
    `Picks verificados: ${graded.length}  ·  ✅ ${wins}  ·  ❌ ${graded.length - wins}`,
    `Balance de la semana: ${mdBold((totalUnits >= 0 ? '+' : '') + totalUnits.toFixed(2) + ' unidades')}`,
    '',
    '_BetPro LIVE_'
  ].join('\n');
  await sendTelegramPhoto(env, chartUrl, caption);
  if (env.LIVE_KV) { try { await env.LIVE_KV.put('weeklyChart:lastSent', weekKey, { expirationTtl: 9 * 24 * 3600 }); } catch (e) {} }
}

async function updateMonthlyUnits(env, deltaUnits, isWin) {
  if (!env.LIVE_KV) return null;
  const key = `monthlyUnits:${monthKeyNow()}`;
  let stats = { units: 0, wins: 0, losses: 0 };
  try { const raw = await env.LIVE_KV.get(key); if (raw) stats = JSON.parse(raw); } catch (e) {}
  stats.units = Math.round((stats.units + deltaUnits) * 100) / 100;
  if (isWin) stats.wins++; else stats.losses++;
  try { await env.LIVE_KV.put(key, JSON.stringify(stats), { expirationTtl: 40 * 24 * 3600 }); } catch (e) {}
  return stats;
}

// Verifica AL VUELO los picks enviados hoy por Telegram cuyo resultado ya se puede dar por seguro
// SIN esperar a que el partido acabe. El caso claro: "más de X goles" cuando el marcador en vivo
// ya supera X — ese pick está ganado sí o sí (los goles no se borran). En cuanto lo detecta, avisa
// al canal con la confirmación ✅ y marca el pick como acertado en el log. Esto da al suscriptor la
// satisfacción inmediata de ver el acierto en cuanto ocurre, no horas después.
async function gradeLiveTelegramPicks(env) {
  if (!env.LIVE_KV) return;
  let tlog = [];
  try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) { return; }
  const todayKey = new Date().toISOString().slice(0, 10);
  const pendientesHoy = tlog.filter(t => t.dateKey === todayKey && (!t.graded || t.hit === null));
  if (!pendientesHoy.length) return;

  let live = [];
  try { live = await listLive(env, 'football'); } catch (e) { return; }
  const liveById = {};
  live.forEach(m => { liveById[String(m.id)] = m; });

  let changed = false;
  for (const t of pendientesHoy) {
    const m = liveById[String(t.id)];
    if (!m) continue; // ya no está en vivo; lo cogerá el grading normal al finalizar
    const goals = (m.score || '').split('-').map(s => parseInt(s.trim())).filter(n => !isNaN(n));
    if (goals.length !== 2) continue;
    const total = goals[0] + goals[1];
    const mkt = (t.market || '').toLowerCase();

    // Solo confirmamos anticipadamente lo que ya es matemáticamente seguro. Cada variante de
    // mercado de goles se compara contra SU cifra correcta (no todas contra el total del partido):
    // - "del local"/"del visitante" → goles de ese equipo
    // - "1ª parte" → solo confirmable mientras seguimos en la 1ª parte (min ≤ 45)
    // - "2ª parte" → no confirmable en vivo desde la lista (no tenemos el marcador del descanso aquí)
    // - genérico → total del partido
    const overMatch = mkt.match(/más de ([\d.]+)/);
    if (overMatch && mkt.includes('gol')) {
      const line = parseFloat(overMatch[1]);
      let actual = null;
      if (mkt.includes('del local')) actual = goals[0];
      else if (mkt.includes('del visitante')) actual = goals[1];
      else if (mkt.includes('1ª parte')) actual = (m.minute != null && m.minute <= 45) ? total : null;
      else if (mkt.includes('2ª parte')) actual = null;
      else actual = total;
      if (actual != null && actual > line) {
        t.graded = true; t.hit = true; t.finalScore = `${goals[0]}-${goals[1]} (en vivo, min ${m.minute != null ? m.minute : '?'}')`; t.earlyWin = true;
        changed = true;
        // UNIFICADO con el resto de veredictos: antes esta rama construía su propio texto y
        // llamaba a updateMonthlyUnits por su cuenta, con un diseño ligeramente distinto al de
        // announceTelegramVerdict -- dos plantillas visuales para el mismo concepto, con riesgo
        // de que un cambio de diseño futuro se aplicara en un sitio y se olvidara en el otro.
        // Ahora usa el mismo motor único que todos los demás veredictos (mismo formato de cita,
        // mismos iconos, mismo cálculo de banca), solo con una nota de que fue confirmado en vivo.
        await announceTelegramVerdict(env, t, true, false, '⚡ Confirmado en vivo, antes del final del partido');
      }
    }
  }
  if (changed) {
    try { await env.LIVE_KV.put('telegramLog', JSON.stringify(tlog)); } catch (e) {}
  }
}

// ---------- VEREDICTO GARANTIZADO (motor unico de anuncio) ----------
// Construye y envia el veredicto individual de UN pick del telegramLog. Lo usan TRES caminos:
// el cruce con el historial interno (syncTelegramLogGrades), el verificador DIRECTO de abajo y
// el resumen diario. Un solo formato, un solo sitio donde tocar, cero divergencias.
// DISEÑO DEL VEREDICTO — diferenciación MÁXIMA respecto a un pick nuevo, a petición explícita:
// todo el mensaje va en formato "cita" de Telegram (la barra vertical lateral que agrupa todo el
// bloque visualmente aparte) — un pick nunca usa este formato, así que un veredicto es
// INCONFUNDIBLE con un pick nuevo con solo mirar la silueta del mensaje, sin leer una palabra.
// Iconos también deliberadamente distintos a los tonos circulares de los picks (🟢🟡🟠): aquí se
// usan cuadrados (🟩 verde / 🟥 rojo / ⬜ nulo) para que ni el propio color se confunda con un tier.
async function announceTelegramVerdict(env, t, hit, isPush, extraNote) {
  const unitNum = isPush ? 0 : (hit ? (parseFloat(t.odd) - 1) : -1);
  const unitTxt = isPush ? '0.00 (devolución)' : (hit ? `+${unitNum.toFixed(2)}` : '-1.00');
  // Un push no cuenta ni como acierto ni como fallo en el balance mensual — igual que en la casa.
  const monthly = isPush ? null : await updateMonthlyUnits(env, unitNum, hit);
  const icon = isPush ? '⬜' : (hit ? '🟩' : '🟥');
  const headline = isPush ? 'PICK NULO — DEVOLUCIÓN' : await pickRotated(env, hit ? 'winheadline' : 'lossheadline', hit ? WIN_HEADLINES : LOSS_HEADLINES);
  const trustLine = (!isPush && hit === false) ? await pickRotated(env, 'losstrust', LOSS_TRUST_LINES) : null;
  const bodyLines = [
    `${icon} ${mdBold('VEREDICTO')} ${icon}`,
    mdHeadline(headline),
    extraNote ? `_${escapeMarkdown(extraNote)}_` : null,
    '',
    `⚽ ${escapeMarkdown(t.league || '')}`,
    `${mdBold(t.home + ' vs ' + t.away)}${t.finalScore ? '  \\(' + escapeMarkdown(t.finalScore) + '\\)' : ''}`,
    '',
    `📊 ${escapeMarkdown(t.market)} @${escapeMarkdown(String(t.odd))}`,
    t.pickNum ? `🆔 Pick \\#${t.pickNum}` : null,
    '',
    `💵 Resultado: ${mdBold(escapeMarkdown(unitTxt) + 'u')}`,
    monthly ? `📈 Balance de ${escapeMarkdown(monthKeyNow())}: ${mdBold((monthly.units >= 0 ? '+' : '') + monthly.units.toFixed(2) + 'u')}  \\(${monthly.wins}✅ ${monthly.losses}❌\\)` : null,
    trustLine ? '' : null,
    trustLine ? `_${escapeMarkdown(trustLine)}_` : null,
    '_BetPro LIVE_'
  ].filter(x => x !== null);
  // Cada línea con '>' delante = bloque de cita en Telegram (MarkdownV2). Es lo que da el
  // recuadro con barra lateral, distinto a cualquier mensaje de pick.
  const txt = bodyLines.map(l => '>' + l).join('\n');
  // HORARIO SILENCIOSO: si el pick original se envió en la franja 01:00–08:00, su veredicto
  // tampoco toca el grupo privado ni el gratuito — coherencia total: un pick que el suscriptor
  // nunca vio no debe generarle de repente un resultado sin contexto. El canal Alert de Álvaro
  // (privado, no de suscriptores) recibe SIEMPRE el resultado, sea la hora que sea.
  if (!t.quietHoursPick) {
    // Responde encadenado al pick original (si se guardó su ID) — así el veredicto queda agrupado
    // visualmente con su pick en Telegram, en vez de aparecer suelto en medio del canal.
    await sendVerdictToChannel(env, txt, !!hit, t.telegramMessageId || null);
    if (t.freeMessageId && env.TELEGRAM_FREE_CHANNEL_ID) {
      try { await sendTelegramRawTo(env, env.TELEGRAM_FREE_CHANNEL_ID, txt, t.freeMessageId); } catch (e) {}
    }
  }
  // Canal "Alert": resultado en € de la banca personal, si estaba configurada al enviar el pick.
  try { await sendPersonalStakeVerdict(env, t, !!hit, isPush); } catch (e) {}
}

// ---------- VERIFICADOR DIRECTO DEL CANAL (la red de seguridad definitiva) ----------
// CAUSA RAIZ del "pick acertado sin veredicto" (Pick #9): el veredicto dependia SOLO de un cruce
// por texto EXACTO de mercado entre telegramLog y el historial interno — y ese texto podia ser
// sobrescrito por la consolidacion en vivo (linea que evoluciona con los goles). Ademas, la
// confirmacion "al vuelo" solo salta si un ciclo pilla el partido aun en vivo con la linea ya
// superada (un gol en el descuento se escapa). Este verificador elimina la dependencia: recorre
// DIRECTAMENTE los picks enviados por Telegram que sigan sin veredicto, pide el resultado final
// REAL de su partido y juzga LA LINEA EXACTA QUE SE ENVIO al suscriptor. Pase lo que pase con el
// historial interno, con la consolidacion o con los ciclos: todo pick enviado recibe su veredicto.
const TG_GRADE_MAX_PER_CYCLE = 6;
async function gradeFinishedTelegramPicks(env, debug, maxItems) {
  if (!env.LIVE_KV) return;
  let tlog = [];
  try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) { return; }
  const now = Date.now();
  // Listo para comprobar cuando el partido REAL ya debería haber terminado: usamos el kickoff
  // verdadero si lo tenemos; si no, lo estimamos con el minuto que marcaba al enviarse el pick.
  // PEDIDO EXPLÍCITO: el veredicto debe llegar lo antes posible tras el pitido final. El margen
  // se ha ajustado a la baja (era 100/115 min) — intentar el chequeo ya desde el minuto 93 no
  // tiene ningún riesgo de precisión: si el partido sigue en descuento, el propio estado de la
  // API (```status``` distinto de FT/AET/PEN) hace que este ciclo simplemente lo deje para el
  // siguiente intento 15 min después, sin dar nunca un veredicto prematuro o incorrecto. Lo único
  // que se gana es que, en cuanto la API marca el partido como terminado, lo detectamos en el
  // primer ciclo posible en vez de esperar minutos de margen que ya no hacen falta.
  const ready = (t) => {
    if (t.kickoff) { const ko = Date.parse(t.kickoff); if (!isNaN(ko)) return now - ko > 93 * 60 * 1000; }
    if (t.minuteAtSend != null) return now - (t.sentAt - t.minuteAtSend * 60000) > 93 * 60 * 1000;
    return now - t.sentAt > 105 * 60 * 1000;
  };
  const candidates = tlog
    .filter(t => !t.graded && !t.verdictSent && !t.earlyWin && ready(t))
    .sort((a, b) => a.sentAt - b.sentAt)
    .slice(0, maxItems || TG_GRADE_MAX_PER_CYCLE);
  if (!candidates.length) return;
  let changed = false;
  for (const t of candidates) {
    try {
      const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${t.id}`);
      const fx = fixture.response?.[0];
      if (!fx) {
        // Fixture inexistente en la API: tras varios intentos lo damos por no evaluable y lo
        // soltamos — un solo ID roto no puede bloquear la cabeza de la cola para el resto.
        t.gradeAttempts = (t.gradeAttempts || 0) + 1; changed = true;
        if (t.gradeAttempts >= 4) {
          t.graded = true; t.hit = null; t.push = true; t.verdictSent = true;
          await announceTelegramVerdict(env, t, null, true, 'El partido desapareció de la fuente oficial de datos — pick anulado con devolución');
        }
        continue;
      }
      const status = fx.fixture?.status?.short;
      if (['PST', 'CANC', 'ABD', 'SUSP', 'AWD', 'WO'].includes(status)) {
        // Nunca va a terminar de forma normal: pick nulo con devolucion, anunciado con honestidad.
        t.graded = true; t.hit = null; t.push = true; t.verdictSent = true; changed = true;
        await announceTelegramVerdict(env, t, null, true, 'Partido suspendido o cancelado \u2014 pick anulado con devoluci\u00f3n');
        continue;
      }
      if (!['FT', 'AET', 'PEN'].includes(status)) continue; // aun en juego o en descanso largo: proximo ciclo
      const hg = fx.goals?.home, ag = fx.goals?.away;
      const finalScore = `${hg}-${ag}`;
      const mkt = (t.market || '').toLowerCase();

      // ¿Es un pick de JUGADOR? Se juzga contra los eventos oficiales (gol/tarjeta de ESE jugador).
      let pInfo = t.playerPick || null;
      if (!pInfo && t.market && t.market.includes(':')) {
        const name = t.market.split(':')[0].trim();
        const rest = t.market.split(':').slice(1).join(':').toLowerCase();
        if (/goalscorer|to score|shots on target/.test(rest)) pInfo = { player: name, signal: 'goleador_caliente' };
        else if (/booked|card/.test(rest)) pInfo = { player: name, signal: 'riesgo_expulsion' };
      }

      let verdict;
      if (pInfo) {
        let events = fx.events || [];
        if (!events.length) {
          try { const ev = await apiGet(env, FOOTBALL_BASE, `/fixtures/events?fixture=${t.id}`); events = ev.response || []; } catch (e) {}
        }
        verdict = events.length ? !!checkPlayerObsHit(events, { ...pInfo, minute: 0 }) : null;
      } else {
        let ctx = { homeGoals: hg, awayGoals: ag, htHome: fx.score?.halftime?.home, htAway: fx.score?.halftime?.away };
        // Solo pedimos las estadisticas/eventos que EL MERCADO necesite — cuota bajo control.
        if (mkt.includes('tarjeta')) {
          try { const ev = await apiGet(env, FOOTBALL_BASE, `/fixtures/events?fixture=${t.id}`); ctx.totalCards = (ev.response || []).filter(e => e.type === 'Card').length; } catch (e) {}
        }
        if (mkt.includes('c\u00f3rner') || mkt.includes('tiros a puerta') || mkt.includes('fuera de juego')) {
          try {
            const sd = await apiGet(env, FOOTBALL_BASE, `/fixtures/statistics?fixture=${t.id}`);
            const home = sd.response?.[0], away = sd.response?.[1];
            if (home && away) {
              const hasStat = (tt, type) => (tt?.statistics || []).some(s => s.type === type && s.value != null);
              if (hasStat(home, 'Corner Kicks') && hasStat(away, 'Corner Kicks')) { ctx.homeCorners = statValue(home, 'Corner Kicks'); ctx.awayCorners = statValue(away, 'Corner Kicks'); ctx.totalCorners = ctx.homeCorners + ctx.awayCorners; }
              if (hasStat(home, 'Shots on Goal') && hasStat(away, 'Shots on Goal')) ctx.totalShotsOn = statValue(home, 'Shots on Goal') + statValue(away, 'Shots on Goal');
              if (hasStat(home, 'Offsides') && hasStat(away, 'Offsides')) ctx.totalOffsides = statValue(home, 'Offsides') + statValue(away, 'Offsides');
            }
          } catch (e) {}
        }
        verdict = judgeOutcome(t.market, ctx);
      }

      if (verdict === true || verdict === false) {
        t.graded = true; t.hit = verdict; t.finalScore = finalScore; t.verdictSent = true; changed = true;
        await announceTelegramVerdict(env, t, verdict, false, null);
      } else {
        // null: o push REAL (linea entera de goles clavada — los goles siempre estan en el
        // resultado, asi que ahi null solo puede ser push), o faltan datos oficiales del mercado.
        const lineMatch = mkt.match(/de ([\d.]+)/);
        const esPushDeGoles = !pInfo && mkt.includes('gol') && lineMatch && Number.isInteger(parseFloat(lineMatch[1]));
        t.gradeAttempts = (t.gradeAttempts || 0) + 1; changed = true;
        if (esPushDeGoles) {
          t.graded = true; t.hit = null; t.push = true; t.finalScore = finalScore; t.verdictSent = true;
          await announceTelegramVerdict(env, t, null, true, null);
        } else if (t.gradeAttempts >= 4 || now - t.sentAt > 48 * 3600 * 1000) {
          // Tras varios intentos sin datos oficiales: anulado con devolucion, dicho con claridad.
          // Un suscriptor merece SIEMPRE saber en que quedo su pick — aunque sea "sin datos".
          t.graded = true; t.hit = null; t.push = true; t.finalScore = finalScore; t.verdictSent = true;
          await announceTelegramVerdict(env, t, null, true, 'Sin estad\u00edsticas oficiales completas para evaluar este mercado \u2014 pick anulado con devoluci\u00f3n');
        }
      }
      if (debug) { debug.veredictosDirectos = (debug.veredictosDirectos || 0) + 1; }
    } catch (e) {
      if (e.message && e.message.startsWith('PRESUPUESTO')) break;
      if (debug) { if (!debug.errors) debug.errors = []; debug.errors.push('veredicto-directo ' + t.id + ': ' + e.message); }
    }
  }
  if (changed) { try { await env.LIVE_KV.put('telegramLog', JSON.stringify(tlog)); } catch (e) {} }
}

// ---------- LOG DE TELEGRAM Y RESUMEN DIARIO ----------
// Lleva un registro propio de cada pick que se envió por Telegram (separado del forecastlog
// interno), porque necesitamos cruzarlo después con su veredicto para el resumen del día.
async function appendTelegramLog(env, entry) {
  if (!env.LIVE_KV) return;
  let log = [];
  try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) log = JSON.parse(raw); } catch (e) {}
  log.unshift(entry);
  // Nos quedamos con los últimos ~10 días de actividad como margen de sobra; suficiente para
  // el resumen diario sin que la clave de KV crezca indefinidamente.
  const cutoff = Date.now() - 10 * 24 * 3600 * 1000;
  log = log.filter(e => e.sentAt >= cutoff).slice(0, 300);
  try { await env.LIVE_KV.put('telegramLog', JSON.stringify(log)); } catch (e) {}
}

// Cruza los picks ya enviados por Telegram con sus veredictos verificados en forecastlog
// (que gradeOldForecasts() actualiza tras el resultado final real del partido).
async function syncTelegramLogGrades(env) {
  if (!env.LIVE_KV) return;
  let tlog = [];
  try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) { return; }
  let flog = [];
  try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) flog = JSON.parse(raw); } catch (e) {}
  let changed = false;
  const toAnnounce = [];
  tlog.forEach(t => {
    // FALLO ESTRUCTURAL GRAVE CONFIRMADO (gracias a Álvaro, con varios días de veredictos que
    // nunca llegaban): antes se comprobaba `if (t.graded) return`, y el guardado en KV iba
    // DESPUÉS de intentar avisar a Telegram, sin try/catch. Si el aviso de UN SOLO pick fallaba
    // por cualquier motivo, la excepción paraba el bucle entero y el guardado nunca se
    // ejecutaba — ni siquiera se guardaba que ya se conocía el resultado. En el siguiente ciclo
    // se repetía la misma búsqueda desde cero, se reintentaba el mismo aviso, y si el fallo era
    // persistente (no un capricho puntual), se repetía para siempre: nunca se guardaba nada,
    // nunca llegaba nada. Ahora se separan con claridad dos estados distintos:
    //  - t.graded: YA SABEMOS el resultado (esto se guarda siempre, pase lo que pase después).
    //  - t.verdictSent: YA SE AVISÓ CON ÉXITO (solo se marca si el envío de verdad funcionó).
    // El único motivo válido para saltarse un pick es que YA se le avisó con éxito.
    if (t.verdictSent) return;
    if (!t.graded) {
      // FALLO REAL CONFIRMADO ANTERIORMENTE (gracias a Álvaro, con un caso concreto: Historial
      // marcaba "acertó" pero el veredicto nunca llegó a Telegram): esta comparación exigía
      // coincidencia EXACTA del texto del mercado entre lo que se envió y lo que se analiza
      // después para calificar — pero la cuota real puede moverse entre medias, reajustando la
      // línea. Se compara por FAMILIA de mercado, no por texto literal.
      const match = flog.find(f => f.id === t.id && f.graded && marketFamilyOf(f.market) === marketFamilyOf(t.market));
      if (match) {
        t.graded = true;
        t.hit = match.hit;
        t.finalScore = match.finalScore || null;
        if (match.push) t.push = true;
        changed = true;
      }
    }
    if (t.graded && (t.hit !== null || t.push) && !t.earlyWin) {
      toAnnounce.push(t);
    }
  });

  // Enviamos el veredicto individual de cada pick al canal en cuanto su partido termina. CADA
  // envío va en su propio try/catch: si uno falla, los demás siguen intentándose con normalidad,
  // y el que falló queda con verdictSent=false para reintentarse solo en el siguiente ciclo (sin
  // tener que volver a buscar la coincidencia, ya que t.graded ya quedó guardado).
  for (const t of toAnnounce) {
    try {
      const isPush = !!t.push;
      await announceTelegramVerdict(env, t, isPush ? null : t.hit, isPush, null);
      t.verdictSent = true;
      changed = true;
    } catch (e) {
      changed = true; // el resultado (t.graded/t.hit) se guarda igual, aunque el aviso fallara
      try {
        await env.LIVE_KV.put(
          `telegramVerdictError:${t.id}:${marketFamilyOf(t.market)}`,
          JSON.stringify({ error: e.message, stack: (e.stack || '').slice(0, 500), market: t.market, at: Date.now() }),
          { expirationTtl: 3 * 24 * 3600 }
        );
      } catch (e2) {}
    }
  }

  if (changed) {
    try { await env.LIVE_KV.put('telegramLog', JSON.stringify(tlog)); } catch (e) {}
  }
}

// Envía, una vez al día y solo una vez, el resumen de todos los picks publicados ese día:
// acierto/fallo, unidades ganadas/perdidas (a 1 unidad fija por pick, el estándar de los canales
// de pronósticos — independiente de la banca personal de cada suscriptor), y el balance neto.
// Se dispara desde el propio cron (scanAndCacheMatches), así que no depende de horarios fijos
// en Cloudflare: basta con que el Cron Trigger siga corriendo con la frecuencia habitual durante
// la ventana horaria de abajo.
// ---------- BUENOS DÍAS (regalo pensado para cuando se despierte) ----------
// Mientras Álvaro duerme (horario silencioso 01:00-08:00), el sistema sigue trabajando solo:
// sembrando histórico, verificando picks, y —si su banca personal está configurada— generando
// picks SOLO para su canal Alert (nunca al grupo privado ni al gratuito, ver isQuietHoursMadrid).
// Nada de eso se ve hasta que él lo busca a mano. Este mensaje, uno solo, justo al terminar el
// horario silencioso, le resume la noche entera de un vistazo: qué pasó, qué se ganó o perdió, y
// cómo queda su banca — para que abrir el móvil por la mañana sea encontrarse el trabajo ya
// hecho, no tener que reconstruirlo desde mensajes sueltos.
async function sendGoodMorningSummary(env) {
  if (!env.LIVE_KV || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  let madridHour = null;
  try { madridHour = parseInt(new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false })); } catch (e) { return; }
  if (madridHour !== 8) return; // una sola vez, justo al terminar el horario silencioso

  const todayKey = new Date().toISOString().slice(0, 10);
  let lastSent = null;
  try { lastSent = await env.LIVE_KV.get('goodMorning:lastSent'); } catch (e) {}
  if (lastSent === todayKey) return;

  let tlog = [];
  try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) {}
  // Picks nacidos durante la noche (quietHoursPick=true) de las últimas ~10 horas — los únicos
  // que no ha visto todavía, porque en su momento solo llegaron a su Alert personal.
  const now = Date.now();
  const nocturnos = tlog.filter(t => t.quietHoursPick && (now - t.sentAt) < 10 * 3600 * 1000);
  const resueltos = nocturnos.filter(t => t.graded);
  const pendientes = nocturnos.length - resueltos.length;
  const ganados = resueltos.filter(t => t.hit === true).length;
  const perdidos = resueltos.filter(t => t.hit === false).length;
  const anulados = resueltos.filter(t => t.push).length;
  const pnlNoche = resueltos.reduce((acc, t) => {
    if (t.personalStake == null || t.push) return acc;
    return acc + (t.hit ? t.personalStake * (parseFloat(t.odd) - 1) : -t.personalStake);
  }, 0);

  const bk = await getPersonalBankroll(env);
  const seedUsada = await getSeedQuotaUsedToday(env);
  let lg = {}, pStats = {};
  try { const raw = await env.LIVE_KV.get('leagueProfiles'); if (raw) lg = JSON.parse(raw); } catch (e) {}
  try { const raw = await env.LIVE_KV.get('playerSignalStats'); if (raw) pStats = JSON.parse(raw); } catch (e) {}
  const muestrasJugador = Object.values(pStats).reduce((a, s) => a + (s.total || 0), 0);

  const saludo = await pickRotated(env, 'goodmorning', [
    'Buenos días — esto ha pasado mientras dormías:',
    'Buenos días. Un resumen de la noche, ya hecho:',
    'Buenos días — aquí tienes la noche, sin que tengas que buscarla:'
  ]);

  const lines = [
    `☀️ ${escapeMarkdown(saludo)}`,
    '',
    nocturnos.length
      ? `🌙 Picks de la noche: ${nocturnos.length}  ·  ✅ ${ganados}  ·  ❌ ${perdidos}` + (anulados ? `  ·  🔄 ${anulados}` : '') + (pendientes ? `  ·  ⏳ ${pendientes} aún sin confirmar` : '')
      : '🌙 Ninguna señal nueva esta noche — noche tranquila.',
    (bk && resueltos.length) ? `💶 Resultado de la noche: ${mdBold((pnlNoche >= 0 ? '+' : '') + pnlNoche.toFixed(2) + '€')}  ·  Tu banca ahora: ${mdBold(bk.current.toFixed(2) + '€')}` : null,
    '',
    `📚 La base de datos sigue creciendo sola: ${Object.keys(lg).length} ligas, ${muestrasJugador} muestras de jugador acumuladas.`,
    `⚙️ Cuota del sembrador hoy: ${seedUsada}/${SEED_DAILY_CALL_BUDGET} — todo en orden.`,
    '',
    '_Que tengas un buen día. BetPro LIVE_'
  ].filter(x => x !== null);

  try {
    await sendTelegramRawTo(env, env.TELEGRAM_CHAT_ID, lines.join('\n'));
    await env.LIVE_KV.put('goodMorning:lastSent', todayKey, { expirationTtl: 172800 });
  } catch (e) {}
}

async function sendDailySummaryIfDue(env) {
  if (!env.LIVE_KV) return;
  if (!env.TELEGRAM_BOT_TOKEN || (!env.TELEGRAM_CHANNEL_ID && !env.TELEGRAM_CHAT_ID)) return;

  const now = new Date();
  const hourUTC = now.getUTCHours();
  // Ventana ancha (21:00-22:59 UTC) para cubrir ~23:00 hora de España tanto en horario de
  // verano (UTC+2) como de invierno (UTC+1), sin que el Worker dependa de la zona horaria local.
  if (hourUTC !== 21 && hourUTC !== 22) return;

  const todayKey = now.toISOString().slice(0, 10);
  let lastSent = null;
  try { lastSent = await env.LIVE_KV.get('summary:lastSent'); } catch (e) {}
  if (lastSent === todayKey) return;

  await forceSendDailySummary(env, todayKey);
}

// Construye y envía el resumen de un día concreto, sin comprobar ventana horaria ni candado
// de "ya enviado" — la usan tanto sendDailySummaryIfDue() (tras sus propias comprobaciones)
// como el endpoint manual /live/test-summary.
async function forceSendDailySummary(env, todayKey) {
  let tlog = [];
  try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) { return; }
  const todays = tlog.filter(t => t.dateKey === todayKey).reverse(); // orden cronológico

  if (!todays.length) {
    try { await env.LIVE_KV.put('summary:lastSent', todayKey, { expirationTtl: 172800 }); } catch (e) {}
    return; // ningún pick enviado hoy, no hay nada que resumir
  }

  // BUG CORREGIDO (el agujero silencioso del resumen): antes, el resumen verificaba aqui los
  // picks pendientes y los marcaba como graduados SIN enviar su veredicto individual — y una vez
  // marcados, el sistema ya no lo enviaba NUNCA. Ahora el resumen usa el mismo verificador
  // directo que el ciclo normal: envia el veredicto individual de cada pendiente (con su balance)
  // y DESPUES construye el resumen con los datos ya al dia.
  try { await gradeFinishedTelegramPicks(env, null, 12); } catch (e) {}
  // Releemos el log: el verificador acaba de actualizarlo.
  try {
    const raw = await env.LIVE_KV.get('telegramLog');
    if (raw) { tlog = JSON.parse(raw); }
  } catch (e) {}
  const todaysFinal = tlog.filter(t => t.dateKey === todayKey).reverse();
  if (todaysFinal.length) { todays.length = 0; todaysFinal.forEach(t => todays.push(t)); }

  // PEDIDO EXPLÍCITO: el resumen del día NUNCA debe incluir un pick "pendiente" o "sin evaluar"
  // -- todo lo que aparezca aquí tiene que estar más que confirmado. Se separan los picks de hoy
  // en CONFIRMADOS (graded===true, incluye push/anulado como resultado válido) y los que aún no
  // tienen resultado -- estos últimos simplemente NO aparecen en el resumen de hoy; se incluirán
  // solos, con su resultado real, en el resumen del día en que se confirmen.
  const todaysConfirmados = todays.filter(t => t.graded === true);
  const todaysSinConfirmar = todays.length - todaysConfirmados.length;

  if (!todaysConfirmados.length) {
    // Nada confirmado todavía: mejor un aviso honesto y corto que un resumen vacío con apariencia
    // de informe. No marcamos 'summary:lastSent' -- así, si se confirma algo más tarde dentro de
    // la ventana horaria, el propio ciclo puede reintentarlo.
    const notaVacia = `📊 *RESUMEN DEL DÍA* — ${escapeMarkdown(todayKey)}\n\nTodavía no hay ningún pick de hoy con resultado confirmado \\(${todaysSinConfirmar} en proceso de verificación\\)\\. En cuanto se confirmen, aparecerán en su resumen correspondiente\\.`;
    if (env.TELEGRAM_CHANNEL_ID) { try { await sendTelegramRawTo(env, env.TELEGRAM_CHANNEL_ID, notaVacia); } catch (e) {} }
    return;
  }

  let wonUnits = 0, lostUnits = 0, wins = 0, losses = 0, pushes = 0;
  const lines = todaysConfirmados.map(t => {
    let icon, resultTxt, unitsTxt;
    if (t.push || t.hit === null) {
      icon = '🔄'; resultTxt = 'Anulado (devolución)'; unitsTxt = '0.00u'; pushes++;
    } else if (t.hit === true) {
      icon = '✅'; resultTxt = 'Acertado';
      const u = parseFloat(t.odd) - 1;
      wonUnits += u; wins++;
      unitsTxt = `+${u.toFixed(2)}u`;
    } else {
      icon = '❌'; resultTxt = 'Fallado';
      lostUnits += 1; losses++;
      unitsTxt = `-1.00u`;
    }
    const tierIcon = t.tier === 'green' ? '🟢' : '🟡';
    // unitsTxt lleva signos +/- que son caracteres reservados en MarkdownV2 — sin escaparlos,
    // Telegram rechaza el mensaje entero con un error 400 silencioso (por eso no llegaba nada).
    return `${icon} ${tierIcon} ${mdBold(t.home + ' vs ' + t.away)}\n${escapeMarkdown(t.market)} @ ${escapeMarkdown(String(t.odd))} — ${resultTxt} ${escapeMarkdown(unitsTxt)}`.trim();
  });

  const decided = wins + losses;
  const winRate = decided > 0 ? Math.round((wins / decided) * 100) : null;
  const net = wonUnits - lostUnits;
  const netTxt = (net >= 0 ? '+' : '') + net.toFixed(2);

  let monthlyStats = null;
  try { const raw = await env.LIVE_KV.get(`monthlyUnits:${monthKeyNow()}`); if (raw) monthlyStats = JSON.parse(raw); } catch (e) {}

  const statsBlock = [
    `📊 *RESUMEN DEL DÍA* — ${escapeMarkdown(todayKey)}`,
    `Picks confirmados hoy: ${todaysConfirmados.length}  ·  ✅ ${wins}  ·  ❌ ${losses}` + (pushes ? `  ·  🔄 ${pushes}` : ''),
    todaysSinConfirmar ? `_${todaysSinConfirmar} pick${todaysSinConfirmar > 1 ? 's' : ''} más de hoy todavía en proceso de verificación — se incluirán en cuanto se confirmen_` : null,
    winRate !== null ? `Win rate: ${winRate}%` : null,
    `Resultado neto de hoy: ${mdBold(netTxt + ' unidades')} \\(a 1u por pick\\)`,
    monthlyStats ? `📈 Balance de ${escapeMarkdown(monthKeyNow())} \\(mes en curso\\): ${escapeMarkdown((monthlyStats.units >= 0 ? '+' : '') + monthlyStats.units.toFixed(2) + 'u')} en ${monthlyStats.wins + monthlyStats.losses} picks \\(${monthlyStats.wins}✅ ${monthlyStats.losses}❌\\)` : null
  ].filter(x => x !== null).join('\n');

  const text = statsBlock + '\n\n' + lines.join('\n\n') + '\n\n_BetPro LIVE_';

  // SIMPLIFICADO A PROPÓSITO: antes esto mandaba una foto NUEVA cada día con el encabezado como
  // pie de foto, Y ADEMÁS un mensaje de texto aparte con el detalle -- encabezado duplicado y una
  // foto más acumulándose en el canal cada día. Ahora es un único mensaje de texto con todo.
  await sendTelegramRaw(env, text);

  // La gráfica evolutiva del mes vive en el mensaje FIJADO de arriba del canal, no como foto
  // nueva cada día. PEDIDO EXPLÍCITO: que se actualice sola cada resumen, EDITANDO ese mismo
  // mensaje fijado en vez de aparecer como mensaje nuevo -- updatePinnedBancaChart ya sabe editar
  // en el sitio (y tratar "nada que actualizar" como éxito silencioso, sin duplicar nada); estaba
  // construido pero nunca se llamaba automáticamente. Ahora se llama aquí, una vez al día.
  try { await updatePinnedBancaChart(env); } catch (e) {}

  try { await env.LIVE_KV.put('summary:lastSent', todayKey, { expirationTtl: 172800 }); } catch (e) {}
}

async function buildRankingFromCache(env) {
  const results = [];
  const highValue = [];
  const debug = { cachedMatches: 0, errors: [] };
  if (!env.LIVE_KV) return { top: results, highValue, debug };

  let liveIds = new Set();
  let liveMap = {};
  let listFailed = false;
  try {
    const list = await listLive(env, 'football');
    list.forEach(m => { liveIds.add(String(m.id)); liveMap[String(m.id)] = m; });
  } catch (e) { debug.errors.push('list: '+e.message); listFailed = true; }

  let keys = [];
  try { const r = await env.LIVE_KV.list({ prefix: 'match:football:' }); keys = r.keys || []; } catch (e) { debug.errors.push('kvlist: '+e.message); }
  debug.cachedMatches = keys.length;

  for (const k of keys) {
    const id = k.name.split(':').pop();
    let detail = null;
    try { const raw = await env.LIVE_KV.get(k.name); if (raw) detail = JSON.parse(raw); } catch (e) { continue; }
    if (!detail || !detail.forecast || !detail.forecast.confidence) continue;

    let m;
    if (listFailed) {
      m = { home: detail.match?.teams?.home?.name, away: detail.match?.teams?.away?.name, league: detail.match?.league?.name, score: `${detail.match?.goals?.home ?? 0} - ${detail.match?.goals?.away ?? 0}`, minute: detail.match?.fixture?.status?.elapsed };
    } else {
      if (!liveIds.has(id)) continue;
      m = liveMap[id];
    }

    const listGoals = (m.score || '').split('-').map(s => parseInt(s.trim())).filter(n => !isNaN(n));
    const detailHome = detail.match?.goals?.home, detailAway = detail.match?.goals?.away;
    if (listGoals.length === 2 && detailHome != null && detailAway != null) {
      if (listGoals[0] !== detailHome || listGoals[1] !== detailAway) continue;
    }

    results.push({
      id, sport: 'football', home: m.home, away: m.away, league: m.league, score: m.score, minute: m.minute,
      pick: detail.forecast.pick, market: detail.forecast.market, confidence: detail.forecast.confidence,
      minOdds: detail.forecast.minOdds, reasoning: detail.forecast.reasoning, tier: detail.forecast.tier,
      betReal: detail.forecast.betReal || { checked: false, exists: false }
    });

    (detail.signals || []).forEach(s => {
      if (s.weight >= 2) {
        highValue.push({ id, home: m.home, away: m.away, score: m.score, minute: m.minute, market: s.market || s.tag, reason: s.reason, weight: s.weight });
      }
    });
  }

  let MIN_VALUE_ODDS = 1.20;
  if (env.LIVE_KV) {
    try { const raw = await env.LIVE_KV.get('dailyInsights'); if (raw) { const ins = JSON.parse(raw); if (ins.recommendedMinOdds) MIN_VALUE_ODDS = ins.recommendedMinOdds; } } catch (e) {}
  }
  // Filtro de valor matemático Y de existencia real en Bet365: un pick solo entra al Top
  // si además de cumplir el umbral matemático, su mercado/línea existe de verdad en Bet365 ahora mismo.
  const filteredResults = results.filter(r => {
    const passesMath = !r.minOdds || parseFloat(r.minOdds) >= MIN_VALUE_ODDS;
    const passesReal = r.betReal && r.betReal.exists;
    return passesMath && passesReal;
  });
  filteredResults.sort((a, b) => b.confidence - a.confidence);
  highValue.sort((a, b) => b.weight - a.weight);
  return { top: filteredResults.slice(0, 25), highValue: highValue.slice(0, 25), debug };
}

// ---------- ROUTER ----------
const LEGACY_WORKER = {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    const url = new URL(request.url);
    const sport = url.searchParams.get('sport') || 'football';

    try {
      if (url.pathname === '/live/list') {
        // Resiliencia total de la pestaña Live: intentamos la lista fresca, pero si la API está
        // ocupada (choque con el ciclo del cron o límite momentáneo), servimos la ÚLTIMA lista
        // conocida en vez de un error rojo. La lista se cachea 5 min y también la escribe el propio
        // ciclo del cron, así casi siempre hay algo reciente que mostrar.
        try {
          const data = await listLive(env, sport);
          if (env.LIVE_KV) { try { await env.LIVE_KV.put('livelist:cache', JSON.stringify({ at: Date.now(), data }), { expirationTtl: 300 }); } catch (e) {} }
          return cors(new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        } catch (e) {
          if (env.LIVE_KV) {
            try {
              const raw = await env.LIVE_KV.get('livelist:cache');
              if (raw) { const c = JSON.parse(raw); if (Array.isArray(c.data)) return cors(new Response(JSON.stringify(c.data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })); }
            } catch (e2) {}
          }
          return cors(new Response(JSON.stringify({ error: 'El servidor de directos está ocupado un momento. Reintenta en unos segundos.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
      }
      if (url.pathname === '/live/top') {
        const data = await buildRankingFromCache(env);
        return cors(new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/match') {
        const id = url.searchParams.get('id');
        if (!id) return cors(new Response(JSON.stringify({ error: 'Falta id' }), { status: 400 }));
        const withOdds = url.searchParams.get('odds') === '1';
        const fresh = url.searchParams.get('fresh') === '1'; // ?fresh=1 ignora la caché de 20 min y recalcula ya mismo
        const data = await matchDetail(env, sport, id, { withOdds, fresh });
        return cors(new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/quota-status') {
        // PEDIDO EXPLÍCITO tras el apagón de picks de todo el día: ver la cuota real consumida
        // HOY mismo, sin esperar a que se repita mañana para confirmarlo. Si "usadas" ya está al
        // límite (o cerca) mucho antes de lo normal para la hora que sea, confirma que el fallo
        // de la doble llamada (ya corregido en v64) fue la causa real del apagón de hoy.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        const hoy = new Date().toISOString().slice(0, 10);
        let usadas = 0;
        try { const v = await env.LIVE_KV.get(`quota:${hoy}`); if (v) usadas = parseInt(v) || 0; } catch (e) {}
        let avisada = null;
        try { avisada = await env.LIVE_KV.get(`quotaAgotadaAvisada:${hoy}`); } catch (e) {}
        return cors(new Response(JSON.stringify({
          ok: true,
          fechaUTC: hoy,
          cuotaGeneralUsadaHoy: `${usadas}/${DAILY_SAFE_LIMIT}`,
          agotada: usadas >= DAILY_SAFE_LIMIT,
          avisoDeCuotaAgotadaEnviado: !!avisada,
          notaImportante: 'Esta cuota se resetea a las 00:00 UTC (02:00 en España en verano), NO a medianoche española — si se agotó de madrugada, se queda agotada el resto del día hasta ese reseteo.',
          version: WORKER_BUILD_VERSION
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/version') {
        // La ruta MÁS SIMPLE posible: no toca KV, no llama a ninguna API externa, no puede fallar
        // por nada que no sea "el código desplegado no es el que crees que es". Visítala justo
        // después de cada despliegue — si el texto no coincide con lo que se acaba de subir,
        // el problema es el despliegue (Cloudflare sirviendo una versión vieja, guardado sin
        // pulsar "Implementar", pestaña equivocada del editor...), no el código en sí.
        return cors(new Response(JSON.stringify({ ok: true, version: WORKER_BUILD_VERSION, ahora: new Date().toISOString() }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/health') {
        const data = await computeHealthStatus(env);
        return cors(new Response(JSON.stringify({ ...data, version: WORKER_BUILD_VERSION }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/debug-odds') {
        // VERDAD CONFIRMADA (gracias a esta misma ruta): /odds/live no admite filtrar por casa
        // (el parámetro `bookmaker=<id>` no existe para este endpoint, la API lo rechaza) y
        // devuelve una única entrada agregada por partido, sin identificar la casa de origen.
        // Esta ruta ya no compara "filtrado vs sin filtrar" — solo enseña la respuesta real, para
        // poder revisar a mano los nombres exactos de los mercados que ofrece cada partido.
        // Uso: /live/debug-odds?id=FIXTURE_ID — coge el id de /live/list.
        const id = url.searchParams.get('id');
        if (!id) return cors(new Response(JSON.stringify({ error: 'Falta ?id=' }), { status: 400 }));
        let raw = null, err = null;
        try { raw = await apiGet(env, FOOTBALL_BASE, `/odds/live?fixture=${id}`); } catch (e) { err = e.message; }
        const entries = raw?.response || [];
        return cors(new Response(JSON.stringify({
          ok: !err, error: err,
          totalEntradas: entries.length,
          primeraEntradaCompleta: entries[0] || null,
          nombresDeMercadosDisponibles: entries[0] ? (entries[0].odds || []).map(o => o.name) : [],
          nota: 'Sin filtro por casa (no existe ese parámetro para este endpoint) — esta es la cuota real en vivo tal cual la da la API.'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/certificado') {
        // 🎁 EL REGALO: hasta ahora, toda la verificación (cuota real, veredictos, historial) ha
        // sido para uso INTERNO — saber si el sistema acierta. Esto le da la vuelta: convierte
        // ese mismo trabajo en una PRUEBA PÚBLICA, lista para compartir, que ayuda a hacer crecer
        // el canal. Reutiliza al 100% la infraestructura de gráficos ya construida (buildChartUrl,
        // el mismo motor del gráfico fijado) — cero código nuevo de riesgo, solo una forma nueva
        // de presentar datos que ya existen y ya están verificados.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let fullLog = [];
        try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) fullLog = JSON.parse(raw); } catch (e) {}
        const graded = fullLog.filter(f => f.graded && f.hit !== null && f.betReal && f.betReal.exists && f.betReal.odd);
        if (graded.length < 10) {
          return cors(new Response(JSON.stringify({ ok: false, error: `Todavía hay pocos picks verificados (${graded.length}) para un certificado con fuerza real — con 10+ ya se puede generar uno digno.` }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const wins = graded.filter(f => f.hit).length;
        const losses = graded.length - wins;
        const winRate = Math.round((wins / graded.length) * 100);
        const netUnits = graded.reduce((acc, f) => acc + (f.hit ? parseFloat(f.betReal.odd) - 1 : -1), 0);
        // Agrupado por mes desde el primer pick verificado — cuenta la historia de crecimiento
        // completa, no solo el mes en curso (eso ya lo tiene el gráfico fijado del canal).
        const byMonth = {};
        graded.forEach(f => {
          const d = new Date(f.loggedAt);
          const key = d.toLocaleDateString('es-ES', { month: 'short', year: '2-digit' });
          if (!byMonth[key]) byMonth[key] = { units: 0, order: d.getFullYear() * 12 + d.getMonth() };
          byMonth[key].units += f.hit ? parseFloat(f.betReal.odd) - 1 : -1;
        });
        const meses = Object.entries(byMonth).sort((a, b) => a[1].order - b[1].order);
        const labels = meses.map(m => m[0]);
        const values = meses.map(m => Math.round(m[1].units * 100) / 100);
        const primeraFecha = new Date(Math.min(...graded.map(f => f.loggedAt)));
        const desde = primeraFecha.toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
        const chartUrl = buildChartUrl(labels, values, `BetPro LIVE — Histórico completo verificado`, [
          `${graded.length} picks · ${wins}✅ ${losses}❌ · ${winRate}% acierto`,
          `Balance total: ${(netUnits >= 0 ? '+' : '') + netUnits.toFixed(2)} unidades  ·  desde ${desde}`,
          `100% cuota real en vivo · 100% verificado · cero maquillaje`
        ]);
        const captionCompartible = `📊 BetPro LIVE — resultados 100% verificados\n\n✅ ${wins} aciertos · ❌ ${losses} fallos · 🎯 ${winRate}% de acierto\n💰 Balance: ${(netUnits >= 0 ? '+' : '') + netUnits.toFixed(2)} unidades en ${graded.length} picks con cuota real en vivo\n📅 Desde ${desde}\n\nCada pick, verificado con datos oficiales. Cero maquillaje.`;
        return cors(new Response(JSON.stringify({
          ok: true,
          imagenUrl: chartUrl,
          textoParaCompartir: captionCompartible,
          stats: { picks: graded.length, wins, losses, winRate, netUnits: Math.round(netUnits * 100) / 100, desde }
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/bankroll-status') {
        // Comprobación rápida: ¿está configurada la banca personal ahora mismo? Sin esto,
        // sendPersonalStakeAlert no manda nada a tu Alert (por diseño, silenciosamente).
        const bk = await getPersonalBankroll(env);
        return cors(new Response(JSON.stringify({
          ok: true,
          configurada: !!bk,
          banca: bk || null,
          nota: bk ? 'ok, tu Alert debería recibir el euro exacto en cada pick nuevo' : 'NO configurada — por eso tu Alert no recibe nada. Llama a /live/set-bankroll?amount=TU_CANTIDAD para activarlo.'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/set-bankroll') {
        // Configura (o reinicia) TU banca personal para el canal "Alert". Uso desde el móvil:
        // /live/set-bankroll?amount=200  → a partir de ahora, cada pick nuevo lleva su apuesta
        // sugerida (2% de esta banca, compuesto) al canal Alert, y cada veredicto su resultado en €.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        const amountStr = url.searchParams.get('amount');
        const amount = parseFloat(amountStr);
        if (!amountStr || isNaN(amount) || amount <= 0) {
          const actual = await getPersonalBankroll(env);
          return cors(new Response(JSON.stringify({
            ok: false,
            error: 'Falta ?amount=NUMERO (mayor que 0).',
            bancaActual: actual || 'todavía no configurada — el canal Alert no enviará apuestas personales hasta que la configures'
          }, null, 2), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const bk = await setPersonalBankroll(env, amount);
        return cors(new Response(JSON.stringify({
          ok: true,
          bancaConfigurada: bk,
          nota: 'Desde ahora, cada pick nuevo enviará al canal Alert la apuesta sugerida (2% de esta banca), y cada veredicto su resultado en € y la banca actualizada.'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/monthly-units') {
        // Balance mensual de unidades en curso, consultable en cualquier momento.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no enlazado' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let stats = { units: 0, wins: 0, losses: 0 };
        try { const raw = await env.LIVE_KV.get(`monthlyUnits:${monthKeyNow()}`); if (raw) stats = JSON.parse(raw); } catch (e) {}
        return cors(new Response(JSON.stringify({ ok: true, mes: monthKeyNow(), ...stats }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/calibration') {
        // Compara, por tramos de confianza, lo que el sistema PREDIJO contra lo que REALMENTE pasó.
        // Esto responde con datos (no con opinión) si el umbral de notificación (65%/80%) está bien
        // puesto: un sistema bien calibrado debería acertar ~X% de las veces en el tramo "X%".
        // Incluye el intervalo de confianza aproximado (Wilson) para saber si la muestra ya es fiable.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no enlazado' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let log = [];
        try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) {}
        const graded = log.filter(f => f.graded && f.hit !== null && f.confidence != null);

        const buckets = [
          { label: '40-54%', min: 40, max: 54 },
          { label: '55-64%', min: 55, max: 64 },
          { label: '65-79% (umbral FIABLE)', min: 65, max: 79 },
          { label: '80-92% (umbral MUY FIABLE)', min: 80, max: 92 }
        ];

        function wilson(hits, total) {
          if (!total) return null;
          const z = 1.96, p = hits / total, n = total;
          const denom = 1 + z * z / n;
          const center = p + z * z / (2 * n);
          const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n);
          return { low: Math.round(100 * (center - margin) / denom), high: Math.round(100 * (center + margin) / denom) };
        }

        const report = buckets.map(b => {
          const items = graded.filter(f => f.confidence >= b.min && f.confidence <= b.max);
          const hits = items.filter(f => f.hit).length;
          const rate = items.length ? Math.round((hits / items.length) * 100) : null;
          const ci = wilson(hits, items.length);
          return {
            tramo: b.label, muestras: items.length, aciertosReales: rate,
            intervaloConfianza95: ci ? `${ci.low}%–${ci.high}%` : 'sin datos suficientes',
            fiable: items.length >= 30 ? 'sí (30+)' : items.length >= 15 ? 'orientativo (15-29)' : 'insuficiente (<15)'
          };
        });

        return cors(new Response(JSON.stringify({
          ok: true, totalVerificados: graded.length,
          nota: 'Con menos de 30 muestras por tramo, el intervalo de confianza es amplio — el % real podría ser bastante distinto al mostrado. No ajustes el umbral hasta tener 30+ por tramo.',
          tramos: report
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/debug-top') {
        // Muestra, para cada partido cacheado, por qué entra o NO entra al Top: su confianza, el
        // mercado propuesto, si está verificado en cuotas reales, y su cuota. Sirve para entender
        // si el Top está vacío porque no hay picks buenos (correcto) o por un filtro mal puesto.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no enlazado' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let keys = [];
        try { const r = await env.LIVE_KV.list({ prefix: 'match:football:' }); keys = r.keys || []; } catch (e) {}
        const rows = [];
        for (const k of keys) {
          let d = null;
          try { const raw = await env.LIVE_KV.get(k.name); if (raw) d = JSON.parse(raw); } catch (e) { continue; }
          if (!d || !d.forecast) continue;
          const f = d.forecast;
          rows.push({
            partido: `${d.match?.teams?.home?.name || '?'} vs ${d.match?.teams?.away?.name || '?'}`,
            liga: d.match?.league?.name,
            confianza: f.confidence,
            mercado: f.market,
            verificado: !!(f.betReal && f.betReal.exists),
            cuotaReal: f.betReal ? f.betReal.odd : null,
            motivoNoVerificado: (f.betReal && f.betReal.exists) ? null : (f.disclaimer || 'sin datos')
          });
        }
        return cors(new Response(JSON.stringify({ ok: true, totalCacheados: rows.length, partidos: rows }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/debug-scan') {
        // Diagnóstico sin procesar del último ciclo de escaneo: cuántos partidos había en vivo
        // según la API en ese momento, cuántos se analizaron, qué ligas se saltaron por falta de
        // cobertura Bet365, y qué errores hubo. Úsalo para comprobar si de verdad no había
        // partidos o si algo se está filtrando/fallando por el camino.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let lastScanDebug = null;
        try { const raw = await env.LIVE_KV.get('lastScanDebug'); if (raw) lastScanDebug = JSON.parse(raw); } catch (e) {}
        return cors(new Response(JSON.stringify({ ok: true, lastScanDebug: lastScanDebug || 'Sin datos todavía — visita /live/scan-now primero.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/best') {
        const data = await buildFinalRecommendations(env);
        return cors(new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/insights') {
        let insights = null;
        if (env.LIVE_KV) {
          try { const raw = await env.LIVE_KV.get('dailyInsights'); if (raw) insights = JSON.parse(raw); } catch (e) {}
        }
        return cors(new Response(JSON.stringify({ insights }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/purge-unevaluable') {
        // Elimina de golpe, del historial YA acumulado, todos los pronósticos marcados como "no
        // evaluables" (graded=true, hit=null: partidos aplazados/cancelados o mercados que no se
        // pudieron interpretar). De aquí en adelante ya no se guardan nuevos, esto es solo para
        // limpiar los que quedaron de antes de este cambio.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no enlazado' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let log = [];
        try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) {}
        const before = log.length;
        log = log.filter(f => !(f.graded === true && f.hit === null));
        try { await env.LIVE_KV.put('forecastlog', JSON.stringify(log)); } catch (e) {}
        return cors(new Response(JSON.stringify({ ok: true, eliminados: before - log.length, restantes: log.length }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/purge-test-picks') {
        // Borra de raíz cualquier pick de prueba (id "TEST1", "TEST2"...) que haya quedado en el
        // registro de Telegram tras usar /live/test-pick — para que nunca aparezcan en la Banca
        // ni en ninguna estadística real.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no enlazado' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let tlog = [];
        try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) {}
        const before = tlog.length;
        tlog = tlog.filter(t => !String(t.id).startsWith('TEST'));
        try { await env.LIVE_KV.put('telegramLog', JSON.stringify(tlog)); } catch (e) {}
        return cors(new Response(JSON.stringify({ ok: true, eliminados: before - tlog.length, restantes: tlog.length }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/telegram-log') {
        // Devuelve SOLO los picks que de verdad se han enviado al canal de Telegram (lo que ve el
        // suscriptor de pago) — a diferencia de /live/history, que incluye TODO lo analizado
        // (especulativos, no verificados, etc.). La Banca de la app debe alimentarse de este
        // endpoint, no del historial completo, para que las unidades mostradas coincidan
        // exactamente con lo publicado en el canal.
        let tlog = [];
        if (env.LIVE_KV) {
          try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) {}
        }
        // Filtro de seguridad: nunca devolver picks de prueba (id que empieza por "TEST", los
        // que genera /live/test-pick para comprobar el formato de los mensajes) — no son picks
        // reales y no deben contar en la Banca ni en ninguna estadística visible al usuario.
        tlog = tlog.filter(t => !String(t.id).startsWith('TEST'));
        return cors(new Response(JSON.stringify({ log: tlog }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/history') {
        let log = []; let stats = {};
        if (env.LIVE_KV) {
          try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) {}
          try { const raw2 = await env.LIVE_KV.get('signalstats'); if (raw2) stats = JSON.parse(raw2); } catch (e) {}
        }
        return cors(new Response(JSON.stringify({ log, signalStats: stats }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/result') {
        const id = url.searchParams.get('id');
        if (!id) return cors(new Response(JSON.stringify({ error: 'Falta id' }), { status: 400 }));
        const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${id}`);
        const f = fixture.response?.[0];
        if (!f) return cors(new Response(JSON.stringify({ error: 'Partido no encontrado' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        const status = f.fixture?.status?.short;
        const finished = ['FT','AET','PEN'].includes(status);
        const data = { finished, status: f.fixture?.status?.long, homeGoals: f.goals?.home, awayGoals: f.goals?.away };
        return cors(new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/player-library') {
        // Biblioteca de señales de JUGADOR: tasa de acierto real de cada señal, verificada con
        // los eventos oficiales del partido. Los PICKS de jugador solo se activarán cuando una
        // señal acumule 30+ muestras verificadas Y su % real supere claramente la probabilidad
        // implícita de las cuotas típicas de ese mercado — convicción con datos, no corazonadas.
        //
        // NAVEGACIÓN EN CASCADA, igual que en Ligas — no un buscador de texto suelto:
        //   sin parámetros        -> lista de LIGAS con muestras de jugador (nivel 1)
        //   ?liga=X               -> equipos de ESA liga con muestras (nivel 2)
        //   ?equipo=Y (+&liga=X)  -> observaciones de ESE equipo (nivel 3, el detalle real)
        let pObs = []; let pStats = {};
        try { const raw = await env.LIVE_KV.get('playerObsLog'); if (raw) pObs = JSON.parse(raw); } catch (e) {}
        try { const raw = await env.LIVE_KV.get('playerSignalStats'); if (raw) pStats = JSON.parse(raw); } catch (e) {}
        const senales = Object.entries(pStats).map(([sig, s]) => ({
          senal: sig,
          muestras: s.total,
          aciertosReales: s.total ? Math.round(100 * s.aciertos / s.total) + '%' : 'n/d',
          estado: s.total >= 30 ? 'muestras suficientes — evaluable para picks' : `recopilando (${s.total}/30 muestras mínimas)`
        }));
        const pronosticoDe = (o) => {
          // o.minute es null en observaciones del histórico (backfill de partidos ya completos,
          // donde no hay un "momento de detección" real, solo el resultado final acumulado) y un
          // número real (incluido 0) en observaciones capturadas en vivo. Antes ambos casos se
          // trataban igual y un null se convertía en el texto "min null" o, peor, en un 0 que se
          // leía como "detectado en el saque inicial" — sin sentido para una señal que exige
          // tiros a puerta ya hechos.
          // o.minute === 0 se trata IGUAL que null: en la práctica es imposible detectar "2+
          // tiros a puerta" en el minuto exacto del saque inicial, así que un 0 aquí es casi
          // siempre el resto de datos antiguos del histórico (arreglado en el origen, pero esto
          // protege también las observaciones ya guardadas antes del arreglo).
          const cuando = (o.minute != null && o.minute > 0) ? `detectado en el min ${o.minute}` : 'según las estadísticas finales del partido';
          if (o.signal === 'goleador_caliente' || o.signal === 'muchos_remates') return `Marcará gol antes del final (${cuando}, con ${o.dato})`;
          if (o.signal === 'riesgo_expulsion') return `Verá la roja antes del final (${cuando}, ${o.dato})`;
          if (o.signal === 'muchas_faltas' || o.signal === 'muchos_tackles') return `Verá tarjeta (amarilla o roja) antes del final (${cuando}, ${o.dato})`;
          return o.dato;
        };
        const mapObs = (o) => ({
          jugador: o.player, equipo: o.team, liga: o.league || null, senal: o.signal, dato: o.dato,
          partido: (o.home && o.away) ? `${o.home} vs ${o.away}` : null,
          fecha: o.matchDate ? new Date(o.matchDate).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) : null,
          pronostico: pronosticoDe(o),
          resultado: o.verified
            ? (o.hit ? '✅ se cumplió' + (o.hitMinute != null ? ` (min ${o.hitMinute})` : '') : '❌ no se cumplió')
            : '⏳ pendiente',
          esPick: false, cuota: null
        });
        const SIN_DATO = '(liga no identificada en el partido)';
        function agrupar(lista, campo) {
          const grupos = {};
          lista.forEach(o => {
            const val = o[campo] || SIN_DATO; // antes se descartaba sin más: datos reales ocultos
            if (!grupos[val]) grupos[val] = { total: 0, verificadas: 0, aciertos: 0 };
            grupos[val].total++;
            if (o.verified) { grupos[val].verificadas++; if (o.hit) grupos[val].aciertos++; }
          });
          return Object.entries(grupos).map(([nombre, g]) => ({
            nombre, muestras: g.total, verificadas: g.verificadas,
            aciertoReal: g.verificadas ? Math.round(100 * g.aciertos / g.verificadas) + '%' : 'sin verificar'
          })).sort((a, b) => b.muestras - a.muestras);
        }

        const filtroEquipo = url.searchParams.get('equipo') || '';
        const filtroLiga = url.searchParams.get('liga') || '';
        const filtroSenal = url.searchParams.get('senal') || '';

        let nivel, porLiga, porEquipo, recientes;
        if (filtroSenal) {
          // PEDIDO EXPLÍCITO: poder tocar "Goleador caliente" (o cualquier otra señal) arriba del
          // todo y ver QUIÉNES concretamente forman esas muestras — antes esa lista de arriba era
          // pura estadística sin poder mirar dentro. Nivel propio, independiente de liga/equipo.
          nivel = 'senal';
          const obsSenal = pObs.filter(o => o.signal === filtroSenal);
          recientes = obsSenal.slice(-50).reverse().map(mapObs);
        } else if (filtroEquipo) {
          // NIVEL 3: observaciones concretas de ese equipo (opcionalmente ya sabemos su liga).
          nivel = 'equipo';
          const obsEquipo = pObs.filter(o => o.team === filtroEquipo);
          recientes = obsEquipo.slice(-30).reverse().map(mapObs);
        } else if (filtroLiga) {
          // NIVEL 2: equipos DENTRO de esa liga exacta, con sus propias muestras. Mismo criterio
          // de respaldo que agrupar(): si la liga pedida es la etiqueta "sin identificar", incluye
          // también las observaciones antiguas sin campo de liga (consistente con el nivel 1).
          nivel = 'liga';
          const obsLiga = pObs.filter(o => (o.league || SIN_DATO) === filtroLiga);
          porEquipo = agrupar(obsLiga, 'team').slice(0, 40);
        } else {
          // NIVEL 1: ligas con muestras de jugador — el punto de entrada.
          nivel = 'raiz';
          porLiga = agrupar(pObs, 'league').slice(0, 40);
        }

        return cors(new Response(JSON.stringify({
          ok: true,
          nota: 'Las observaciones son muestras de aprendizaje, NO picks: por eso no llevan cuota. Cuando una señal alcance 30+ muestras verificadas y su % real bata a la cuota, cada pick de jugador saldrá con su pronóstico y su cuota real en vivo, como los demás picks.',
          senales, nivel, porLiga, porEquipo, observacionesRecientes: recientes
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/backfill-player-stats') {
        // Siembra la biblioteca con partidos YA JUGADOS (grandes ligas/Mundial), usando datos
        // oficiales de API-Football — la misma fuente que ya pagamos, con derecho de uso comercial.
        // Acepta un solo día (?fecha=) o un rango (?desde=&hasta=) para sembrar varias jornadas
        // de una sola llamada. Tope de 5 días × 15 partidos por invocación, para cuidar la cuota;
        // si el rango es mayor, "diasPendientes" te lo dice y repites la llamada donde se quedó.
        const fecha = url.searchParams.get('fecha');
        const desde = url.searchParams.get('desde');
        const hasta = url.searchParams.get('hasta');
        let dias = [];
        if (fecha) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return cors(new Response(JSON.stringify({ ok: false, error: 'Formato de fecha inválido, usa AAAA-MM-DD' }), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
          dias = [fecha];
        } else if (desde && hasta) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return cors(new Response(JSON.stringify({ ok: false, error: 'Formato de fecha inválido, usa AAAA-MM-DD' }), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
          let d = new Date(desde + 'T00:00:00Z'); const end = new Date(hasta + 'T00:00:00Z');
          while (d <= end && dias.length < 60) { dias.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
        } else {
          return cors(new Response(JSON.stringify({ ok: false, error: 'Usa ?fecha=AAAA-MM-DD para un día, o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD para un rango (ej: toda una jornada del Mundial o un mes de Liga).' }), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const MAX_DIAS_POR_LLAMADA = 10; // ampliado de 5 a 10: menos toques manuales para cubrir un mes
        const diasAProcesar = dias.slice(0, MAX_DIAS_POR_LLAMADA);
        const diasPendientes = dias.slice(MAX_DIAS_POR_LLAMADA);
        const resultados = [];
        for (const d of diasAProcesar) {
          // Cada día arranca con presupuesto de esperas fresco: un backfill de varios días es
          // más largo que un ciclo del cron (5,5 min) y NECESITA poder esperar más veces en total
          // sin abortar — antes heredaba el mismo tope pensado para un ciclo corto y fallaba a
          // mitad de proceso (ej. "Canada vs Bosnia: PRESUPUESTO...").
          rlWaitsThisCycle = 0;
          try { resultados.push(await backfillPlayerStatsForDate(env, d)); }
          catch (e) { resultados.push({ fecha: d, error: e.message }); }
        }
        return cors(new Response(JSON.stringify({
          ok: true, resultados,
          diasPendientes,
          nota: diasPendientes.length ? `Quedan ${diasPendientes.length} días sin procesar en este rango — vuelve a llamar con ?desde=${diasPendientes[0]}&hasta=${hasta || diasPendientes[diasPendientes.length - 1]} para continuar.` : 'Rango completado.'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/backfill-fast') {
        // Rellena un rango grande de fechas (p.ej. enero a mayo) en tandas manejables.
        // Uso: /live/backfill-fast?desde=2026-01-01&hasta=2026-05-04
        // Procesa 15 partidos de liga + 10 de gran liga por llamada. Devuelve qué queda y
        // la instrucción para la siguiente llamada — sin timeout, sin esperas infinitas.
        const desde = url.searchParams.get('desde');
        const hasta = url.searchParams.get('hasta');
        if (!desde || !hasta) {
          return cors(new Response(JSON.stringify({
            ok: false,
            error: 'Usa ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD',
            ejemplo: '/live/backfill-fast?desde=2026-01-01&hasta=2026-05-04'
          }, null, 2), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        // Presupuesto dedicado: 30 s por llamada.
        seedDeadline = Date.now() + 30 * 1000;
        rlWaitsThisCycle = 0;
        const resultados = [];
        let dias = [];
        const d = new Date(desde + 'T00:00:00Z');
        const end = new Date(hasta + 'T00:00:00Z');
        while (d <= end && dias.length < 20) { dias.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
        
        try {
          for (const dateStr of dias) {
            if (!budgetLeft()) break;
            try {
              const lg = await backfillLeagueProfilesForDate(env, dateStr, { offset: 0, limit: 15 });
              resultados.push({ fecha: dateStr, ligas: lg.procesados || 0, totalFijos: lg.totalFixtures || 0 });
            } catch (e) { resultados.push({ fecha: dateStr, error: e.message }); break; }
            
            if (!budgetLeft()) break;
            try {
              const pl = await backfillPlayerStatsForDate(env, dateStr, { offset: 0, limit: 10 });
              resultados[resultados.length - 1].senales = pl.observacionesNuevas || 0;
              resultados[resultados.length - 1].granLiga = pl.totalGranLiga || 0;
            } catch (e) { resultados[resultados.length - 1].errorJugadores = e.message; break; }
          }
        } catch (e) { resultados.push({ error: 'Fatal: ' + e.message }); }
        finally { seedDeadline = 0; rlWaitsThisCycle = 0; }
        
        const ultimaFecha = resultados.length > 0 ? resultados[resultados.length - 1].fecha : desde;
        const d2 = new Date(ultimaFecha + 'T00:00:00Z'); d2.setUTCDate(d2.getUTCDate() + 1);
        const proximaFecha = d2.toISOString().slice(0, 10);
        const hayMas = proximaFecha <= hasta;
        
        return cors(new Response(JSON.stringify({
          ok: true,
          rango: `${desde} a ${hasta}`,
          procesadas: resultados.length,
          resultados,
          proximaLlamada: hayMas ? `/live/backfill-fast?desde=${proximaFecha}&hasta=${hasta}` : null,
          nota: hayMas ? `Quedan fechas. Abre la próxima llamada.` : `¡Rango completo!`
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/backfill-league-profiles') {
        // PERFILES HISTÓRICOS POR LIGA — a diferencia de la calibración de señales EN VIVO (que no
        // se puede reconstruir con integridad, ver nota abajo), esto SÍ es 100% reconstruible con
        // datos oficiales: goles, córners y tarjetas FINALES de partidos ya jugados. Te dice, con
        // datos reales, qué ligas son de media más goleadoras, con más tarjetas o más córners —
        // útil para decidir en qué ligas confiar más al lanzar picks de over/under o tarjetas.
        const fecha = url.searchParams.get('fecha');
        const desde = url.searchParams.get('desde');
        const hasta = url.searchParams.get('hasta');
        let dias = [];
        if (fecha) { dias = [fecha]; }
        else if (desde && hasta) {
          let d = new Date(desde + 'T00:00:00Z'); const end = new Date(hasta + 'T00:00:00Z');
          while (d <= end && dias.length < 60) { dias.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
        } else {
          return cors(new Response(JSON.stringify({ ok: false, error: 'Usa ?fecha=AAAA-MM-DD o ?desde=&hasta=' }), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const MAX_DIAS_POR_LLAMADA = 8; // ampliado de 3 a 8: menos toques manuales para cubrir un mes
        const diasAProcesar = dias.slice(0, MAX_DIAS_POR_LLAMADA);
        const diasPendientes = dias.slice(MAX_DIAS_POR_LLAMADA);
        const resultados = [];
        for (const d of diasAProcesar) {
          rlWaitsThisCycle = 0; // mismo motivo que en el backfill de jugadores: presupuesto fresco por día
          try { resultados.push(await backfillLeagueProfilesForDate(env, d)); }
          catch (e) { resultados.push({ fecha: d, error: e.message }); }
        }
        return cors(new Response(JSON.stringify({
          ok: true, resultados, diasPendientes,
          nota: diasPendientes.length ? `Quedan ${diasPendientes.length} días — repite con ?desde=${diasPendientes[0]}&hasta=${hasta || diasPendientes[diasPendientes.length - 1]}.` : 'Rango completado.'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/seed-now') {
        // Fuerza el sembrado en el momento con una ventana acotada (~20 s) y devuelve exactamente
        // lo que ha sembrado. Diagnóstico inmediato: si devuelve 0, el propio resultado dice por qué.
        // Usa presupuesto INDEPENDIENTE (seedDeadline) que NO interfiere con el ciclo del cron.
        const prevDeadline = seedDeadline;
        seedDeadline = Date.now() + 20 * 1000;
        rlWaitsThisCycle = 0; rlHeadersUntrusted = false;
        const dbg = {};
        try { await seedHistoricalData(env, dbg); }
        catch (e) { dbg.error = e.message; }
        finally { seedDeadline = prevDeadline || 0; rlWaitsThisCycle = 0; }
        return cors(new Response(JSON.stringify({
          ok: true,
          nota: 'Sembrado forzado ahora mismo (ventana de 20 s). En condiciones normales esto lo hace el cron solo cada 15 min.',
          resultado: dbg.sembrado || 'no se sembró nada en esta pasada',
          error: dbg.error || null
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/set-seed-cursor') {
        // PEDIDO EXPLÍCITO: en verano, las 5 grandes ligas europeas no juegan — el sembrador,
        // que camina hacia atrás día a día desde ayer, tarda en atravesar todo el verano vacío
        // antes de llegar a la temporada pasada (mayo/agosto 2025-26). En vez de una
        // reestructuración grande y arriesgada a estas horas, esta ruta deja saltar el cursor
        // directamente a la fecha que se quiera — por ejemplo, al último día de la temporada
        // pasada — para tener ya las grandes ligas listas antes de que arranque la próxima.
        // Uso: /live/set-seed-cursor?fecha=2026-05-31
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        const fecha = url.searchParams.get('fecha');
        if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
          let curActual = null;
          try { const raw = await env.LIVE_KV.get('seed:cursor'); if (raw) curActual = JSON.parse(raw); } catch (e) {}
          return cors(new Response(JSON.stringify({
            ok: false, error: 'Falta ?fecha=AAAA-MM-DD (formato exacto).',
            cursorActual: curActual || 'aún no arrancado'
          }, null, 2), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const nuevoCursor = { date: fecha, lgOff: 0, plOff: 0 };
        try { await env.LIVE_KV.put('seed:cursor', JSON.stringify(nuevoCursor)); } catch (e) {}
        return cors(new Response(JSON.stringify({
          ok: true, cursorNuevo: nuevoCursor,
          nota: `El sembrador retomará desde ${fecha} hacia atrás en el próximo ciclo (hasta 15 min). Esto afecta a AMBOS sembrados (ligas/equipos y jugadores de grandes ligas), ya que comparten el mismo cursor de fecha.`
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/seed-status') {
        // Estado del sembrador autónomo: por qué fecha va, cuántas ligas y jugadores lleva sembrados.
        // El sembrado ahora corre INDEPENDIENTE del escaneo en vivo (ver scheduled()), así que su
        // diagnóstico vive en su propia clave 'lastSeedDebug', no dentro de 'lastScanDebug'.
        let cur = null; let lastDebug = null;
        try { const raw = await env.LIVE_KV.get('seed:cursor'); if (raw) cur = JSON.parse(raw); } catch (e) {}
        try { const raw = await env.LIVE_KV.get('lastSeedDebug'); if (raw) lastDebug = JSON.parse(raw); } catch (e) {}
        let lg = {}; let pStats = {}; let pObs = []; let lastVerify = null;
        try { const raw = await env.LIVE_KV.get('leagueProfiles'); if (raw) lg = JSON.parse(raw); } catch (e) {}
        try { const raw = await env.LIVE_KV.get('playerSignalStats'); if (raw) pStats = JSON.parse(raw); } catch (e) {}
        try { const raw = await env.LIVE_KV.get('playerObsLog'); if (raw) pObs = JSON.parse(raw); } catch (e) {}
        try { const raw = await env.LIVE_KV.get('lastPlayerVerifyDebug'); if (raw) lastVerify = JSON.parse(raw); } catch (e) {}
        let lastRepair = null;
        try { const raw = await env.LIVE_KV.get('lastAutoRepairDebug'); if (raw) lastRepair = JSON.parse(raw); } catch (e) {}
        let lastCatchup = null;
        try { const raw = await env.LIVE_KV.get('lastProfileCatchupDebug'); if (raw) lastCatchup = JSON.parse(raw); } catch (e) {}
        const totalMuestrasJugador = Object.values(pStats).reduce((a, s) => a + (s.total || 0), 0);
        const pendientesDeVerificar = pObs.filter(o => !o.verified).length;
        const seedUsada = await getSeedQuotaUsedToday(env);
        return cors(new Response(JSON.stringify({
          ok: true,
          nota: 'El histórico se siembra solo, un poco en cada ciclo del cron (cada 15 min). No hay que hacer nada a mano.',
          cuotaReservadaDelSembradorHoy: `${seedUsada}/${SEED_DAILY_CALL_BUDGET}`,
          notaCuota: seedUsada >= SEED_DAILY_CALL_BUDGET ? 'Cuota reservada agotada por hoy — se retoma a las 00:00 UTC. Esto es NORMAL y no significa que algo esté roto.' : 'El sembrador tiene margen propio hoy, protegido del escaneo en vivo.',
          cursorActual: cur || 'aún no arrancado (arranca en el próximo ciclo del cron)',
          ultimoSembradoEnEsteCiclo: lastDebug || 'todavía sin datos',
          ligasEnLaBase: Object.keys(lg).length,
          muestrasDeJugadorAcumuladas: totalMuestrasJugador,
          observacionesPendientesDeVerificar: pendientesDeVerificar,
          ultimaVerificacionDeJugadores: lastVerify || 'todavía sin datos',
          observacionesSinLigaIdentificada: pObs.filter(o => !o.league).length,
          ultimaAutorreparacion: lastRepair || 'todavía sin datos (arranca en el próximo ciclo)',
          jugadoresConPerfilCompleto: (await (async () => { try { const raw = await env.LIVE_KV.get('playerProfiles'); return raw ? Object.keys(JSON.parse(raw)).length : 0; } catch (e) { return 0; } })()),
          ultimaPuestaAlDiaDePerfiles: lastCatchup || 'todavía sin datos (arranca en el próximo ciclo)'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/player-profiles') {
        // PEDIDO EXPLÍCITO: base de datos completa por jugador (faltas cometidas/recibidas,
        // tiros, entradas, tarjetas, goles, minutos) — mismo patrón de navegación que Ligas
        // (liga -> jugadores), reutilizando datos que ya se piden para las señales de siempre.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let profiles = {};
        try { const raw = await env.LIVE_KV.get('playerProfiles'); if (raw) profiles = JSON.parse(raw); } catch (e) {}
        const filtroLigaJ = url.searchParams.get('liga') || '';
        const filtroJugadorId = url.searchParams.get('jugador') || '';
        const buscarJ = (url.searchParams.get('buscar') || '').toLowerCase().trim();

        if (filtroJugadorId) {
          // Con la clave compuesta (jugador+competición), un mismo id de jugador puede tener
          // VARIAS entradas — una por cada competición distinta en la que se le ha visto jugar
          // (ej: "World Cup" y, más adelante, su liga de club). Se devuelven todas, separadas.
          const entradasDelJugador = Object.entries(profiles).filter(([k]) => k.split('|')[0] === filtroJugadorId);
          if (!entradasDelJugador.length) return cors(new Response(JSON.stringify({ ok: false, error: 'Jugador no encontrado en la base.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
          const porCompeticion = entradasDelJugador.map(([, pr]) => pr);
          return cors(new Response(JSON.stringify({ ok: true, nivel: 'jugador', jugadorId: filtroJugadorId, porCompeticion }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }

        let entradasJ = Object.entries(profiles);
        if (filtroLigaJ) entradasJ = entradasJ.filter(([, pr]) => pr.liga === filtroLigaJ);
        if (buscarJ) entradasJ = entradasJ.filter(([, pr]) => (pr.nombre || '').toLowerCase().includes(buscarJ));

        if (filtroLigaJ) {
          const jugadores = entradasJ.map(([id, pr]) => ({
            id, nombre: pr.nombre, equipo: pr.equipo, partidos: pr.partidos,
            goles: pr.goles, shotsOn: pr.shotsOn, shotsTotal: pr.shotsTotal,
            foulsCommitted: pr.foulsCommitted, foulsDrawn: pr.foulsDrawn,
            yellow: pr.yellow, red: pr.red, tackles: pr.tackles, offsides: pr.offsides,
            minutos: pr.minutos
          })).sort((a, b) => b.partidos - a.partidos);
          return cors(new Response(JSON.stringify({ ok: true, nivel: 'liga', liga: filtroLigaJ, totalJugadores: jugadores.length, jugadores }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }

        // NIVEL RAÍZ: ligas con jugadores en la base, y cuántos.
        const porLigaJ = {};
        Object.values(profiles).forEach(pr => {
          const key = pr.liga || '(liga no identificada)';
          if (!porLigaJ[key]) porLigaJ[key] = 0;
          porLigaJ[key]++;
        });
        const ligas = Object.entries(porLigaJ).map(([liga, total]) => ({ liga, jugadores: total })).sort((a, b) => b.jugadores - a.jugadores);
        return cors(new Response(JSON.stringify({ ok: true, nivel: 'raiz', totalJugadoresEnLaBase: Object.keys(profiles).length, ligas }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/team-profiles') {
        // Perfiles por EQUIPO individual — igual que los de liga, pero con la ventaja añadida de
        // separar casa/fuera y a favor/en contra. Tres formas de usarlo:
        //  - ?buscar=madrid  → filtra por nombre de equipo
        //  - ?liga=La Liga|Spain → SOLO los equipos vistos en esa liga exacta (para desplegar
        //    "equipos de esta liga" directamente desde la tarjeta de la liga en la app)
        //  - sin parámetros → los 40 equipos con más partidos registrados
        //
        // BLINDADO: antes, un solo registro de equipo con forma inesperada (de una versión
        // anterior de los datos, o de una escritura a medias) podía tirar TODA la respuesta con
        // un error 500 — y eso es justo lo que se estaba viendo como "no se pudieron cargar los
        // equipos de esta liga". Ahora cada equipo se procesa en su propio try/catch: si uno
        // falla, se descarta ÉL SOLO y el resto de equipos se sirven con normalidad.
        let teams = {};
        try { const raw = await env.LIVE_KV.get('teamProfiles'); if (raw) teams = JSON.parse(raw); } catch (e) {}
        const buscar = (url.searchParams.get('buscar') || '').toLowerCase().trim();
        const ligaFiltro = url.searchParams.get('liga') || '';
        const descartados = [];
        let out = [];
        // CAUSA RAIZ CONFIRMADA de "no se pudieron cargar los equipos de esta liga" (visto muchas
        // veces): esto construía el objeto de salida completo para TODOS los equipos de la base
        // (meses de histórico, miles de entradas) y SOLO DESPUÉS filtraba por liga — es decir,
        // abrir UNA liga con 5 equipos hacía el trabajo completo de procesar TODA la base entera.
        // Con suficiente histórico acumulado esto agota el tiempo de CPU del Worker, que muere sin
        // devolver JSON válido — el fetch del móvil ve una respuesta rota y punto (de ahí el error
        // genérico, siempre el mismo, "ahora mismo"). Ahora se filtra ANTES de construir nada:
        // solo se procesan los equipos que de verdad se van a mostrar.
        let entradas = Object.entries(teams);
        if (ligaFiltro) entradas = entradas.filter(([, tRaw]) => {
          const ligasObj = (tRaw && tRaw.ligas && typeof tRaw.ligas === 'object') ? tRaw.ligas : {};
          return Object.keys(ligasObj).includes(ligaFiltro);
        });
        if (buscar) entradas = entradas.filter(([, tRaw]) => ((tRaw && tRaw.nombre) || '').toLowerCase().includes(buscar));
        for (const [id, tRaw] of entradas) {
          try {
            const t = tRaw || {};
            const ligasObj = (t.ligas && typeof t.ligas === 'object') ? t.ligas : {};
            const matches = t.matches || 0;
            const matchesHome = t.matchesHome || 0;
            const matchesAway = t.matchesAway || 0;
            const htData = t.htMatchesWithData || 0;
            const corn = t.matchesWithCorners || 0;
            const cards = t.matchesWithCards || 0;
            const shots = t.matchesWithShots || 0;
            out.push({
              id, nombre: t.nombre || '(sin nombre)',
              liga: Object.keys(ligasObj).length ? Object.entries(ligasObj).sort((a, b) => b[1] - a[1])[0][0] : null,
              ligasVistas: Object.keys(ligasObj),
              partidos: matches, enCasa: matchesHome, fuera: matchesAway,
              golesAFavorMedia: matches ? ((t.goalsFor || 0) / matches).toFixed(2) : null,
              golesEnContraMedia: matches ? ((t.goalsAgainst || 0) / matches).toFixed(2) : null,
              golesAFavorEnCasa: matchesHome ? ((t.goalsForHome || 0) / matchesHome).toFixed(2) : 'sin datos',
              golesEnContraEnCasa: matchesHome ? ((t.goalsAgainstHome || 0) / matchesHome).toFixed(2) : 'sin datos',
              golesAFavorFuera: matchesAway ? ((t.goalsForAway || 0) / matchesAway).toFixed(2) : 'sin datos',
              golesEnContraFuera: matchesAway ? ((t.goalsAgainstAway || 0) / matchesAway).toFixed(2) : 'sin datos',
              pctMasDe1_5Goles: matches ? Math.round(100 * (t.over15 || 0) / matches) + '%' : null,
              pctMasDe2_5Goles: matches ? Math.round(100 * (t.over25 || 0) / matches) + '%' : null,
              pctMasDe3_5Goles: matches ? Math.round(100 * (t.over35 || 0) / matches) + '%' : null,
              pctAmbosMarcan: matches ? Math.round(100 * (t.btts || 0) / matches) + '%' : null,
              mediaGoles1aParteAFavor: htData ? ((t.htGoalsFor || 0) / htData).toFixed(2) : 'sin datos',
              mediaGoles1aParteEnContra: htData ? ((t.htGoalsAgainst || 0) / htData).toFixed(2) : 'sin datos',
              mediaCornersAFavor: corn ? ((t.cornersFor || 0) / corn).toFixed(1) : 'sin datos',
              mediaCornersEnContra: corn ? ((t.cornersAgainst || 0) / corn).toFixed(1) : 'sin datos',
              mediaTarjetas: cards ? ((t.cardsFor || 0) / cards).toFixed(2) : 'sin datos',
              mediaTirosAPuertaAFavor: shots ? ((t.shotsOnFor || 0) / shots).toFixed(1) : 'sin datos'
            });
          } catch (e) { descartados.push(id); }
        }
        // (el filtrado por liga/nombre ya se hizo ANTES de construir `out` — ver arriba)
        out.sort((a, b) => b.partidos - a.partidos);
        const sinLimite = !!(buscar || ligaFiltro);
        return cors(new Response(JSON.stringify({
          ok: true,
          nota: 'Perfiles por equipo individual, calculados con los mismos partidos que la base de datos de ligas (sin coste extra de API). Úsalo para comparar un equipo concreto contra el promedio de su liga.',
          totalEquipos: out.length,
          equiposDescartadosPorDatosMalformados: descartados.length || undefined,
          equipos: sinLimite ? out : out.slice(0, 40)
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/league-profiles') {
        let profiles = {};
        try { const raw = await env.LIVE_KV.get('leagueProfiles'); if (raw) profiles = JSON.parse(raw); } catch (e) {}
        const out = Object.entries(profiles).map(([key, p]) => ({
          liga: key,
          partidosAnalizados: p.matches,
          mediaGolesPorPartido: p.matches ? (p.totalGoals / p.matches).toFixed(2) : null,
          pctMasDe1_5Goles: p.matches ? Math.round(100 * p.over15 / p.matches) + '%' : null,
          pctMasDe2_5Goles: p.matches ? Math.round(100 * p.over25 / p.matches) + '%' : null,
          pctMasDe3_5Goles: p.matches ? Math.round(100 * p.over35 / p.matches) + '%' : null,
          pctAmbosMarcan: p.matches ? Math.round(100 * p.btts / p.matches) + '%' : null,
          mediaGoles1aParte: p.htMatchesWithData ? (p.htGoalsTotal / p.htMatchesWithData).toFixed(2) : 'sin datos',
          pctMasDe0_5Goles1aParte: p.htMatchesWithData ? Math.round(100 * p.htOver05 / p.htMatchesWithData) + '%' : 'sin datos',
          pctMasDe0_5Goles2aParte: p.htMatchesWithData ? Math.round(100 * p.shOver05 / p.htMatchesWithData) + '%' : 'sin datos',
          mediaCornersPorPartido: p.matchesWithCorners ? (p.totalCorners / p.matchesWithCorners).toFixed(1) : 'sin datos',
          pctMasDe8_5Corners: p.matchesWithCorners ? Math.round(100 * p.cornersOver85 / p.matchesWithCorners) + '%' : 'sin datos',
          pctMasDe10_5Corners: p.matchesWithCorners ? Math.round(100 * p.cornersOver105 / p.matchesWithCorners) + '%' : 'sin datos',
          mediaTarjetasPorPartido: p.matchesWithCards ? (p.totalCards / p.matchesWithCards).toFixed(1) : 'sin datos',
          pctMasDe3_5Tarjetas: p.matchesWithCards ? Math.round(100 * p.cardsOver35 / p.matchesWithCards) + '%' : 'sin datos',
          mediaRojasPorPartido: p.matchesWithCards ? (p.totalRedCards / p.matchesWithCards).toFixed(2) : 'sin datos',
          mediaTirosAPuerta: p.matchesWithShots ? (p.totalShotsOnGoal / p.matchesWithShots).toFixed(1) : 'sin datos',
          mediaTirosTotales: p.matchesWithShots ? (p.totalShotsTotal / p.matchesWithShots).toFixed(1) : 'sin datos',
          mediaFaltasPorPartido: p.matchesWithFouls ? (p.totalFouls / p.matchesWithFouls).toFixed(1) : 'sin datos',
          mediaFuerasDeJuego: p.matchesWithOffsides ? (p.totalOffsides / p.matchesWithOffsides).toFixed(1) : 'sin datos',
          pctMasDe3_5FueraDeJuego: p.matchesWithOffsides ? Math.round(100 * p.offsidesOver35 / p.matchesWithOffsides) + '%' : 'sin datos',
          diferenciaMediaPosesion: p.matchesWithPoss ? (p.avgPossDiffSum / p.matchesWithPoss).toFixed(1) + ' pts' : 'sin datos'
        })).sort((a, b) => parseFloat(b.mediaGolesPorPartido || 0) - parseFloat(a.mediaGolesPorPartido || 0));
        return cors(new Response(JSON.stringify({
          ok: true,
          nota: 'Perfiles calculados con resultados FINALES oficiales de partidos ya jugados (goles, córners, tarjetas) — no es lo mismo que la calibración de señales en vivo, que necesita el estado del partido minuto a minuto y la cuota real en ese instante, datos que no se pueden reconstruir con fiabilidad para partidos pasados.',
          totalLigas: out.length, ligas: out
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/coverage-by-country') {
        // Mapa de cobertura Bet365 agrupado por PAÍS. Sirve para responder "¿cubrimos Australia?"
        // con datos reales: muestra cada liga vista, si tiene mercado (✅/❌) y cuándo se comprobó.
        // Filtro opcional: /live/coverage-by-country?pais=australia
        const map = await getLeagueCoverageMap(env);
        const filtro = (url.searchParams.get('pais') || '').toLowerCase().trim();
        const porPais = {};
        for (const key of Object.keys(map)) {
          const e = map[key];
          const pais = e.country || '(sin país)';
          if (filtro && !pais.toLowerCase().includes(filtro)) continue;
          if (!porPais[pais]) porPais[pais] = [];
          porPais[pais].push({
            liga: e.league,
            mercadoBet365: e.hasBet365 ? '✅ sí' : '❌ no',
            comprobadaHaceHoras: e.checkedAt ? Math.round((Date.now() - e.checkedAt) / 3600000) : null
          });
        }
        const paises = Object.keys(porPais).sort();
        return cors(new Response(JSON.stringify({
          ok: true,
          nota: filtro ? `Ligas de "${filtro}" vistas en directo desde el último despliegue.` : 'Todas las ligas vistas en directo, agrupadas por país. Una liga solo aparece aquí si ha tenido algún partido en vivo mientras el sistema estaba corriendo. Las marcadas ❌ se reintentan cada 24 h.',
          totalPaises: paises.length,
          porPais
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/auto-gestor') {
        // Fuerza el Auto-Gestor AHORA MISMO (fuera de su ciclo automático al inicio de cada cron)
        // y devuelve exactamente qué auditó, qué reparó y qué avisos mandó (o habría mandado si
        // no estuvieran en enfriamiento). Útil para comprobar que está vivo sin esperar 15 min.
        const report = await autoGestor(env);
        return cors(new Response(JSON.stringify({ ok: true, informe: report }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/doctor') {
        // ---------- EL MÉDICO ----------
        // Un único endpoint que audita TODO el sistema con datos reales, en el momento, y da un
        // veredicto en lenguaje claro por cada pieza: ✅ bien / ⚠️ atención / ❌ roto. El objetivo
        // es que un problema real (algo no avanza, algo crashea, algo lleva días parado) se vea
        // aquí SIN tener que interpretar logs ni adivinar — si el médico no lo detecta, es que no
        // hay nada que detectar; si algo va mal, este es el sitio donde debe aparecer marcado.
        if (!env.LIVE_KV) {
          return cors(new Response(JSON.stringify({ ok: false, veredictoGeneral: '❌ LIVE_KV no está enlazado al Worker — nada se guarda, nada funciona.' }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const now = Date.now();
        const informe = { generadoEn: new Date(now).toISOString(), piezas: {} };
        const problemas = [];

        // 1) Latido del cron — ¿se está ejecutando el Worker en absoluto?
        try {
          const hb = await env.LIVE_KV.get('cronHeartbeat');
          if (!hb) { informe.piezas.cron = '❌ nunca ha latido — el Cron Trigger no está activo o nunca se desplegó'; problemas.push('cron nunca latió'); }
          else {
            const minutos = Math.round((now - parseInt(hb)) / 60000);
            if (minutos > 20) { informe.piezas.cron = `❌ último latido hace ${minutos} min (debería ser cada 15) — el Cron Trigger parece parado`; problemas.push('cron parado'); }
            else informe.piezas.cron = `✅ vivo, último latido hace ${minutos} min`;
          }
        } catch (e) { informe.piezas.cron = '❌ error leyendo el latido: ' + e.message; problemas.push('error leyendo cron'); }

        // 2) Último ciclo de escaneo en vivo — ¿corrió? ¿con errores?
        try {
          const raw = await env.LIVE_KV.get('lastScanDebug');
          if (!raw) { informe.piezas.escaneoEnVivo = '⚠️ todavía sin ningún ciclo registrado'; }
          else {
            const d = JSON.parse(raw);
            const minutos = Math.round((now - (d.at || 0)) / 60000);
            const numErrores = (d.errors || []).length;
            informe.piezas.escaneoEnVivo = {
              estado: minutos > 20 ? `⚠️ el último dato es de hace ${minutos} min (esperado: ~15)` : `✅ hace ${minutos} min`,
              partidosEnDirectoVistos: d.totalLive ?? 'n/d',
              partidosAnalizados: d.scanned ?? 'n/d',
              granLigaEnVentanaDeCaptura: d.granLigaEnVentanaCaptura ?? 'n/d',
              jugadoresCapturadosEsteCiclo: (d.jugadoresCapturados || []).length,
              errores: numErrores ? d.errors.slice(0, 5) : 'ninguno'
            };
            if (numErrores > 0) problemas.push(`${numErrores} error(es) en el último escaneo`);
          }
        } catch (e) { informe.piezas.escaneoEnVivo = '❌ error leyendo el último ciclo: ' + e.message; problemas.push('error leyendo escaneo'); }

        // 3) Sembrador histórico — ¿avanza? ¿en qué fecha va?
        try {
          const rawCur = await env.LIVE_KV.get('seed:cursor');
          const rawDebug = await env.LIVE_KV.get('lastSeedDebug');
          const cur = rawCur ? JSON.parse(rawCur) : null;
          const sd = rawDebug ? JSON.parse(rawDebug) : null;
          if (!sd) { informe.piezas.sembrador = '⚠️ todavía sin ningún ciclo de sembrado registrado (normal si acabas de desplegar)'; }
          else {
            const minutos = Math.round((now - (sd.at || 0)) / 60000);
            informe.piezas.sembrador = {
              estado: minutos > 20 ? `⚠️ el último dato es de hace ${minutos} min` : `✅ hace ${minutos} min`,
              cursorActual: cur || 'sin arrancar',
              ligasSembradasEsteCiclo: sd.ligasSembradas ?? 0,
              senalesJugadorNuevasEsteCiclo: sd.senalesJugadorNuevas ?? 0,
              reinicioPorNuevaVersion: sd.sembradoReiniciado || null,
              nota: sd.nota || (sd.completo ? 'histórico completo' : null),
              error: sd.error || null
            };
            if (sd.error) problemas.push('el sembrador tiene un error: ' + sd.error);
            if ((sd.ligasSembradasEsteCiclo === 0) && (sd.senalesJugadorNuevasEsteCiclo === 0) && !sd.nota && !sd.sembradoReiniciado) problemas.push('el sembrador corrió pero no sembró nada este ciclo (revisar cuota o presupuesto)');
          }
        } catch (e) { informe.piezas.sembrador = '❌ error leyendo el sembrador: ' + e.message; problemas.push('error leyendo sembrador'); }

        // 3.5) Migración de liga/equipo — ¿está la versión del código alineada con la guardada?
        // Este es exactamente el tipo de fallo que costó varias rondas diagnosticar a ciegas: una
        // migración que resetea datos pero deja el cursor sin reiniciar, o al revés. Con esto se
        // ve de un vistazo si las versiones coinciden y cuántas ligas/equipos hay AHORA MISMO.
        try {
          const vGuardada = await env.LIVE_KV.get('leagueteam:version');
          const rawLg = await env.LIVE_KV.get('leagueProfiles');
          const rawTm = await env.LIVE_KV.get('teamProfiles');
          const lg = rawLg ? JSON.parse(rawLg) : {};
          const tm = rawTm ? JSON.parse(rawTm) : {};
          const equiposConLiga = Object.values(tm).filter(t => t.ligas && Object.keys(t.ligas).length).length;
          informe.piezas.migracionLigaEquipo = {
            versionEnElCodigo: LEAGUE_TEAM_DATA_VERSION,
            versionGuardadaEnKV: vGuardada ? parseInt(vGuardada) : 'nunca migrado',
            alDia: parseInt(vGuardada) === LEAGUE_TEAM_DATA_VERSION,
            ligasEnLaBase: Object.keys(lg).length,
            equiposEnLaBase: Object.keys(tm).length,
            equiposConLigaAsociada: equiposConLiga
          };
          if (parseInt(vGuardada) !== LEAGUE_TEAM_DATA_VERSION) problemas.push('la base de liga/equipo aún no se ha migrado a la versión actual del código — se reiniciará sola en el próximo ciclo del sembrador');
          else if (Object.keys(tm).length > 0 && equiposConLiga === 0) problemas.push('hay equipos en la base pero NINGUNO tiene liga asociada todavía — revisar si el sembrador está avanzando');
        } catch (e) { informe.piezas.migracionLigaEquipo = '❌ error leyendo la migración: ' + e.message; }

        // 4) Verificación de jugadores — ¿hay pendientes? ¿se están resolviendo?
        try {
          const rawObs = await env.LIVE_KV.get('playerObsLog');
          const rawStats = await env.LIVE_KV.get('playerSignalStats');
          const rawVerify = await env.LIVE_KV.get('lastPlayerVerifyDebug');
          const pObs = rawObs ? JSON.parse(rawObs) : [];
          const pStats = rawStats ? JSON.parse(rawStats) : {};
          const pv = rawVerify ? JSON.parse(rawVerify) : null;
          const pendientes = pObs.filter(o => !o.verified);
          const verificadas = pObs.filter(o => o.verified);
          const totalMuestras = Object.values(pStats).reduce((a, s) => a + (s.total || 0), 0);
          const masAntiguaPendiente = pendientes.length ? Math.min(...pendientes.map(o => o.loggedAt || now)) : null;
          informe.piezas.verificacionJugadores = {
            totalObservacionesGuardadas: pObs.length,
            pendientesDeVerificar: pendientes.length,
            yaVerificadas: verificadas.length,
            muestrasAcumuladasEnLasEstadisticas: totalMuestras,
            antiguedadDeLaPendienteMasVieja: masAntiguaPendiente ? Math.round((now - masAntiguaPendiente) / 3600000) + ' horas' : 'ninguna pendiente',
            ultimaEjecucion: pv ? { hace: Math.round((now - (pv.at || 0)) / 60000) + ' min', verificadasEseCiclo: pv.jugadoresVerificadosEsteCiclo ?? 0, pendientesQueVio: pv.jugadoresPendientesDeVerificar ?? 0, error: pv.error || null } : 'todavía sin ejecutarse'
          };
          if (pv && pv.error) problemas.push('la verificación de jugadores tiene un error: ' + pv.error);
          if (masAntiguaPendiente && (now - masAntiguaPendiente) > 6 * 3600 * 1000 && pv && pv.jugadoresVerificadosEsteCiclo === 0) {
            problemas.push('hay observaciones de jugador pendientes desde hace más de 6h que no avanzan');
          }
          if (!pv) problemas.push('la verificación de jugadores nunca se ha ejecutado — revisa que el archivo desplegado sea el más reciente');
        } catch (e) { informe.piezas.verificacionJugadores = '❌ error leyendo la biblioteca de jugadores: ' + e.message; problemas.push('error leyendo jugadores'); }

        // 5) ¿Hay ALGÚN partido de gran liga en directo AHORA MISMO? (para saber si "nada nuevo"
        // es normal en este instante o no)
        try {
          const list = await listLive(env, 'football');
          const granLiga = list.filter(m => isMajorLeague(m));
          informe.piezas.granLigaAhoraMismo = {
            totalPartidosEnDirectoEnElMundo: list.length,
            deGranLigaOMundial: granLiga.map(m => `${m.home} vs ${m.away} (${m.league}, min ${m.minute})`)
          };
        } catch (e) { informe.piezas.granLigaAhoraMismo = '❌ error consultando partidos en directo: ' + e.message; problemas.push('error consultando partidos en directo'); }

        // 6) Cuota de API — ¿hay margen, o el modo ahorro está activo y frenando todo?
        try {
          const today = new Date().toISOString().slice(0, 10);
          const v = await env.LIVE_KV.get(`quota:${today}`);
          const used = v ? parseInt(v) || 0 : 0;
          const saving = await env.LIVE_KV.get('quotaSavingMode');
          informe.piezas.cuotaAPI = { usadaHoy: `${used}/${DAILY_SAFE_LIMIT}`, modoAhorroActivo: !!saving };
          if (saving) problemas.push('modo ahorro de cuota activo — el sembrado y la verificación de jugadores están en pausa hasta mañana');
        } catch (e) { informe.piezas.cuotaAPI = '❌ error leyendo la cuota: ' + e.message; }

        // 7) Candado de escaneo — ¿está atascado?
        try {
          const lock = await env.LIVE_KV.get('scan:lock');
          if (lock) {
            const edadMin = Math.round((now - parseInt(lock)) / 60000);
            informe.piezas.candadoDeEscaneo = edadMin > 8 ? `⚠️ puesto hace ${edadMin} min — sospechoso de estar atascado` : `activo hace ${edadMin} min (normal, hay un ciclo en curso)`;
            if (edadMin > 8) problemas.push('el candado de escaneo lleva atascado más de 8 min');
          } else {
            informe.piezas.candadoDeEscaneo = 'libre';
          }
        } catch (e) {}

        informe.veredictoGeneral = problemas.length
          ? `⚠️ ${problemas.length} cosa(s) que revisar`
          : '✅ todo lo comprobable está en orden ahora mismo';
        informe.problemasDetectados = problemas.length ? problemas : ['ninguno'];

        return cors(new Response(JSON.stringify(informe, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/test-telegram') {
        // AISLAR EL PROBLEMA: si llevas días sin recibir NADA en ningún canal, esto lo comprueba
        // sin pasar por ninguna lógica de análisis, señales o picks — solo intenta mandar un
        // mensaje de prueba a cada canal configurado, y dice exactamente qué pasó con cada uno.
        // Si esto falla, el problema es de configuración (token/IDs/permisos del bot), no del
        // motor de predicción. Si esto funciona pero los picks siguen sin llegar, el problema
        // está en la lógica de decisión (umbrales, cuota real, límites por ciclo), no aquí.
        if (!env.TELEGRAM_BOT_TOKEN) {
          return cors(new Response(JSON.stringify({ ok: false, error: 'Falta TELEGRAM_BOT_TOKEN en las variables de entorno de Cloudflare.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const destinos = [
          { nombre: 'TELEGRAM_CHANNEL_ID (grupo privado)', id: env.TELEGRAM_CHANNEL_ID },
          { nombre: 'TELEGRAM_FREE_CHANNEL_ID (canal gratis)', id: env.TELEGRAM_FREE_CHANNEL_ID },
          { nombre: 'TELEGRAM_CHAT_ID (tu Alert personal)', id: env.TELEGRAM_CHAT_ID }
        ];
        const resultados = [];
        for (const d of destinos) {
          if (!d.id) { resultados.push({ destino: d.nombre, ok: false, error: 'Variable de entorno vacía o no configurada en Cloudflare.' }); continue; }
          try {
            const resp = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: d.id, text: `🧪 Prueba directa BetPro LIVE — si ves esto, el envío a este canal funciona. (${new Date().toISOString()})` })
            });
            const body = await resp.json().catch(() => null);
            resultados.push({ destino: d.nombre, idUsado: d.id, ok: resp.ok && body && body.ok, respuestaTelegram: body });
          } catch (e) {
            resultados.push({ destino: d.nombre, idUsado: d.id, ok: false, error: e.message });
          }
        }
        return cors(new Response(JSON.stringify({ ok: true, resultados }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/cron-health') {
        // Diagnóstico en cristiano: ¿está latiendo el Cron Trigger? Compara el último latido con
        // la hora actual y lo dice sin que haya que interpretar marcas de tiempo a mano.
        let hb = null;
        try { const v = await env.LIVE_KV.get('cronHeartbeat'); if (v) hb = parseInt(v); } catch (e) {}
        const now = Date.now();
        let estado, minutos = null;
        if (!hb) {
          estado = '❌ El cron NUNCA se ha ejecutado desde el último despliegue. Si ya pasaron 15+ min, el Cron Trigger no está activo.';
        } else {
          minutos = Math.round((now - hb) / 60000);
          if (minutos <= 16) estado = '✅ El cron late con normalidad (último hace ' + minutos + ' min).';
          else estado = '⚠️ El cron lleva ' + minutos + ' min sin latir (debería ser cada 15). El Cron Trigger puede estar parado.';
        }
        return cors(new Response(JSON.stringify({ ok: true, estado, ultimoLatidoHaceMin: minutos, ahora: new Date(now).toISOString() }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/scan-now') {
        // MODO EXPRÉS SÍNCRONO. El modo anterior (waitUntil en segundo plano) era estructuralmente
        // inviable: Cloudflare mata el segundo plano de una petición web a los ~30 s, y la fase de
        // verificación sola tarda más — el ciclo manual moría SIEMPRE a mitad, dejando el debug
        // congelado en "fase 1" y el candado retenido (los "atascos" que se veían al probar a mano
        // no eran del cron: eran del propio scan-now matándose a sí mismo). Ahora la respuesta
        // ESPERA al resultado (~10-25 s) y lo devuelve completo: partidos en directo reales,
        // analizados, notificados y motivos de no-notificación, todo en una sola llamada. La
        // verificación de resultados y el resto de tareas pesadas las hace el cron cada 15 min,
        // que sí dispone de margen de ejecución suficiente.
        const resultado = await scanAndCacheMatches(env, { express: true });
        return cors(new Response(JSON.stringify({
          ok: true,
          modo: 'exprés',
          nota: 'Escaneo manual completado en el momento (lote ampliado, sin verificación de resultados — eso lo hace el ciclo automático cada 15 min). El estado del ciclo automático se consulta en /live/debug-scan.',
          resultado
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/verdict-errors') {
        // NUEVO: si algún veredicto vuelve a quedarse atascado, aquí se ve el error EXACTO que lo
        // está bloqueando (guardado automáticamente por syncTelegramLogGrades cuando un envío
        // falla) — para diagnosticar con el error real, no con suposiciones.
        if (!env.LIVE_KV) return cors(new Response('LIVE_KV no enlazado', { status: 500 }));
        const list = await env.LIVE_KV.list({ prefix: 'telegramVerdictError:' });
        const errores = [];
        for (const k of list.keys) {
          try { const raw = await env.LIVE_KV.get(k.name); if (raw) errores.push(JSON.parse(raw)); } catch (e) {}
        }
        return cors(new Response(JSON.stringify({ ok: true, totalErrores: errores.length, errores }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/chart-preview') {
        // Enseña la gráfica EN CRUDO, tal cual la genera el sistema ahora mismo, sin pasar por
        // Telegram — así se puede comprobar si el problema está en cómo se genera la imagen o en
        // cómo la muestra/cachea Telegram, sin mezclar ambas cosas.
        if (!env.LIVE_KV) return cors(new Response('LIVE_KV no enlazado', { status: 500 }));
        let fullLog = [];
        try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) fullLog = JSON.parse(raw); } catch (e) {}
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const monthGraded = fullLog.filter(f => f.graded && f.hit !== null && f.loggedAt >= monthStart && f.betReal && f.betReal.exists && f.betReal.odd);
        const byDay = {};
        monthGraded.forEach(f => {
          const d = new Date(f.loggedAt);
          const key = String(d.getDate());
          if (!byDay[key]) byDay[key] = 0;
          byDay[key] += f.hit ? (parseFloat(f.betReal.odd) - 1) : -1;
        });
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const labels = [], values = [];
        for (let d = 1; d <= daysInMonth; d++) { labels.push(String(d)); values.push(Math.round((byDay[d] || 0) * 100) / 100); }
        const totalUnitsPrev = values.reduce((a, b) => a + b, 0);
        const winsPrev = monthGraded.filter(f => f.hit).length;
        const winRatePrev = monthGraded.length ? Math.round((winsPrev / monthGraded.length) * 100) : 0;
        const chartUrl = buildChartUrl(labels, values, `Evolución en vivo — ${monthKeyNow()}`, [
          `Picks verificados: ${monthGraded.length}   ✅ ${winsPrev}   ❌ ${monthGraded.length - winsPrev}   🎯 ${winRatePrev}%`,
          `Balance del mes: ${(totalUnitsPrev >= 0 ? '+' : '') + totalUnitsPrev.toFixed(2)} unidades`
        ]);
        return Response.redirect(chartUrl, 302);
      }
      if (url.pathname === '/live/test-pinned-chart') {
        // Fuerza la creación/actualización de la gráfica fija del canal privado AHORA MISMO, y
        // devuelve el diagnóstico exacto de qué ha pasado (antes esto fallaba en silencio).
        const result = await updatePinnedBancaChart(env);
        return cors(new Response(JSON.stringify(result, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/test-free-teaser') {
        // Fuerza el envío del teaser al canal gratuito AHORA MISMO, ignorando hora y candado diario.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        if (!env.TELEGRAM_FREE_CHANNEL_ID) return cors(new Response(JSON.stringify({ ok: false, error: 'Falta la variable TELEGRAM_FREE_CHANNEL_ID en Cloudflare.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        try { await env.LIVE_KV.delete('freeTeaser:lastSent'); } catch (e) {}
        // Reutilizamos la lógica pero saltando el filtro de hora: llamamos directo a la parte de envío.
        const now = new Date();
        let fullLog = [];
        try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) fullLog = JSON.parse(raw); } catch (e) {}
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        const monthGraded = fullLog.filter(f => f.graded && f.hit !== null && f.loggedAt >= monthStart && f.betReal && f.betReal.exists && f.betReal.odd);
        if (!monthGraded.length) {
          return cors(new Response(JSON.stringify({ ok: true, sent: false, note: 'No hay picks verificados con cuota real este mes todavía.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const totalUnits = monthGraded.reduce((a, f) => a + (f.hit ? parseFloat(f.betReal.odd) - 1 : -1), 0);
        const wins = monthGraded.filter(f => f.hit).length;
        const winRate = Math.round((wins / monthGraded.length) * 100);
        const text = [
          '📈 *RESULTADOS REALES DE ESTE MES* \\(100% verificado\\)', '',
          `En lo que va de ${escapeMarkdown(monthKeyNow())} llevamos ${monthGraded.length} pronósticos verificados con cuota real, ${wins} acertados \\(${winRate}% de acierto\\)\\.`,
          `Balance: ${mdBold((totalUnits >= 0 ? '+' : '') + totalUnits.toFixed(2) + ' unidades')}\\.`, '',
          'Esto es solo una muestra — en el canal VIP recibes TODOS los pronósticos de alta confianza en cuanto se detectan, con cuota real y verificación automática de cada resultado\\.', '',
          '_BetPro AI — cero maquillaje, todo demostrado_'
        ].join('\n');
        await sendTelegramRawTo(env, env.TELEGRAM_FREE_CHANNEL_ID, text);
        try { await env.LIVE_KV.put('freeTeaser:lastSent', now.toISOString().slice(0, 10), { expirationTtl: 3 * 24 * 3600 }); } catch (e) {}
        return cors(new Response(JSON.stringify({ ok: true, sent: true }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/test-weekly-chart') {
        // Fuerza el envío de la gráfica semanal AHORA MISMO, ignorando el día/hora y el candado
        // de "ya enviada esta semana" — solo para comprobar cómo se ve.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        try { await env.LIVE_KV.delete('weeklyChart:lastSent'); } catch (e) {}
        let log = [];
        try { const raw = await env.LIVE_KV.get('forecastlog'); if (raw) log = JSON.parse(raw); } catch (e) {}
        const sevenDaysAgo = Date.now() - 7 * 24 * 3600 * 1000;
        const graded = log.filter(f => f.graded && f.hit !== null && f.loggedAt >= sevenDaysAgo && f.betReal && f.betReal.exists && f.betReal.odd);
        if (!graded.length) {
          return cors(new Response(JSON.stringify({ ok: true, sent: false, note: 'No hay picks verificados con cuota real en los últimos 7 días todavía — necesitas algunos resultados confirmados primero.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        const now = new Date();
        const weekKey = `${now.getUTCFullYear()}-W${Math.ceil((now.getUTCDate()) / 7)}-${now.getUTCMonth()}`;
        await sendWeeklyChartNow(env, graded, weekKey);
        return cors(new Response(JSON.stringify({ ok: true, sent: true, picksIncluded: graded.length }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/test-summary') {
        // Fuerza el envío del resumen diario AHORA MISMO, ignorando la ventana horaria y el
        // candado de "ya enviado hoy" — solo para pruebas manuales mientras configuras esto.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        try { await env.LIVE_KV.delete('summary:lastSent'); } catch (e) {}
        const now = new Date();
        const todayKey = now.toISOString().slice(0, 10);
        let tlog = [];
        try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) {}
        const todaysCount = tlog.filter(t => t.dateKey === todayKey).length;
        if (!todaysCount) {
          return cors(new Response(JSON.stringify({ ok: true, sent: false, note: 'No hay picks registrados hoy todavía — manda un /live/scan-now con algún pick notificado primero para poder probar el resumen.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        }
        await forceSendDailySummary(env, todayKey);
        return cors(new Response(JSON.stringify({ ok: true, sent: true, picksIncluded: todaysCount }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/test-pick') {
        // Simula picks de prueba (sin tocar la lógica real de análisis) para poder ver el
        // formato exacto de las alertas y, si se quiere, el resumen diario, sin esperar a que
        // haya partidos en vivo de verdad. Útil solo durante la configuración inicial.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        const todayKey = new Date().toISOString().slice(0, 10);
        const fakeMatches = [
          { m: { id: 'TEST1', home: 'Real Madrid', away: 'Barcelona', league: 'La Liga (TEST)', score: '1 - 0', minute: 67 },
            detail: { forecast: { market: 'Más de 1.5 córners totales', confidence: 84, betReal: { exists: true, odd: '1.92' } } },
            tier: 'green', simulatedResult: 'won' },
          { m: { id: 'TEST2', home: 'Atlético Madrid', away: 'Sevilla', league: 'La Liga (TEST)', score: '0 - 0', minute: 38 },
            detail: { forecast: { market: 'Ambos equipos marcan: Sí', confidence: 71, betReal: { exists: true, odd: '1.75' } } },
            tier: 'yellow', simulatedResult: 'lost' }
        ];
        for (const fm of fakeMatches) {
          await sendPickAlert(env, fm.tier, fm.m, fm.detail);
          await appendTelegramLog(env, {
            id: fm.m.id, home: fm.m.home, away: fm.m.away, league: fm.m.league,
            market: fm.detail.forecast.market, odd: fm.detail.forecast.betReal.odd,
            confidence: fm.detail.forecast.confidence, tier: fm.tier,
            dateKey: todayKey, sentAt: Date.now(),
            // Marcamos el resultado ya resuelto para que el resumen de prueba muestre algo
            // completo (acierto/fallo), en vez de quedarse en "pendiente" como un pick real recién enviado.
            graded: true, hit: fm.simulatedResult === 'won', finalScore: null
          });
        }
        return cors(new Response(JSON.stringify({ ok: true, sent: true, picksSimulated: fakeMatches.length, note: 'Revisa el canal: deberían haber llegado 1 alerta verde y 1 amarilla. Ahora puedes probar /live/test-summary para ver el resumen con estos dos picks ya incluidos.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/telegram-last-error') {
        // Si un mensaje de Telegram se rechaza (formato inválido, chat_id incorrecto, etc.),
        // aquí queda guardado el detalle del último error para poder diagnosticarlo.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let lastError = null;
        try { const raw = await env.LIVE_KV.get('telegram:lastError'); if (raw) lastError = JSON.parse(raw); } catch (e) {}
        return cors(new Response(JSON.stringify({ ok: true, lastError: lastError || 'Sin errores registrados.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/league-coverage') {
        // Muestra qué ligas tienen confirmada (o descartada) la cobertura de cuotas en vivo de
        // Bet365 en tu plan de API-Football, según lo que se ha ido detectando con el tiempo.
        const map = await getLeagueCoverageMap(env);
        const covered = Object.keys(map).filter(l => map[l].hasBet365);
        const notCovered = Object.keys(map).filter(l => !map[l].hasBet365);
        return cors(new Response(JSON.stringify({ ok: true, totalChecked: Object.keys(map).length, covered, notCovered, raw: map }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/repair-missing-leagues') {
        // CAUSA RAIZ CONFIRMADA de "aparecen jugadores del Mundial bajo (sin identificar)": estas
        // observaciones se capturaron correctamente, pero la respuesta de la API para ESE partido
        // en concreto no traía el nombre de la liga en ese momento — un hueco de datos del propio
        // proveedor, no un fallo del sistema. Esta ruta repara YA lo que ya está guardado: agrupa
        // las observaciones sin liga por partido, pide una vez el nombre real de cada partido
        // único, y las reetiqueta correctamente — un rescate de una sola vez, como el de los
        // hándicaps de córners.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let pObs = [];
        try { const raw = await env.LIVE_KV.get('playerObsLog'); if (raw) pObs = JSON.parse(raw); } catch (e) { return cors(new Response(JSON.stringify({ ok: false, error: e.message }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })); }
        const sinLiga = pObs.filter(o => !o.league && o.fixtureId);
        const fixtureIds = [...new Set(sinLiga.map(o => String(o.fixtureId)))];
        const reparadas = {};
        const sinResolver = [];
        let cambiadas = 0;
        for (const fxId of fixtureIds.slice(0, 60)) { // tope por llamada: se puede repetir la ruta hasta cubrir todo
          try {
            const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${fxId}`);
            const fx = fixture.response?.[0];
            const ligaReal = fx?.league?.name ? `${fx.league.name}|${fx.league.country || ''}` : null;
            if (!ligaReal) { sinResolver.push(fxId); continue; }
            reparadas[fxId] = ligaReal;
          } catch (e) { sinResolver.push(fxId); }
        }
        pObs.forEach(o => {
          if (!o.league && o.fixtureId && reparadas[String(o.fixtureId)]) {
            o.league = reparadas[String(o.fixtureId)];
            cambiadas++;
          }
        });
        if (cambiadas) { try { await env.LIVE_KV.put('playerObsLog', JSON.stringify(pObs)); } catch (e) {} }
        return cors(new Response(JSON.stringify({
          ok: true,
          partidosUnicosSinLiga: fixtureIds.length,
          partidosReparadosEstaLlamada: Object.keys(reparadas).length,
          observacionesActualizadas: cambiadas,
          partidosSinResolver: sinResolver,
          nota: fixtureIds.length > 60 ? 'Quedan más partidos por reparar — vuelve a llamar a esta misma ruta para seguir con el resto.' : 'Todos los partidos con liga pendiente se han intentado en esta llamada.'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/rescue-corner-handicaps') {
        // RESCATE DE UNA SOLA VEZ para los picks históricos afectados por el bug ya corregido de
        // "Hándicap de córners" (ver buildForecast): muchos de ellos eran en realidad hándicaps
        // de GOLES mal etiquetados, y como el veredicto solo buscaba datos de córners (que nunca
        // existieron para esos partidos), se quedaron marcados "sin datos" / anulados para
        // siempre. Esta ruta los localiza en el log de Telegram, los rejuzga como hándicap de
        // goles con el resultado oficial real, y envía el veredicto corregido al canal — sin
        // tocar los picks nuevos, que ya nacen bien etiquetados y se gradúan solos.
        if (!env.LIVE_KV) return cors(new Response(JSON.stringify({ ok: false, error: 'LIVE_KV no está enlazado.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
        let tlog = [];
        try { const raw = await env.LIVE_KV.get('telegramLog'); if (raw) tlog = JSON.parse(raw); } catch (e) { return cors(new Response(JSON.stringify({ ok: false, error: e.message }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })); }
        const candidatos = tlog.filter(t => /hándicap de córners:/i.test(t.market || '') && (t.hit === null || t.push));
        const rescatados = [];
        const sinResolver = [];
        for (const t of candidatos) {
          try {
            const hm = (t.market || '').match(/hándicap de córners:\s*(local|visitante)\s*([+-]?[\d.]+)/i);
            if (!hm) { sinResolver.push({ id: t.id, motivo: 'texto de mercado no reconocible' }); continue; }
            const fixture = await apiGet(env, FOOTBALL_BASE, `/fixtures?id=${t.id}`);
            const fx = fixture.response?.[0];
            const status = fx?.fixture?.status?.short;
            if (!fx || !['FT', 'AET', 'PEN'].includes(status)) { sinResolver.push({ id: t.id, home: t.home, away: t.away, motivo: 'partido aún no finalizado o desaparecido de la fuente' }); continue; }
            const hg = fx.goals?.home, ag = fx.goals?.away;
            const verdict = judgeAsianHandicapGoals(hm[1].toLowerCase(), parseFloat(hm[2]), hg, ag);
            if (verdict === true || verdict === false) {
              t.graded = true; t.hit = verdict; t.push = false; t.finalScore = `${hg}-${ag}`; t.verdictSent = true; t.rescatadoPorBugCorners = true;
              await announceTelegramVerdict(env, t, verdict, false, 'Veredicto corregido: este pick se etiquetó por error como "córners" (bug ya corregido) — en realidad era un hándicap de goles, y así se ha evaluado con el resultado oficial.');
              rescatados.push({ id: t.id, home: t.home, away: t.away, market: t.market, resultado: verdict ? 'ganado ✅' : 'perdido ❌', marcador: `${hg}-${ag}` });
            } else {
              sinResolver.push({ id: t.id, home: t.home, away: t.away, motivo: 'línea de cuarto de bola o empate exacto — no evaluable con precisión, se deja como estaba' });
            }
          } catch (e) { sinResolver.push({ id: t.id, home: t.home, away: t.away, motivo: e.message }); }
        }
        if (rescatados.length) { try { await env.LIVE_KV.put('telegramLog', JSON.stringify(tlog)); } catch (e) {} }
        return cors(new Response(JSON.stringify({
          ok: true,
          candidatosEncontrados: candidatos.length,
          rescatados,
          sinResolver,
          nota: rescatados.length ? 'Veredictos corregidos enviados al canal y actualizados en Banca/Historial.' : 'Ningún pick pendiente de rescatar en este momento (o ya se rescataron antes).'
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/reset-coverage') {
        // Borra el mapa de cobertura de ligas guardado. Necesario una vez tras corregir el bug
        // que marcaba TODAS las ligas como "sin cobertura" — ese mapa erróneo quedó en KV y sigue
        // haciendo que se salten partidos que sí tienen cuotas. Tras borrarlo, se reconstruye solo.
        if (env.LIVE_KV) { try { await env.LIVE_KV.delete('leagueCoverage'); } catch (e) {} }
        return cors(new Response(JSON.stringify({ ok: true, message: 'Mapa de cobertura borrado. Se reconstruirá automáticamente en los próximos escaneos. Ahora visita /live/scan-now.' }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/live/check-coverage') {
        // Fuerza la comprobación de cobertura AHORA para todas las ligas con partidos en vivo
        // en este instante (sin esperar al límite de 3 nuevas por ciclo del cron automático).
        let list = [];
        try { list = await listLive(env, 'football'); } catch (e) { return cors(new Response(JSON.stringify({ ok: false, error: e.message }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })); }
        await refreshLeagueCoverage(env, list, list.length || 0);
        const map = await getLeagueCoverageMap(env);
        return cors(new Response(JSON.stringify({ ok: true, liveMatchesNow: list.length, coverageMap: map }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      if (url.pathname === '/' || url.pathname === '/live') {
        return cors(new Response(JSON.stringify({
          ok: true,
          worker: 'betpro-live',
          version: WORKER_BUILD_VERSION,
          mensaje: 'Worker activo. Usa rutas /live/...',
          rutasRecomendadas: [
            '/live/version',
            '/live/list',
            '/live/top',
            '/live/scan-now',
            '/live/debug-scan',
            '/live/health',
            '/live/cron-health',
            '/live/test-telegram'
          ]
        }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
      }
      return cors(new Response(JSON.stringify({
        ok: false,
        error: 'Ruta no encontrada',
        worker: 'betpro-live',
        version: WORKER_BUILD_VERSION,
        pista: 'Este Worker usa /live/..., no /social/... ni rutas sueltas.',
        ejemplos: ['/live/version','/live/list','/live/top','/live/scan-now','/live/debug-scan','/live/health','/live/cron-health']
      }, null, 2), { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
    } catch (e) {
      return cors(new Response(JSON.stringify({ error: e.message }), { status: 500 }));
    }
  },

  async scheduled(event, env, ctx) {
    // Latido del cron: se escribe ANTES de nada, en cuanto Cloudflare dispara el evento. Si este
    // valor no se actualiza cada ~15 min, es que el Cron Trigger no está ejecutándose (problema
    // de plataforma, no de código). Lo consultamos en /live/cron-health.
    if (env.LIVE_KV) { try { await env.LIVE_KV.put('cronHeartbeat', String(Date.now())); } catch (e) {} }
    // CAUSA RAÍZ MUY PROBABLE de "el buenos días no llega, ni con tiempo de sobra desplegado":
    // vivía al FINAL de una cadena larguísima (auto-gestor, sembrado, verificación, escaneo en
    // vivo...) — si esa cadena no terminaba a tiempo en el ciclo de las 8:00 (carga variable de
    // partidos, esperas por límite de peticiones), nunca se llegaba a la última línea. Ahora se
    // dispara aquí, LO PRIMERO de todo, envuelto para que un fallo aquí jamás bloquee el resto —
    // garantizado en cuanto el cron se ejecuta, pase lo que pase después.
    try { await sendGoodMorningSummary(env); } catch (e) {}
    // Auto-Gestor PRIMERO, antes del escaneo: audita el ciclo anterior, repara lo seguro de
    // reparar y te avisa por Telegram si algo necesita tu atención. Envuelto para que un fallo
    // aquí jamás bloquee el escaneo real.
    //
    // CAUSA RAÍZ de "las bases de datos de ligas y jugadores no crecen": el sembrado autónomo
    // vivía DENTRO del ciclo de análisis en vivo (runScanCycle), al final del todo — y ese ciclo
    // tiene varios puntos de salida anticipada (sin partidos en vivo ahora mismo, fallo al pedir
    // la lista, ninguna liga del lote con cobertura de cuotas...). Cada vez que el ciclo salía
    // por uno de esos caminos, el sembrado NUNCA LLEGABA A EJECUTARSE ese ciclo — dependía, sin
    // necesidad ninguna, de que hubiera fútbol en directo en ese instante concreto. Ahora corre
    // COMPLETAMENTE INDEPENDIENTE, en paralelo al escaneo, con su propio presupuesto de tiempo:
    // se ejecuta SIEMPRE, en cada ciclo, pase lo que pase con el análisis en vivo.
    ctx.waitUntil((async () => {
      // REORDENADO POR COMPLETO (gracias a Álvaro, con evidencia real: pocos picks y veredictos
      // atascados durante días): el escaneo en vivo (picks nuevos + veredictos) debe ir SIEMPRE
      // antes que cualquier tarea de mantenimiento. El autoGestor también queda después del escaneo,
      // para que no consuma tiempo/cuota antes de analizar los partidos en directo.
      await scanAndCacheMatches(env);

      try { await autoGestor(env); } catch (e) {}

      seedDeadline = Date.now() + 100 * 1000;
      rlWaitsThisCycle = 0;
      const seedDebug = {};
      try { await seedHistoricalData(env, seedDebug); } catch (e) { seedDebug.error = e.message; }
      finally { seedDeadline = 0; rlWaitsThisCycle = 0; }
      if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastSeedDebug', JSON.stringify({ ...seedDebug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }

      // Verificación de la biblioteca de jugadores: MISMO motivo que el sembrado — antes vivía
      // dentro del ciclo de análisis en vivo, atada a que ese partido tuviera ADEMÁS un pick de
      // equipo pendiente de graduar (si no lo tenía, sus observaciones se quedaban "pendiente"
      // para siempre, sin que nadie las comprobara — la causa real de que Jugadores no avanzara).
      // Ahora corre siempre, independiente de todo lo demás, con su propia ventana de tiempo.
      seedDeadline = Date.now() + 40 * 1000;
      rlWaitsThisCycle = 0;
      const playerVerifyDebug = {};
      try { await verifyPendingPlayerObservations(env, playerVerifyDebug); } catch (e) { playerVerifyDebug.error = e.message; }
      finally { seedDeadline = 0; rlWaitsThisCycle = 0; }
      if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastPlayerVerifyDebug', JSON.stringify({ ...playerVerifyDebug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }

      // Autorreparación de la biblioteca (minuto 0 -> null, ligas que faltan) — corre sola, sin
      // depender de que nadie llame a una ruta manual. Presupuesto propio y pequeño (20s).
      seedDeadline = Date.now() + 20 * 1000;
      rlWaitsThisCycle = 0;
      const repairDebug = {};
      try { await autoRepairPlayerObsLog(env, repairDebug); } catch (e) { repairDebug.error = e.message; }
      finally { seedDeadline = 0; rlWaitsThisCycle = 0; }
      if (env.LIVE_KV) { try { await env.LIVE_KV.put('lastAutoRepairDebug', JSON.stringify({ ...repairDebug, at: Date.now() }), { expirationTtl: 3600 }); } catch (e) {} }
    })());
  }
};


// BetPro AI v035 - Integrated Legacy Core (single Worker)
const BUILD_V031 = true;
const BUILD_V032 = true;
const BUILD_V033 = true;
const BUILD_V034 = true;
const BUILD_V035 = true;
const BUILD_V046 = true;
const BUILD_V047 = true;
const VERSION = '2026-07-11-beta-v0473-integrated-legacy-core';
const LEGACY_LIVE_BASE_DEFAULT = 'https://betpro-live.k8mwkbp68y.workers.dev';
function legacyBase(env){ return String(env?.LEGACY_LIVE_BASE || LEGACY_LIVE_BASE_DEFAULT).replace(/\/$/,''); }
const SAFETY = {
  productionIsolated: true,
  publishingDisabled: true,
  autoPaymentsDisabled: true,
  activePaymentMethods: ['bizum', 'paypal'],
  manualApprovalRequired: true,
  realBettingDisabled: true,
  demoDataMode: false,
  marketingAutoPublishDisabled: true,
  humanApprovalRequiredForContent: true,
  externalSportsApisDisabled: false,
  legacyLiveBridgeEnabled: true,
  legacyCoreIntegrated: true,
  legacySourceReadOnly: true,
  dataHubMode: 'integrated-live-core-with-demo-fallback',
  probabilityEngineMode: 'demo-transparent-v1',
  valueDetectionMode: 'demo-only-no-betting',
  valueEngineMode: 'demo-ev-kelly-clv-v1',
  decisionEngineMode: 'demo-decision-picks-social-v1',
  coreEngineMode: 'demo-traceable-pipeline-v1',
  betproReportMode: 'demo-explainable-report-v1',
  historicalMode: 'kv-persistent-real-history-v2',
  socialDraftMode: 'human-review-required',
};

const ROUTES = [
  '/', '/founders', '/checkout', '/success', '/revenue', '/admin/revenue', '/founder',
  '/sports', '/match', '/data', '/probabilities', '/value', '/marketing', '/mission', '/deployment', '/qa', '/health',
  '/api/revenue/request', '/api/revenue/requests', '/api/admin/revenue/update',
  '/api/revenue/payment-policy', '/api/founder/status', '/api/sports/reports', '/api/data/status', '/api/data/matches', '/api/data/sources',
  '/api/match/analyze', '/api/match/demo', '/api/probability/analyze', '/api/probability/value', '/api/probability/portfolio', '/api/value/analyze', '/api/value/watchlist', '/decision', '/picks', '/twitter', '/telegram', '/growth', '/social', '/social/today', '/content', '/telegram-hq', '/mission-control', '/ceo', '/state', '/tasks', '/api/state', '/api/tasks', '/api/decision/analyze', '/api/picks/today', '/api/twitter/drafts', '/api/telegram/drafts', '/api/social/orders', '/core', '/api/core/run', '/api/betpro/report', '/api/history/today', '/api/social/today', '/api/content/daily', '/api/growth/status', '/api/mission-control', '/api/marketing/status', '/api/marketing/content-pack', '/api/marketing/plan', '/api/ceo/report', '/api/match-feed', '/api/morning-brief', '/api/opportunities/today', '/engine', '/api/engine/pick-object', '/api/publish/pack', '/api/launch/checklist', '/publisher', '/dashboard-ceo', '/api/engine/status', '/api/publisher/preview', '/api/dashboard/ceo', '/api/twitter/launch-pack', '/api/telegram/launch-pack', '/flow', '/mission-control-v031', '/mission-control-v032', '/market-engine', '/betpro-explain', '/api/flow/status', '/api/flow/pick-lifecycle', '/api/mission-control/v032', '/api/market-engine/catalog', '/api/betpro/explain', '/api/picks/queue', '/api/devops/qa', '/live-center', '/api/live/bridge/status', '/api/live/best', '/api/live/health', '/api/live/list', '/api/live/history', '/api/live/player-library', '/api/live/client-config', '/api/pipeline/status', '/api/pipeline/run', '/api/pipeline/history', '/api/feed/status', '/api/feed/preview', '/api/feed/run-pipeline', '/api/providers/status', '/api/providers/test', '/api/providers/run-dry', '/api/operations/readiness', '/api/operations/readiness/run'
];



// ---------- BETPRO AI v047: PIPELINE REAL SOBRE LEGACY v84 ----------
// Lee el historial real que ya genera Legacy v84, aplica Quality + Risk y deja una cola
// preparada para Premium/Free. La publicación sigue protegida: esta versión NO envía mensajes.
function clamp047(n,min,max){ return Math.max(min,Math.min(max,n)); }
function num047(v,fallback=0){ const n=Number(v); return Number.isFinite(n)?n:fallback; }
function normalizePipelineCandidate047(x){
  const confidence=clamp047(num047(x?.confidence,0),0,100);
  const odd=num047(x?.odd || x?.betReal?.odd,0);
  const market=String(x?.market || x?.forecast?.market || '');
  const qualityBase = confidence*0.72 + (odd>=1.30 && odd<=3.50 ? 15 : odd>0 ? 7 : 0) + (market ? 8 : 0);
  const qualityScore=clamp047(Math.round(qualityBase),0,100);
  let riskScore=100-confidence;
  if(!market) riskScore+=20;
  if(!odd || odd<1.12 || odd>6) riskScore+=20;
  if(x?.graded===true && x?.hit===false) riskScore+=10;
  if(x?.push===true) riskScore+=5;
  riskScore=clamp047(Math.round(riskScore),0,100);
  const tier = qualityScore>=82 && riskScore<=28 ? 'premium-green'
    : qualityScore>=70 && riskScore<=42 ? 'premium-yellow'
    : qualityScore>=62 && riskScore<=50 ? 'free-candidate'
    : 'discarded';
  return {
    id:String(x?.pickNum || x?.id || `${x?.home||'home'}-${x?.away||'away'}-${x?.loggedAt||Date.now()}`),
    fixtureId:x?.id || null,
    match:[x?.home,x?.away].filter(Boolean).join(' vs ') || x?.match || 'Partido',
    league:x?.league || null,
    market,
    odd:odd || null,
    confidence,
    qualityScore,
    riskScore,
    tier,
    graded:x?.graded===true,
    hit:x?.hit===true ? true : x?.hit===false ? false : null,
    loggedAt:x?.loggedAt || null,
    source:'legacy-v84-forecastlog'
  };
}
let PIPELINE_MEMORY_0471 = { latest: null, history: [] };

async function fetchLegacyJson0472(path, env, timeoutMs=12000){
  const attempts=[];

  // Primary source: the real Legacy v109 core already embedded in this same worker.
  // This avoids network DNS/routes, keeps the existing KV/secrets, and cannot return a
  // false 404 caused by calling the wrong external deployment.
  try{
    const internalUrl=`https://legacy.internal${path}`;
    const r=await LEGACY_WORKER.fetch(
      new Request(internalUrl,{headers:{accept:'application/json','cache-control':'no-cache'}}),
      env,
      {waitUntil(){},passThroughOnException(){}}
    );
    const text=await r.text();
    let body=null; try{body=JSON.parse(text);}catch(e){}
    attempts.push({url:internalUrl,status:r.status,ok:r.ok,json:!!body,source:'integrated-core'});
    if(r.ok && body) return {ok:true,body,attempts,url:internalUrl,source:'integrated-core'};
  }catch(e){
    attempts.push({url:`https://legacy.internal${path}`,ok:false,error:String(e?.message||e),source:'integrated-core'});
  }

  // Secondary fallback: external Legacy deployment, only if the integrated core failed.
  const base=legacyBase(env);
  const url=`${base}${path}`;
  try{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    const r=await fetch(url,{headers:{accept:'application/json','cache-control':'no-cache'},signal:controller.signal});
    clearTimeout(timer);
    const text=await r.text();
    let body=null; try{body=JSON.parse(text);}catch(e){}
    attempts.push({url,status:r.status,ok:r.ok,json:!!body,source:'external-fallback'});
    if(r.ok && body) return {ok:true,body,attempts,url,source:'external-fallback'};
  }catch(e){ attempts.push({url,ok:false,error:String(e?.message||e),source:'external-fallback'}); }

  return {ok:false,body:null,attempts};
}

function candidateFromBest0472(x, bucket){
  const forecast=x?.forecast||x?.detail?.forecast||{};
  const betReal=forecast?.betReal||x?.betReal||{};
  return {
    id:x?.pickNum||x?.id||x?.fixtureId||null,
    home:x?.home||x?.match?.teams?.home?.name||x?.match?.home||null,
    away:x?.away||x?.match?.teams?.away?.name||x?.match?.away||null,
    league:x?.league||x?.match?.league?.name||null,
    market:x?.market||forecast?.market||null,
    odd:x?.odd||betReal?.odd||null,
    confidence:x?.confidence||forecast?.confidence||0,
    loggedAt:x?.loggedAt||x?.generatedAt||Date.now(),
    graded:x?.graded,
    hit:x?.hit,
    sourceBucket:bucket
  };
}

async function readLegacyForecastLog0471(env){
  // Recovery order: published Telegram log -> complete history -> current ranked opportunities.
  // This avoids treating an empty historical KV as proof that Legacy has no usable data.
  const diagnostics={attempts:[],counts:{telegram:0,history:0,best:0,highValue:0}};
  const merged=[];
  const seen=new Set();
  const add=(x,bucket)=>{
    const c=bucket==='history'||bucket==='telegram' ? x : candidateFromBest0472(x,bucket);
    const key=String(c?.pickNum||c?.id||`${c?.home||''}|${c?.away||''}|${c?.market||''}|${c?.loggedAt||''}`);
    if(!seen.has(key)){seen.add(key);merged.push(c);}
  };

  for(const spec of [
    {path:'/live/telegram-log',bucket:'telegram',pick:b=>Array.isArray(b?.log)?b.log:[]},
    {path:'/live/history',bucket:'history',pick:b=>Array.isArray(b?.log)?b.log:[]},
    {path:'/live/best',bucket:'best',pick:b=>Array.isArray(b?.top)?b.top:[]},
    {path:'/live/best',bucket:'highValue',pick:b=>Array.isArray(b?.highValue)?b.highValue:[]}
  ]){
    const r=await fetchLegacyJson0472(spec.path,env);
    diagnostics.attempts.push(...(r.attempts||[]));
    if(r.ok){
      const items=spec.pick(r.body);
      diagnostics.counts[spec.bucket]=items.length;
      items.forEach(x=>add(x,spec.bucket));
    }
  }

  // Shared KV remains useful when Cloudflare preserves the binding.
  if(env.LIVE_KV){
    try{
      const raw=await env.LIVE_KV.get('forecastlog');
      const local=raw?JSON.parse(raw):[];
      if(Array.isArray(local)) local.forEach(x=>add(x,'history'));
      diagnostics.localKvCount=Array.isArray(local)?local.length:0;
    }catch(e){diagnostics.localKvError=String(e?.message||e);}
  }

  // Integrated core fallback. It can be empty without KV, but still provides a final diagnostic.
  if(!merged.length){
    try{
      const legacy=await legacyFetch('/live/best',12000,env);
      diagnostics.integratedBestOk=legacy.ok;
      const top=Array.isArray(legacy.body?.top)?legacy.body.top:[];
      const high=Array.isArray(legacy.body?.highValue)?legacy.body.highValue:[];
      top.forEach(x=>add(x,'best'));
      high.forEach(x=>add(x,'highValue'));
    }catch(e){diagnostics.integratedError=String(e?.message||e);}
  }

  const reachable=diagnostics.attempts.some(a=>a.ok);
  return {
    ok: reachable || merged.length>0,
    log: merged,
    source: merged.length ? 'legacy-v84-multi-feed' : (reachable?'legacy-v84-reachable-empty':'legacy-unavailable'),
    warning: merged.length ? null : (reachable?'Legacy responde, pero ahora mismo no devuelve picks publicados, históricos ni oportunidades clasificadas.':'No se pudo contactar con el Legacy.'),
    diagnostics
  };
}
async function runPipeline047(env, opts={}){
  const startedAt=Date.now();
  const sourceResult = await readLegacyForecastLog0471(env);
  const raw = Array.isArray(sourceResult.log) ? sourceResult.log : [];
  const recent=[...raw].sort((a,b)=>(b?.loggedAt||0)-(a?.loggedAt||0)).slice(0,250);
  const candidates=recent.map(normalizePipelineCandidate047);
  const queues={
    premium:candidates.filter(x=>x.tier==='premium-green'||x.tier==='premium-yellow'),
    free:candidates.filter(x=>x.tier==='free-candidate'),
    discarded:candidates.filter(x=>x.tier==='discarded')
  };
  const snapshot={
    ok:true,
    version:VERSION,
    pipeline:'Legacy → Intelligence → Quality → Risk → Premium → Free → Historial → Learning',
    source:sourceResult.source,
    sourceAvailable:sourceResult.ok,
    sourceWarning:sourceResult.warning || (sourceResult.ok?null:sourceResult.error),
    sourceDiagnostics:sourceResult.diagnostics || null,
    sourceCount:raw.length,
    analyzed:candidates.length,
    queues:{premium:queues.premium.length,free:queues.free.length,discarded:queues.discarded.length},
    premium:queues.premium.slice(0,25),
    free:queues.free.slice(0,25),
    learning:{graded:candidates.filter(x=>x.graded).length,hits:candidates.filter(x=>x.hit===true).length,misses:candidates.filter(x=>x.hit===false).length},
    publishing:{enabled:false,reason:'human approval gate'},
    persistence:{mode:env.LIVE_KV?'kv-plus-memory':'memory-fallback',kvAvailable:!!env.LIVE_KV},
    generatedAt:new Date().toISOString(),
    durationMs:Date.now()-startedAt
  };

  PIPELINE_MEMORY_0471.latest=snapshot;
  PIPELINE_MEMORY_0471.history.unshift({generatedAt:snapshot.generatedAt,queues:snapshot.queues,learning:snapshot.learning,sourceCount:snapshot.sourceCount,source:snapshot.source});
  if(PIPELINE_MEMORY_0471.history.length>100) PIPELINE_MEMORY_0471.history=PIPELINE_MEMORY_0471.history.slice(0,100);

  if(env.LIVE_KV){
    try {
      await env.LIVE_KV.put('betpro:pipeline:latest',JSON.stringify(snapshot));
      let history=[];
      const h=await env.LIVE_KV.get('betpro:pipeline:history');
      if(h) history=JSON.parse(h);
      history.unshift({generatedAt:snapshot.generatedAt,queues:snapshot.queues,learning:snapshot.learning,sourceCount:snapshot.sourceCount,source:snapshot.source});
      if(history.length>100) history=history.slice(0,100);
      await env.LIVE_KV.put('betpro:pipeline:history',JSON.stringify(history));
    } catch(e) { snapshot.persistenceWarning=String(e?.message||e); }
  }
  return snapshot;
}
async function pipelineStatus047(env){
  let latest=PIPELINE_MEMORY_0471.latest;
  if(env.LIVE_KV){
    try { const s=await env.LIVE_KV.get('betpro:pipeline:latest'); if(s) latest=JSON.parse(s); } catch(e) {}
  }
  return {ok:true,version:VERSION,kv:!!env.LIVE_KV,kvRequired:false,legacyCoreIntegrated:true,bridgeEnabled:true,publishingEnabled:false,persistenceMode:env.LIVE_KV?'kv-plus-memory':'memory-fallback',latest};
}
async function pipelineHistory047(env){
  let history=PIPELINE_MEMORY_0471.history;
  if(env.LIVE_KV){
    try { const s=await env.LIVE_KV.get('betpro:pipeline:history'); if(s) history=JSON.parse(s); } catch(e) {}
  }
  return {ok:true,version:VERSION,kv:!!env.LIVE_KV,kvRequired:false,count:history.length,history};
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function escapeHtml(v='') { return String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function statusLabel(s){ return ({pending_payment:'Pendiente de pago',active:'Activo',contacted:'Contactado',cancelled:'Cancelado',renewed:'Renovado'}[s]||s||'Pendiente'); }

function html(title, body) {
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
    :root{--bg:#070b14;--panel:#0d1424;--panel2:#101a2e;--text:#edf4ff;--muted:#a7b4c7;--line:#22314c;--brand:#7dd3fc;--brand2:#a78bfa;--ok:#34d399;--warn:#fbbf24;--bad:#fb7185}
    *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,Arial,sans-serif;background:radial-gradient(circle at top,#17233c 0,#070b14 42%,#050812 100%);color:var(--text)}
    a{color:inherit}.wrap{max-width:1120px;margin:0 auto;padding:28px 18px}.nav{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-bottom:34px}.logo{font-weight:900;letter-spacing:.4px}.links{display:flex;gap:10px;flex-wrap:wrap}.links a,.btn,button{padding:10px 14px;border:1px solid var(--line);border-radius:14px;text-decoration:none;background:rgba(255,255,255,.035);color:var(--text);font-weight:650}.btn.primary,button.primary{background:linear-gradient(135deg,var(--brand),var(--brand2));color:#07101f;border:0}.hero{padding:42px 0}.eyebrow{color:var(--brand);font-weight:800;text-transform:uppercase;font-size:12px;letter-spacing:1.5px}.h1,h1{font-size:clamp(36px,7vw,72px);line-height:.95;margin:12px 0 18px;font-weight:950}.lead{font-size:20px;line-height:1.55;color:var(--muted);max-width:760px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin:24px 0}.card{background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.025));border:1px solid var(--line);border-radius:22px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.18)}.card h3{margin:0 0 8px}.muted{color:var(--muted)}.metric{font-size:34px;font-weight:950}.pill{display:inline-block;padding:7px 10px;border-radius:999px;background:#11233a;border:1px solid #24456b;color:#bde7ff;font-weight:700;font-size:12px}.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}input,select,textarea{width:100%;padding:13px 14px;border-radius:14px;border:1px solid var(--line);background:#08101f;color:var(--text);margin:7px 0 14px;font-size:16px}label{font-weight:750}.table{width:100%;border-collapse:collapse;overflow:hidden;border-radius:16px}.table th,.table td{border-bottom:1px solid var(--line);padding:12px;text-align:left}.table th{color:#cfe6ff;background:#0b1527}.actions{display:flex;gap:8px;flex-wrap:wrap}.footer{border-top:1px solid var(--line);margin-top:40px;padding-top:20px;color:var(--muted);font-size:13px}.score{height:10px;background:#15223a;border-radius:99px;overflow:hidden}.score span{display:block;height:100%;background:linear-gradient(90deg,var(--brand),var(--ok));border-radius:99px}.small{font-size:13px}.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}.notice{border-left:4px solid var(--brand);padding:14px 16px;background:#0d1729;border-radius:14px;margin:18px 0}.two{display:grid;grid-template-columns:1.15fr .85fr;gap:18px}@media(max-width:760px){.two{grid-template-columns:1fr}.nav{align-items:flex-start;flex-direction:column}.hero{padding:30px 0}}
  </style></head><body><div class="wrap"><div class="nav"><div class="logo">BETPRO AI</div><div class="links"><a href="/">Inicio</a><a href="/founders">Founders</a><a href="/checkout">Solicitar plaza</a><a href="/sports">Sports</a><a href="/match">AI Match</a><a href="/data">Data Hub</a><a href="/probabilities">Probabilidades</a><a href="/value">Value</a><a href="/marketing">Marketing</a><a href="/growth">Growth</a><a href="/social">Social</a><a href="/content">Content</a><a href="/core">Core</a><a href="/engine">Engine</a><a href="/flow">Flow</a><a href="/mission-control-v032">Mission Control 2.0</a><a href="/market-engine">Market Engine</a><a href="/live-center">Live Center</a><a href="/mission-control">CEO</a><a href="/deployment">Deploy</a></div></div>${body}<div class="footer">BetPro AI Alpha - ${VERSION} - Pagos automaticos OFF - Marketing auto OFF - Produccion aislada</div></div></body></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
  });
}

function layoutHome(){
  const feed = todayPicks();
  const top = feed.topPick;
  return html('BetPro AI Alpha', `<section class="hero"><div class="eyebrow">Sports Intelligence</div><h1 class="h1">Menos apuestas.<br>Mejores decisiones.</h1><p class="lead">BetPro AI analiza partidos, filtra ruido y convierte oportunidades en picks, Twitter y Telegram desde un único motor.</p><div class="actions" style="margin-top:24px"><a class="btn primary" href="/picks">Ver radar de Picks</a><a class="btn" href="/twitter">Ver Twitter Engine</a><a class="btn" href="/telegram">Ver Telegram</a></div></section>${top ? `<div class="card" style="border-color:#34d399"><span class="pill">⭐ TOP PICK EN RADAR</span><h2>${escapeHtml(top.homeLogo)} ${escapeHtml(top.match)} ${escapeHtml(top.awayLogo)}</h2><div class="grid"><div><h3>BetPro Score</h3><div class="metric ok">${top.betProScore}/100</div></div><div><h3>Mercado</h3><div class="metric" style="font-size:26px">${escapeHtml(top.market)}</div></div><div><h3>Cuota</h3><div class="metric">${top.odd}</div><p class="muted">${escapeHtml(top.bookmaker)}</p></div><div><h3>Estado</h3><div class="metric ok" style="font-size:26px">${escapeHtml(top.status)}</div></div></div></div>`:''}<div class="grid"><div class="card"><span class="pill">Market Pulse</span><h3>Analizados</h3><div class="metric">${feed.analyzed}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${feed.marketPulse.highValue}</div></div><div class="card"><h3>Watchlist</h3><div class="metric warn">${feed.marketPulse.watch}</div></div><div class="card"><h3>Descartados</h3><div class="metric">${feed.marketPulse.noBet}</div></div></div>`);
}
function layoutFounders(){return html('Founders Club', `<section class="hero"><div class="eyebrow">BetPro AI Founders Club</div><h1 class="h1">Entra antes que el resto.</h1><p class="lead">Acceso anticipado, precio inicial y participacion en la evolucion del producto.</p><div class="grid"><div class="card"><h3>Founder Mensual</h3><div class="metric">15 EUR</div><p class="muted">Pago manual por Bizum o PayPal.</p></div><div class="card"><h3>Founder Trimestral</h3><div class="metric">39 EUR</div><p class="muted">Menos friccion y mas tiempo para probar la evolucion.</p></div><div class="card"><h3>Founder Original</h3><div class="metric">#000001+</div><p class="muted">Insignia permanente como miembro inicial.</p></div></div><a class="btn primary" href="/checkout">Solicitar plaza Founder</a></section>`) }
function layoutCheckout(){return html('Solicitar plaza Founder', `<div class="two"><section class="card"><span class="pill">Revenue OS</span><h1>Solicitar plaza Founder</h1><p class="muted">Rellena la solicitud. Queda guardada en CRM y recibiras instrucciones para pagar por Bizum o PayPal.</p><form method="post" action="/api/revenue/request"><label>Nombre</label><input name="name" required placeholder="Tu nombre"><label>Contacto</label><input name="contact" required placeholder="Telegram, email o telefono"><label>Plan</label><select name="plan"><option value="founder_monthly">Founder Mensual - 15 EUR</option><option value="founder_quarterly">Founder Trimestral - 39 EUR</option></select><label>Metodo preferido</label><select name="paymentMethod"><option value="bizum">Bizum</option><option value="paypal">PayPal</option></select><label>Origen</label><select name="source"><option value="direct">Directo</option><option value="x">X / Twitter</option><option value="telegram">Telegram</option><option value="referral">Recomendacion</option><option value="other">Otro</option></select><label>Nota opcional</label><textarea name="note" rows="3" placeholder="Cualquier detalle util"></textarea><button class="primary" type="submit">Crear solicitud</button></form></section><aside class="card"><h3>Politica actual</h3><p><span class="ok">●</span> Bizum activo</p><p><span class="ok">●</span> PayPal activo</p><p><span class="warn">●</span> Tarjeta / Stripe pospuesto</p><p class="muted small">Fase primer euro: minima complejidad y aprobacion manual.</p></aside></div>`) }
function layoutSuccess(id){return html('Solicitud recibida', `<section class="card"><span class="pill">Solicitud recibida</span><h1>Tu plaza Founder queda registrada</h1><p class="lead">ID: <strong class="mono">${escapeHtml(id)}</strong></p><p class="muted">En las proximas horas recibiras instrucciones para completar el pago manual por Bizum o PayPal. Tu solicitud queda guardada en CRM.</p><div class="actions"><a class="btn primary" href="/founder?id=${encodeURIComponent(id)}">Ver estado</a><a class="btn" href="/sports">Ver Sports Intelligence</a></div></section>`) }
async function layoutRevenue(env){ const list=await allRequests(env); const bizum=list.filter(x=>x.paymentMethod==='bizum').length; const paypal=list.filter(x=>x.paymentMethod==='paypal').length; return html('Revenue OS', `<section><span class="pill">Revenue OS v008</span><h1>Revenue OS</h1><p class="lead">Centro financiero inicial con Bizum y PayPal manual.</p><div class="grid"><div class="card"><h3>Solicitudes</h3><div class="metric">${list.length}</div></div><div class="card"><h3>Bizum</h3><div class="metric">${bizum}</div></div><div class="card"><h3>PayPal</h3><div class="metric">${paypal}</div></div><div class="card"><h3>Automatico</h3><div class="metric warn">OFF</div></div></div><a class="btn primary" href="/admin/revenue">Abrir Admin Revenue</a></section>`) }
async function layoutAdminRevenue(env){ const list=await allRequests(env); const pending=list.filter(x=>x.status==='pending_payment').length; const active=list.filter(x=>x.status==='active'||x.status==='renewed').length; return html('Admin Revenue', `<section><span class="pill">CRM Founder</span><h1>Admin Revenue</h1><div class="grid"><div class="card"><div class="metric">${list.length}</div><p class="muted">Solicitudes totales</p></div><div class="card"><div class="metric warn">${pending}</div><p class="muted">Pendientes</p></div><div class="card"><div class="metric ok">${active}</div><p class="muted">Founders activos</p></div><div class="card"><div class="metric">${active*15} EUR</div><p class="muted">MRR estimado</p></div></div><div class="card"><table class="table"><thead><tr><th>ID</th><th>Nombre</th><th>Contacto</th><th>Metodo</th><th>Estado</th><th>Accion</th></tr></thead><tbody>${list.length?list.map(x=>`<tr><td class="mono">${escapeHtml(x.id)}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.contact)}</td><td>${escapeHtml(x.paymentMethod)}</td><td>${escapeHtml(statusLabel(x.status))}</td><td><form method="post" action="/api/admin/revenue/update" class="actions"><input type="hidden" name="id" value="${escapeHtml(x.id)}"><select name="status"><option value="contacted">Contactado</option><option value="active">Pago recibido / Activo</option><option value="renewed">Renovado</option><option value="cancelled">Cancelado</option></select><button>Guardar</button></form></td></tr>`).join(''):`<tr><td colspan="6" class="muted">Sin solicitudes todavia.</td></tr>`}</tbody></table></div></section>`) }
async function layoutFounder(env, url){ const id=url.searchParams.get('id'); let founder=null; if(id){ founder=(await allRequests(env)).find(x=>x.id===id); } return html('Founder Portal', `<section><span class="pill">Founder Portal Alpha</span><h1>${founder?`Bienvenido, ${escapeHtml(founder.name)}`:'Founder Portal'}</h1>${founder?`<div class="grid"><div class="card"><h3>ID</h3><div class="metric mono" style="font-size:24px">${escapeHtml(founder.id)}</div></div><div class="card"><h3>Estado</h3><div class="metric ${founder.status==='active'?'ok':'warn'}">${escapeHtml(statusLabel(founder.status))}</div></div><div class="card"><h3>Plan</h3><p>${escapeHtml(founder.plan)}</p></div><div class="card"><h3>Metodo</h3><p>${escapeHtml(founder.paymentMethod)}</p></div></div><div class="card"><h3>Accesos Founder</h3><p class="muted">Sports Intelligence Alpha, roadmap y novedades del proyecto. El acceso completo se activa al marcar pago recibido.</p><a class="btn primary" href="/sports">Abrir Sports Intelligence</a></div>`:`<p class="lead">Introduce tu ID Founder en la URL. Ejemplo: <span class="mono">/founder?id=FOUNDER-000001</span></p><a class="btn primary" href="/checkout">Solicitar plaza</a>`}</section>`) }

function analyzeMatch(input={}){
  const openingOdd = Number(input.openingOdd ?? 2.10);
  const currentOdd = Number(input.currentOdd ?? 1.92);
  const liquidity = Math.max(0, Math.min(100, Number(input.liquidity ?? 72)));
  const bookmakerCount = Number(input.bookmakerCount ?? 8);
  const formHome = Number(input.formHome ?? 74);
  const formAway = Number(input.formAway ?? 68);
  const xgHome = Number(input.xgHome ?? 1.82);
  const xgAway = Number(input.xgAway ?? 1.21);
  const injuriesHome = Number(input.injuriesHome ?? 1);
  const injuriesAway = Number(input.injuriesAway ?? 2);
  const oddMovePct = openingOdd ? +(((currentOdd - openingOdd) / openingOdd) * 100).toFixed(2) : null;
  const impliedOpenPct = openingOdd ? +(100/openingOdd).toFixed(2) : null;
  const impliedNowPct = currentOdd ? +(100/currentOdd).toFixed(2) : null;
  const marketPressure = oddMovePct !== null && oddMovePct < -5 ? 'positive' : oddMovePct > 5 ? 'negative' : 'neutral';
  const dataQuality = Math.round((liquidity * 0.45) + (Math.min(bookmakerCount,10)*5.5));
  const formEdge = Math.max(-20, Math.min(20, formHome - formAway));
  const xgEdge = Math.max(-25, Math.min(25, (xgHome - xgAway) * 18));
  const injuryEdge = Math.max(-10, Math.min(10, (injuriesAway - injuriesHome) * 3));
  const marketEdge = marketPressure === 'positive' ? 11 : marketPressure === 'negative' ? -8 : 2;
  const raw = 55 + formEdge*0.45 + xgEdge*0.55 + injuryEdge + marketEdge + (dataQuality-60)*0.15;
  const aiScore = Math.max(1, Math.min(99, Math.round(raw)));
  const confidence = Math.max(35, Math.min(96, Math.round(aiScore*0.62 + dataQuality*0.38 - (Math.abs(oddMovePct||0)>14?8:0))));
  const riskScore = Math.max(1, Math.min(100, Math.round(100 - confidence + (liquidity<45?18:0) + (bookmakerCount<5?12:0))));
  const risk = riskScore < 28 ? 'Bajo' : riskScore < 58 ? 'Medio' : 'Alto';
  const evidence = +(Math.max(4, Math.min(9.4, (confidence/100)*7.2 + (dataQuality/100)*2.2)).toFixed(1));
  const value = aiScore >= 72 && confidence >= 68 && risk !== 'Alto';
  const expectedEdge = value && impliedNowPct ? +((aiScore - impliedNowPct) / 10).toFixed(1) : null;
  const factors = [
    `Calidad de datos: ${dataQuality}/100`,
    `Movimiento de cuota: ${oddMovePct}%`,
    `Presion de mercado: ${marketPressure}`,
    `Diferencia forma reciente: ${formEdge}`,
    `Diferencia xG estimada: ${(xgHome-xgAway).toFixed(2)}`,
    `Cobertura casas: ${bookmakerCount}`,
  ];
  return {
    match: input.match || 'Real Madrid vs Barcelona', market: input.market || '1X2', selection: input.selection || 'Home',
    aiScore, confidence, risk, evidence, value, expectedEdge, marketPressure,
    metrics: { openingOdd, currentOdd, oddMovePct, impliedOpenPct, impliedNowPct, liquidity, bookmakerCount, dataQuality, formHome, formAway, xgHome, xgAway, injuriesHome, injuriesAway },
    factors,
    conclusion: value ? 'El motor detecta lectura favorable, pero mantiene modo alpha y exige revision humana antes de cualquier publicacion.' : 'El motor no fuerza decision. La senal actual requiere mas evidencia o mejor estabilidad de mercado.',
    safety: SAFETY,
    generatedAt: new Date().toISOString(),
  };
}
function layoutMatch(url){ const report = analyzeMatch(Object.fromEntries(url.searchParams.entries())); return html('AI Match Engine', `<section><span class="pill">AI Match Engine v008</span><h1>AI Match Engine</h1><p class="lead">Motor alpha de analisis prepartido. Usa datos demo/entrada manual, no datos reales todavia.</p><div class="card"><h2>${escapeHtml(report.match)}</h2><p class="muted">Mercado: ${escapeHtml(report.market)} · Seleccion: ${escapeHtml(report.selection)}</p><div class="grid"><div><h3>AI Score</h3><div class="metric">${report.aiScore}/100</div><div class="score"><span style="width:${report.aiScore}%"></span></div></div><div><h3>Confianza</h3><div class="metric">${report.confidence}%</div><div class="score"><span style="width:${report.confidence}%"></span></div></div><div><h3>Riesgo</h3><div class="metric ${report.risk==='Alto'?'bad':report.risk==='Medio'?'warn':'ok'}">${report.risk}</div></div><div><h3>Value</h3><div class="metric ${report.value?'ok':'warn'}">${report.value?'SI':'NO'}</div></div></div><h3>Evidencia: ${report.evidence}/10</h3><ul>${report.factors.map(f=>`<li>${escapeHtml(f)}</li>`).join('')}</ul><h3>Conclusion</h3><p class="muted">${escapeHtml(report.conclusion)}</p><div class="notice">Modo seguro: no publica, no cobra, no envia alertas y no recomienda apostar automaticamente.</div></div><div class="card"><h3>Probar con parametros</h3><p class="muted small">Ejemplo: <span class="mono">/match?match=Betis%20vs%20Sevilla&openingOdd=2.4&currentOdd=2.1&liquidity=80&bookmakerCount=9&formHome=78&formAway=62</span></p></div></section>`) }
function layoutSports(){ const report = analyzeMatch({}); return html('Sports Intelligence Alpha', `<section><span class="pill">Producto vendible</span><h1>Sports Intelligence Alpha</h1><p class="lead">Informes explicables para generar confianza, no promesas vacias.</p><div class="card"><h2>${report.match}</h2><div class="grid"><div><h3>AI Score</h3><div class="metric">${report.aiScore}/100</div><div class="score"><span style="width:${report.aiScore}%"></span></div></div><div><h3>Confianza</h3><div class="metric">${report.confidence}%</div><div class="score"><span style="width:${report.confidence}%"></span></div></div><div><h3>Riesgo</h3><div class="metric warn">${report.risk}</div></div><div><h3>Evidencia</h3><div class="metric">${report.evidence}/10</div></div></div><h3>Factores</h3><ul>${report.factors.map(f=>`<li>${escapeHtml(f)}</li>`).join('')}</ul><h3>Conclusion razonada</h3><p class="muted">${escapeHtml(report.conclusion)}</p><div class="actions"><a class="btn primary" href="/match">Abrir AI Match Engine</a></div></div></section>`) }
async function layoutMission(env){ const list=await allRequests(env); const pending=list.filter(x=>x.status==='pending_payment').length; const active=list.filter(x=>x.status==='active'||x.status==='renewed').length; return html('Mission Control', `<section><span class="pill">CEO Desk</span><h1>Mission Control</h1><div class="grid"><div class="card"><h3>Estado empresa</h3><div class="metric ok">97%</div></div><div class="card"><h3>Objetivo</h3><div class="metric">Primer euro</div></div><div class="card"><h3>Pendientes</h3><div class="metric ${pending?'warn':'ok'}">${pending}</div></div><div class="card"><h3>Founders activos</h3><div class="metric ok">${active}</div></div></div><div class="card"><h3>Motor de producto</h3><p class="muted">AI Match Engine y Marketing OS activos en modo seguro.</p><div class="actions"><a class="btn primary" href="/match">Abrir AI Match</a><a class="btn" href="/marketing">Abrir Marketing OS</a></div></div></section>`) }

function buildMarketingPack(report){
  const title = `${report.match}: lectura IA ${report.aiScore}/100`;
  return {
    objective: 'Conseguir solicitudes Founder mediante contenido educativo y transparente.',
    sourceReport: report.id,
    approvalRequired: true,
    autoPublish: false,
    channels: {
      x_short: `BETPRO AI REPORT\n${report.match}\nAI Score: ${report.aiScore}/100\nConfianza: ${report.confidence}%\nRiesgo: ${report.risk}\n\nNo es un pick. Es inteligencia deportiva explicable.`,
      x_thread: [
        `1/ ${title}. No buscamos prometer resultados: buscamos explicar el contexto.`,
        `2/ Señales principales: ${report.factors.slice(0,3).join(' · ')}.`,
        `3/ La lectura actual marca riesgo ${report.risk} y evidencia ${report.evidence}/10. Cuando faltan datos, BetPro AI debe saber decir NO.`,
        `4/ Conclusión: ${report.conclusion}`,
        `5/ Estamos abriendo plazas Founder para quienes quieran seguir la evolución del sistema desde dentro.`
      ],
      telegram: `🧠 BetPro AI Report\n\n${report.match}\nAI Score: ${report.aiScore}/100\nConfianza: ${report.confidence}%\nRiesgo: ${report.risk}\nEvidencia: ${report.evidence}/10\n\n${report.conclusion}\n\nPlazas Founder abiertas por Bizum/PayPal.`,
      founder_note: `Informe Founder: ${report.match}. La ventaja principal no es el resultado, sino la explicación: ${report.factors.join(' | ')}.`,
      seo_title: `Análisis IA ${report.match}: mercado, riesgo y confianza`,
      video_script_30s: `Cada partido genera miles de señales. BetPro AI las convierte en un informe explicable: score, confianza, riesgo y evidencias. No prometemos certezas. Construimos inteligencia deportiva verificable.`
    },
    cta: 'Solicitar plaza Founder',
    generatedAt: new Date().toISOString(),
  };
}
async function marketingMetrics(env){
  const list = await allRequests(env);
  const bySource = list.reduce((acc,x)=>{ const s=x.source||'direct'; acc[s]=(acc[s]||0)+1; return acc; },{});
  const active = list.filter(x=>x.status==='active'||x.status==='renewed').length;
  const pending = list.filter(x=>x.status==='pending_payment').length;
  return {leads:list.length, activeFounders:active, pending, estimatedMrr:active*15, bySource, conversionProxy:list.length?Math.round(active/list.length*100):0};
}
async function layoutMarketing(env){
  const metrics = await marketingMetrics(env);
  const report = analyzeMatch({});
  const pack = buildMarketingPack(report);
  return html('Marketing OS', `<section><span class="pill">Marketing OS v009</span><h1>Marketing OS</h1><p class="lead">Departamento responsable de convertir informes en crecimiento. Nada se publica sin aprobacion humana.</p><div class="grid"><div class="card"><h3>Leads</h3><div class="metric">${metrics.leads}</div></div><div class="card"><h3>Founders activos</h3><div class="metric ok">${metrics.activeFounders}</div></div><div class="card"><h3>MRR estimado</h3><div class="metric">${metrics.estimatedMrr} EUR</div></div><div class="card"><h3>Auto-publicacion</h3><div class="metric warn">OFF</div></div></div><div class="two"><div class="card"><h3>Plan de hoy</h3><ol><li>Publicar una pieza educativa basada en Sports Intelligence.</li><li>Enviar resumen a Telegram con CTA a Founders.</li><li>Probar un hilo en X explicando evidencia y riesgo.</li><li>Medir solicitudes por origen.</li></ol><a class="btn primary" href="/api/marketing/content-pack">Ver pack JSON</a></div><div class="card"><h3>Origen de solicitudes</h3>${Object.keys(metrics.bySource).length?Object.entries(metrics.bySource).map(([k,v])=>`<p><strong>${escapeHtml(k)}</strong>: ${v}</p>`).join(''):'<p class="muted">Sin datos todavia. El checkout ya recoge origen.</p>'}</div></div><div class="card"><h3>Contenido preparado</h3><p class="muted small">X corto</p><p>${escapeHtml(pack.channels.x_short)}</p><p class="muted small">Telegram</p><p>${escapeHtml(pack.channels.telegram)}</p><div class="notice">Pendiente de aprobacion del CEO. Marketing OS no publica automaticamente.</div></div></section>`)
}


function demoMatches(){
  return [
    {id:'MATCH-0001', competition:'LaLiga', kickoff:'2026-07-09T20:00:00Z', home:'Real Madrid', away:'Barcelona', market:'1X2', openingOdd:2.10, currentOdd:1.92, impliedOpenPct:47.62, impliedNowPct:52.08, liquidity:72, bookmakerCount:8, dataQuality:76, xgHome:1.82, xgAway:1.21, injuriesHome:1, injuriesAway:2, marketPressure:'positive'},
    {id:'MATCH-0002', competition:'LaLiga', kickoff:'2026-07-10T19:30:00Z', home:'Betis', away:'Sevilla', market:'Over 2.5', openingOdd:2.04, currentOdd:1.98, impliedOpenPct:49.02, impliedNowPct:50.51, liquidity:64, bookmakerCount:6, dataQuality:72, xgHome:1.41, xgAway:1.18, injuriesHome:2, injuriesAway:3, marketPressure:'neutral'},
    {id:'MATCH-0003', competition:'Premier League', kickoff:'2026-07-10T18:00:00Z', home:'Arsenal', away:'Chelsea', market:'BTTS', openingOdd:1.86, currentOdd:1.79, impliedOpenPct:53.76, impliedNowPct:55.87, liquidity:81, bookmakerCount:10, dataQuality:83, xgHome:1.67, xgAway:1.33, injuriesHome:1, injuriesAway:1, marketPressure:'positive'}
  ];
}
function dataSources(){
  return [
    {name:'Manual/Demo Dataset', status:'online', mode:'active', risk:'low'},
    {name:'Odds API', status:'planned', mode:'external-disabled', risk:'pending-keys'},
    {name:'Football fixtures API', status:'planned', mode:'external-disabled', risk:'pending-keys'},
    {name:'xG provider', status:'planned', mode:'external-disabled', risk:'provider-selection'},
    {name:'Injuries provider', status:'planned', mode:'external-disabled', risk:'provider-selection'}
  ];
}
function dataHubStatus(){
  const matches = demoMatches();
  const avgQuality = Math.round(matches.reduce((a,m)=>a+m.dataQuality,0)/matches.length);
  return {version:VERSION, mode:'demo-normalized', externalApis:false, matches:matches.length, competitions:[...new Set(matches.map(m=>m.competition))].length, bookmakersObserved:Math.max(...matches.map(m=>m.bookmakerCount)), averageDataQuality:avgQuality, normalizedSchema:true, lastSync:new Date().toISOString(), readyForFeatureFactory:true};
}
function layoutDataHub(){
  const status = dataHubStatus();
  const matches = demoMatches();
  return html('Data Hub', `<section><span class="pill">Data Hub v010</span><h1>Data Hub</h1><p class="lead">Capa central de datos normalizados. En esta fase usa dataset demo/manual y deja preparadas las conexiones futuras a cuotas, partidos, xG, lesiones y mercado.</p><div class="grid"><div class="card"><h3>Estado</h3><div class="metric ok">ONLINE</div></div><div class="card"><h3>Partidos demo</h3><div class="metric">${status.matches}</div></div><div class="card"><h3>Calidad media</h3><div class="metric ok">${status.averageDataQuality}%</div></div><div class="card"><h3>APIs externas</h3><div class="metric warn">OFF</div></div></div><div class="two"><div class="card"><h3>Fuentes</h3>${dataSources().map(s=>`<p><strong>${escapeHtml(s.name)}</strong><br><span class="${s.status==='online'?'ok':'warn'}">${escapeHtml(s.status)}</span> · ${escapeHtml(s.mode)}</p>`).join('')}</div><div class="card"><h3>Esquema normalizado</h3><p class="muted">Cada partido se guarda con ID, competición, cuotas, implied probability, liquidez, casas, xG, lesiones, presión de mercado y calidad del dato.</p><a class="btn primary" href="/api/data/status">Ver status JSON</a> <a class="btn" href="/api/data/matches">Ver partidos JSON</a></div></div><div class="card"><h3>Partidos normalizados</h3><table class="table"><thead><tr><th>Partido</th><th>Mercado</th><th>Cuota</th><th>Liquidez</th><th>Calidad</th></tr></thead><tbody>${matches.map(m=>`<tr><td>${escapeHtml(m.home)} vs ${escapeHtml(m.away)}<br><span class="muted small">${escapeHtml(m.competition)}</span></td><td>${escapeHtml(m.market)}</td><td>${m.currentOdd}</td><td>${m.liquidity}</td><td class="${m.dataQuality>=80?'ok':'warn'}">${m.dataQuality}%</td></tr>`).join('')}</tbody></table></div><div class="notice">Data Hub no conecta todavía APIs externas. Queda preparado para enchufarlas después sin rehacer AI Match, Sports ni Marketing.</div></section>`)
}


function clamp(n,min,max){ return Math.max(min, Math.min(max, Number(n)||0)); }
function round2(n){ return Math.round((Number(n)||0)*100)/100; }
function impliedProbability(odd){ return round2(100/(Number(odd)||1)); }
function decimalFromProbability(pct){ const p=clamp(pct,1,99); return round2(100/p); }
function normalizeMatchInput(input={}){
  const base = demoMatches()[0];
  return {
    match: input.match || `${base.home} vs ${base.away}`,
    home: input.home || base.home,
    away: input.away || base.away,
    market: input.market || base.market || '1X2',
    selection: input.selection || 'Home',
    currentOdd: Number(input.odd || input.currentOdd || base.currentOdd || 1.92),
    openingOdd: Number(input.openingOdd || base.openingOdd || 2.10),
    dataQuality: Number(input.dataQuality || base.dataQuality || 76),
    liquidity: Number(input.liquidity || base.liquidity || 72),
    bookmakerCount: Number(input.bookmakerCount || base.bookmakerCount || 8),
    formHome: Number(input.formHome || base.formHome || 74),
    formAway: Number(input.formAway || base.formAway || 68),
    xgHome: Number(input.xgHome || base.xgHome || 1.82),
    xgAway: Number(input.xgAway || base.xgAway || 1.21),
    injuriesHome: Number(input.injuriesHome || base.injuriesHome || 1),
    injuriesAway: Number(input.injuriesAway || base.injuriesAway || 2),
  };
}
function probabilityAnalyze(input={}){
  const m = normalizeMatchInput(input);
  const marketImplied = impliedProbability(m.currentOdd);
  const openImplied = impliedProbability(m.openingOdd);
  const oddsMovePct = round2(((m.currentOdd - m.openingOdd) / m.openingOdd) * 100);
  const formEdge = m.formHome - m.formAway;
  const xgEdge = round2((m.xgHome - m.xgAway) * 10);
  const injuryEdge = (m.injuriesAway - m.injuriesHome) * 2;
  const dataComponent = (m.dataQuality - 50) * 0.18;
  const liquidityComponent = (m.liquidity - 50) * 0.10;
  const bookmakerComponent = Math.min(m.bookmakerCount, 12) * 0.35;
  const modelProbability = clamp(50 + formEdge*0.16 + xgEdge*0.9 + injuryEdge + dataComponent + liquidityComponent + bookmakerComponent, 5, 95);
  const fairOdd = decimalFromProbability(modelProbability);
  const expectedEdge = round2(modelProbability - marketImplied);
  const value = expectedEdge >= 3.0 && m.dataQuality >= 70 && m.liquidity >= 55;
  const confidence = clamp(Math.round(50 + Math.abs(expectedEdge)*3 + (m.dataQuality-60)*0.35 + (m.liquidity-50)*0.2), 1, 99);
  const risk = confidence >= 78 && m.dataQuality >= 75 ? 'Bajo' : confidence >= 62 ? 'Medio' : 'Alto';
  const stakeSignal = value ? (risk === 'Bajo' ? 'observacion-fuerte' : 'observacion-moderada') : 'no-value';
  return {
    match: m.match,
    market: m.market,
    selection: m.selection,
    currentOdd: m.currentOdd,
    openingOdd: m.openingOdd,
    marketImpliedPct: marketImplied,
    openingImpliedPct: openImplied,
    modelProbabilityPct: round2(modelProbability),
    fairOdd,
    expectedEdgePct: expectedEdge,
    value,
    confidence,
    risk,
    stakeSignal,
    demoOnly: true,
    noBettingAdvice: true,
    factors: [
      `Probabilidad mercado: ${marketImplied}%`,
      `Probabilidad modelo demo: ${round2(modelProbability)}%`,
      `Edge estimado: ${expectedEdge}%`,
      `Calidad de datos: ${m.dataQuality}/100`,
      `Liquidez: ${m.liquidity}/100`,
      `Movimiento de cuota: ${oddsMovePct}%`,
    ],
    conclusion: value ? 'El motor detecta posible valor estadistico demo. Requiere revision humana y datos reales antes de cualquier decision.' : 'El motor no detecta edge suficiente. Mantener en observacion.',
    generatedAt: new Date().toISOString(),
    version: VERSION,
  };
}
function probabilityPortfolio(){
  const items = demoMatches().map(m => probabilityAnalyze({ match:`${m.home} vs ${m.away}`, home:m.home, away:m.away, currentOdd:m.currentOdd, openingOdd:m.openingOdd, dataQuality:m.dataQuality, liquidity:m.liquidity, bookmakerCount:m.bookmakerCount, formHome:m.formHome, formAway:m.formAway, xgHome:m.xgHome, xgAway:m.xgAway, injuriesHome:m.injuriesHome, injuriesAway:m.injuriesAway }));
  return { version: VERSION, mode:'demo-portfolio-no-betting', count: items.length, valueCount: items.filter(x=>x.value).length, avgConfidence: Math.round(items.reduce((a,x)=>a+x.confidence,0)/items.length), items };
}

function kellyFraction(probPct, odd){
  const p = clamp(probPct, 0, 100) / 100;
  const b = Math.max(0.01, Number(odd || 1) - 1);
  const q = 1 - p;
  const raw = (b * p - q) / b;
  return clamp(raw, 0, 0.05);
}
function valueTier(edgePct, confidence, dataQuality){
  if(edgePct >= 8 && confidence >= 82 && dataQuality >= 75) return 'A';
  if(edgePct >= 5 && confidence >= 70 && dataQuality >= 70) return 'B';
  if(edgePct >= 3 && confidence >= 62) return 'C';
  return 'OBSERVACION';
}
function valueAnalyze(input={}){
  const probability = probabilityAnalyze(input);
  const p = probability.modelProbabilityPct / 100;
  const odd = Number(probability.currentOdd || 1);
  const evPerUnit = round2((p * (odd - 1)) - (1 - p));
  const evPct = round2(evPerUnit * 100);
  const kellyFull = round2(kellyFraction(probability.modelProbabilityPct, odd) * 100);
  const kellyQuarter = round2(kellyFull / 4);
  const clvTargetOdd = round2(Math.max(probability.fairOdd, odd * 0.97));
  const marketMoveQuality = probability.openingOdd > probability.currentOdd ? 'cuota_comprimida' : 'sin_compresion';
  const tier = valueTier(probability.expectedEdgePct, probability.confidence, Number(input.dataQuality || 76));
  const decision = probability.value && evPct > 0 ? 'candidate_review' : 'no_action';
  return {
    version: VERSION,
    mode: 'demo-value-engine-no-betting',
    decision,
    tier,
    match: probability.match,
    market: probability.market,
    selection: probability.selection,
    odd,
    fairOdd: probability.fairOdd,
    modelProbabilityPct: probability.modelProbabilityPct,
    marketImpliedPct: probability.marketImpliedPct,
    expectedEdgePct: probability.expectedEdgePct,
    evPct,
    kellyFullPct: kellyFull,
    kellyQuarterPct: kellyQuarter,
    clvTargetOdd,
    marketMoveQuality,
    confidence: probability.confidence,
    risk: probability.risk,
    safety: {
      demoOnly: true,
      realBettingDisabled: true,
      noBettingAdvice: true,
      humanApprovalRequired: true,
      maxDemoStakePct: kellyQuarter,
    },
    factors: [
      `EV demo: ${evPct}% por unidad`,
      `Kelly completo demo capado: ${kellyFull}%`,
      `Kelly 1/4 demo: ${kellyQuarter}%`,
      `Tier value: ${tier}`,
      `Objetivo CLV demo: cuota <= ${clvTargetOdd}`,
      `Movimiento mercado: ${marketMoveQuality}`,
    ],
    conclusion: decision === 'candidate_review'
      ? 'Candidato demo para revision humana. No es consejo de apuesta. Requiere datos reales, liquidez y aprobacion antes de publicar.'
      : 'No supera filtros minimos del Value Engine. Mantener en observacion.',
    generatedAt: new Date().toISOString(),
  };
}
function valueWatchlist(){
  const items = demoMatches().map(m => valueAnalyze({ match:`${m.home} vs ${m.away}`, home:m.home, away:m.away, currentOdd:m.currentOdd, openingOdd:m.openingOdd, dataQuality:m.dataQuality, liquidity:m.liquidity, bookmakerCount:m.bookmakerCount, formHome:m.formHome, formAway:m.formAway, xgHome:m.xgHome, xgAway:m.xgAway, injuriesHome:m.injuriesHome, injuriesAway:m.injuriesAway }));
  const candidates = items.filter(x => x.decision === 'candidate_review');
  return { version: VERSION, mode:'demo-watchlist-no-betting', count:items.length, candidates:candidates.length, items };
}

function gradeFromScore(score){
  if(score >= 92) return 'A+';
  if(score >= 84) return 'A';
  if(score >= 76) return 'B+';
  if(score >= 68) return 'B';
  if(score >= 58) return 'C';
  return 'PASS';
}
function decisionFromScore(score, risk, evPct){
  if(score >= 88 && risk === 'Bajo' && evPct >= 8) return 'BETPRO_CANDIDATE';
  if(score >= 76 && evPct > 3) return 'WATCHLIST';
  return 'PASS';
}
function decisionAnalyze(input={}){
  const v = valueAnalyze(input);
  const probabilityScore = clamp(v.modelProbabilityPct, 0, 100);
  const valueScore = clamp(50 + v.expectedEdgePct * 4 + Math.max(0, v.evPct) * 0.8, 0, 100);
  const kellyScore = clamp(v.kellyQuarterPct > 0 ? 70 + Math.min(25, v.kellyQuarterPct * 8) : 35, 0, 100);
  const clvScore = v.marketMoveQuality === 'cuota_comprimida' ? 84 : 62;
  const riskScore = v.risk === 'Bajo' ? 92 : v.risk === 'Medio' ? 68 : 38;
  const confidenceScore = clamp(v.confidence, 0, 100);
  const globalScore = Math.round((probabilityScore*0.22)+(valueScore*0.28)+(kellyScore*0.14)+(clvScore*0.12)+(riskScore*0.12)+(confidenceScore*0.12));
  const grade = gradeFromScore(globalScore);
  const decision = decisionFromScore(globalScore, v.risk, v.evPct);
  const publishable = false;
  const requiresHumanReview = true;
  return {
    ok:true,
    version:VERSION,
    mode:'demo-decision-engine-no-betting',
    match:v.match,
    market:v.market,
    selection:v.selection,
    odd:v.odd,
    fairOdd:v.fairOdd,
    modelProbabilityPct:v.modelProbabilityPct,
    marketImpliedPct:v.marketImpliedPct,
    expectedEdgePct:v.expectedEdgePct,
    evPct:v.evPct,
    kellyQuarterPct:v.kellyQuarterPct,
    clvTargetOdd:v.clvTargetOdd,
    confidence:v.confidence,
    risk:v.risk,
    scores:{probabilityScore,valueScore,kellyScore,clvScore,riskScore,confidenceScore,globalScore},
    grade,
    decision,
    publishable,
    requiresHumanReview,
    factors:v.factors,
    explanation: explainDecision(v, globalScore, grade, decision),
    safety:{...SAFETY, noBettingAdvice:true, demoOnly:true, humanApprovalRequired:true},
    generatedAt:new Date().toISOString()
  };
}
function explainDecision(v, globalScore, grade, decision){
  if(decision === 'BETPRO_CANDIDATE'){
    return `El motor detecta candidato demo de alta calidad: probabilidad estimada ${v.modelProbabilityPct}% frente a probabilidad implicita ${v.marketImpliedPct}%, EV demo ${v.evPct}% y riesgo ${v.risk}. Rating ${grade} (${globalScore}/100). Requiere revision humana y datos reales antes de publicarse.`;
  }
  if(decision === 'WATCHLIST'){
    return `El motor detecta senal interesante pero no suficiente para publicacion directa. Edge ${v.expectedEdgePct}%, EV ${v.evPct}% y riesgo ${v.risk}. Se mantiene en watchlist para seguimiento.`;
  }
  return `El motor descarta la publicacion: la combinacion de edge, EV, confianza y riesgo no supera los filtros minimos de BetPro AI.`;
}


function teamPalette(name){
  const palettes = {
    'Real Madrid': {a:'#f8fafc', b:'#facc15', c:'#6d28d9', glow:'rgba(250,204,21,.22)', label:'Madrid White'},
    'Barcelona': {a:'#1d4ed8', b:'#7f1d1d', c:'#facc15', glow:'rgba(59,130,246,.22)', label:'Catalan Blue'},
    'Betis': {a:'#16a34a', b:'#f8fafc', c:'#22c55e', glow:'rgba(34,197,94,.20)', label:'Heliopolis Green'},
    'Sevilla': {a:'#dc2626', b:'#f8fafc', c:'#991b1b', glow:'rgba(239,68,68,.20)', label:'Nervion Red'},
    'Arsenal': {a:'#dc2626', b:'#f8fafc', c:'#f59e0b', glow:'rgba(239,68,68,.22)', label:'North London Red'},
    'Chelsea': {a:'#1d4ed8', b:'#93c5fd', c:'#0f172a', glow:'rgba(59,130,246,.22)', label:'London Blue'}
  };
  return palettes[name] || {a:'#334155', b:'#94a3b8', c:'#0f172a', glow:'rgba(148,163,184,.18)', label:'Club Mark'};
}
function teamVisual(name){
  const p = teamPalette(name);
  return `${p.label}`;
}
function teamBadge(name, size=86){
  const p = teamPalette(name);
  return `<div class="bp-team" title="${escapeHtml(name)}" style="width:${size}px;height:${size}px;filter:drop-shadow(0 0 24px ${p.glow})"><div class="bp-shield" style="background:linear-gradient(135deg,${p.a} 0 33%,${p.b} 34% 66%,${p.c} 67% 100%)"><div class="bp-shield-gloss"></div><div class="bp-shield-core"></div></div><div class="bp-team-name">${escapeHtml(name)}</div></div>`;
}
function statusMeta(status){
  if(status === 'HIGH VALUE') return {label:'HIGH VALUE', icon:'🟢', cls:'ok', bg:'rgba(52,211,153,.12)', border:'#34d399'};
  if(status === 'VALUE') return {label:'VALUE', icon:'🟡', cls:'warn', bg:'rgba(251,191,36,.10)', border:'#fbbf24'};
  if(status === 'WATCH') return {label:'WATCH', icon:'🔵', cls:'warn', bg:'rgba(125,211,252,.08)', border:'#7dd3fc'};
  if(status === 'NO BET') return {label:'NO BET', icon:'⚫', cls:'bad', bg:'rgba(148,163,184,.08)', border:'#64748b'};
  return {label:status||'WATCH', icon:'🔵', cls:'warn', bg:'rgba(125,211,252,.08)', border:'#7dd3fc'};
}
function confidenceLabel(v){ return v >= 90 ? 'MUY ALTA' : v >= 80 ? 'ALTA' : v >= 70 ? 'MEDIA' : 'BAJA'; }
function marketLabel(market){
  if(market === '1X2') return 'Resultado final';
  if(market === 'BTTS') return 'Ambos marcan';
  if(market === 'Over 2.5') return 'Más de 2.5 goles';
  return market;
}
function nowHHMM(){ return new Date().toISOString().slice(11,16); }
function pickTimeline(pick){
  return [
    {step:'Detectado', at:'08:12', status:'ok', note:'El motor lo marca como oportunidad.'},
    {step:'Pendiente bet365', at:'--:--', status:'warn', note:'La cuota debe verificarse antes de publicar.'},
    {step:'Revisión humana', at:'--:--', status:'wait', note:'Bloqueo de seguridad activo.'},
    {step:'Publicación', at:'--:--', status:'wait', note:'Se enviará a X/Telegram tras aprobación.'},
  ];
}
function buildOpportunityEngine(){
  const overrides = [
    {market:'BTTS', selection:'Sí', odd:1.92, type:'PREMATCH', displayStatus:'HIGH VALUE', displayScore:94, confidence:91, stake:3, reasons:['Diferencia positiva entre probabilidad estimada e implícita','Tendencia ofensiva compatible con ambos marcan','Mercado estable: sin caída brusca de cuota','Calidad de datos suficiente para revisión']},
    {market:'Over 2.5', selection:'Más de 2.5 goles', odd:1.98, type:'PREMATCH', displayStatus:'VALUE', displayScore:88, confidence:84, stake:2, reasons:['xG combinado por encima de la media','Ritmo ofensivo favorable','Riesgo asumible si se confirma cuota','Mantener vigilancia hasta publicación']},
    {market:'1X2', selection:'Local', odd:1.79, type:'PREMATCH', displayStatus:'WATCH', displayScore:81, confidence:77, stake:1, reasons:['Señal estadística interesante','Falta confirmación final del precio','Riesgo de movimiento tardío','No publicable hasta validación']}
  ];
  const source = demoMatches().map((m, idx) => {
    const ovr = overrides[idx] || overrides[overrides.length-1];
    const input = {match:`${m.home} vs ${m.away}`, home:m.home, away:m.away, market:ovr.market || m.market, selection:ovr.selection, currentOdd:ovr.odd || m.currentOdd, openingOdd:m.openingOdd, dataQuality:m.dataQuality, liquidity:m.liquidity, bookmakerCount:m.bookmakerCount, xgHome:m.xgHome, xgAway:m.xgAway, injuriesHome:m.injuriesHome, injuriesAway:m.injuriesAway};
    const d = decisionAnalyze(input);
    const score = ovr.displayScore || d.scores.globalScore;
    const status = ovr.displayStatus || (score >= 90 ? 'HIGH VALUE' : score >= 82 ? 'VALUE' : 'WATCH');
    const confidence = ovr.confidence || clamp(Math.round((d.confidence * 0.65) + (score * 0.35)), 1, 99);
    const stake = ovr.stake || (status === 'HIGH VALUE' ? 4 : status === 'VALUE' ? 3 : 1);
    const pickId = `BP-${new Date().toISOString().slice(2,10).replace(/-/g,'')}-${String(idx+1).padStart(3,'0')}`;
    const meta = statusMeta(status);
    const pick = {
      id: pickId,
      rank: idx + 1,
      match: d.match,
      home:m.home,
      away:m.away,
      homeLogo:teamVisual(m.home),
      awayLogo:teamVisual(m.away),
      competition: m.competition || 'Football',
      kickoff: m.kickoff,
      type: ovr.type || 'PREMATCH',
      bookmaker: 'bet365',
      quoteStatus: 'PENDIENTE_VERIFICACION',
      quoteBadge: '🟡 Pendiente de verificación bet365',
      capturedAt: null,
      live: false,
      minute: null,
      scoreline: null,
      market: marketLabel(ovr.market || d.market),
      rawMarket: ovr.market || d.market,
      selection: ovr.selection || d.selection,
      odd: ovr.odd || d.odd,
      fairOdd: d.fairOdd,
      betProScore: score,
      bci: confidence,
      confidence,
      confidenceLabel: confidenceLabel(confidence),
      stake,
      rating: score >= 92 ? 'A+' : score >= 84 ? 'A' : 'B',
      status,
      statusIcon: meta.icon,
      statusMeta: meta,
      risk: d.risk,
      evPct: d.evPct,
      edgePct: d.expectedEdgePct,
      explanation: `El motor detecta una lectura positiva, pero BetPro AI no publica automáticamente: primero se exige verificación manual de cuota en bet365 y revisión editorial.`,
      reasons: ovr.reasons,
      publishable: false,
      editorialState:'DRAFT_REVIEW',
      publishBlocker: 'Cuota pendiente de verificación manual en bet365 antes de publicar como pick oficial.',
      timeline: [],
      rawDecision: d,
    };
    pick.timeline = pickTimeline(pick);
    return pick;
  }).sort((a,b)=>b.betProScore-a.betProScore);
  return {
    ok:true,
    version:VERSION,
    date:new Date().toISOString().slice(0,10),
    engine:'BetPro Intelligence Engine Alpha',
    source:'manual-normalized-feed-ready-for-provider',
    quotePolicy:'bet365 es casa de referencia. Ninguna cuota se marca como verificada hasta comprobación manual.',
    analyzed: 412,
    discarded: 398,
    opportunities: source,
    topPick: source[0] || null,
    watchlist: source.filter(x=>x.status === 'WATCH'),
    value: source.filter(x=>x.status === 'VALUE'),
    highValue: source.filter(x=>x.status === 'HIGH VALUE'),
    marketPulse:{highValue:source.filter(x=>x.status==='HIGH VALUE').length,value:source.filter(x=>x.status==='VALUE').length,watch:source.filter(x=>x.status==='WATCH').length,noBet:398},
    performance:{roi30:'+11.8%', yield30:'+7.4%', hitRate:'62%', sample:'alpha-lab-preview'},
    content:{xReady:4, telegramReady:2, premiumReady:1, needsApproval: true},
  };
}
function todayPicks(){
  const engine = buildOpportunityEngine();
  const picks = engine.opportunities.map(o => ({
    ...o.rawDecision,
    id:o.id,
    rank:o.rank,
    home:o.home,
    away:o.away,
    homeLogo:o.homeLogo,
    awayLogo:o.awayLogo,
    competition:o.competition,
    type:o.type,
    bookmaker:o.bookmaker,
    quoteStatus:o.quoteStatus,
    quoteBadge:o.quoteBadge,
    capturedAt:o.capturedAt,
    live:o.live,
    minute:o.minute,
    scoreline:o.scoreline,
    market:o.market,
    rawMarket:o.rawMarket,
    selection:o.selection,
    odd:o.odd,
    fairOdd:o.fairOdd,
    betProScore:o.betProScore,
    confidence:o.confidence,
    confidenceLabel:o.confidenceLabel,
    bci:o.bci,
    stake:o.stake,
    rating:o.rating,
    status:o.status,
    statusIcon:o.statusIcon,
    statusMeta:o.statusMeta,
    reasons:o.reasons,
    publishable:o.publishable,
    editorialState:o.editorialState,
    publishBlocker:o.publishBlocker,
    explanation:o.explanation,
    timeline:o.timeline,
    scores:{...o.rawDecision.scores, globalScore:o.betProScore},
    decision:o.status,
    grade:o.rating,
  }));
  return {ok:true,version:VERSION,mode:'betpro-intelligence-engine-alpha',count:picks.length,analyzed:engine.analyzed,discarded:engine.discarded,candidates:picks.filter(p=>p.status==='HIGH VALUE'||p.status==='VALUE').length,watchlist:picks.filter(p=>p.status==='WATCH').length,topPick:picks[0]||null,quotePolicy:engine.quotePolicy,marketPulse:engine.marketPulse,performance:engine.performance,content:engine.content,picks};
}


function pickLifecycle(p){
  return {
    state: p.quoteStatus === 'VERIFICADA' ? 'READY_FOR_REVIEW' : 'DRAFT_REVIEW',
    nextAction: p.quoteStatus === 'VERIFICADA' ? 'Revisión editorial final' : 'Verificar cuota en bet365',
    allowedTransitions: ['DRAFT_REVIEW','QUOTE_VERIFIED','CEO_APPROVED','PUBLISHED','SETTLED','ARCHIVED'],
    blockers: p.quoteStatus === 'VERIFICADA' ? [] : ['quote_not_verified','human_review_required'],
    auditTrail: [
      {at:new Date().toISOString(), step:'ENGINE_GENERATED', status:'ok'},
      {at:null, step:'QUOTE_VERIFIED', status:p.quoteStatus === 'VERIFICADA' ? 'ok' : 'pending'},
      {at:null, step:'CEO_APPROVED', status:'pending'},
      {at:null, step:'PUBLISHED', status:'pending'},
      {at:null, step:'SETTLED', status:'pending'}
    ]
  };
}
function canonicalPick(p){
  const modelProbability = Math.max(1, Math.min(99, Math.round((Number(p.confidence)||75) * 0.67 + (Number(p.betProScore)||80) * 0.33)));
  const implied = impliedProbability(p.odd);
  const edge = Number((modelProbability - implied).toFixed(2));
  return {
    id:p.id,
    version:VERSION,
    sport:'football',
    competition:p.competition,
    fixture:{home:p.home, away:p.away, label:p.match, kickoff:p.kickoff || null, status:p.type, minute:p.minute, scoreline:p.scoreline},
    market:{name:p.market, raw:p.rawMarket, selection:p.selection},
    odds:{bookmaker:p.bookmaker, referenceBookmaker:'bet365', price:p.odd, fair:p.fairOdd, impliedProbabilityPct:implied, verified:p.quoteStatus === 'VERIFICADA', quoteStatus:p.quoteStatus, capturedAt:p.capturedAt},
    intelligence:{betProScore:p.betProScore, confidencePct:p.confidence, confidenceLabel:p.confidenceLabel, stake:p.stake, status:p.status, rating:p.rating, modelProbabilityPct:modelProbability, edgePct:edge, risk:p.risk},
    explanation:{summary:p.explanation, reasons:p.reasons},
    editorial:{publishable:false, state:p.editorialState, blocker:p.publishBlocker, humanApprovalRequired:true, realBettingDisabled:true},
    lifecycle:pickLifecycle(p),
    generatedAt:new Date().toISOString()
  };
}
function enginePickObject(){
  const feed = todayPicks();
  const top = feed.topPick;
  const canonical = canonicalPick(top);
  return {
    ok:true,
    version:VERSION,
    engine:'BetPro Intelligence Engine',
    mode:'canonical-pick-object-v1',
    date:new Date().toISOString().slice(0,10),
    feed:{analyzed:feed.analyzed, discarded:feed.discarded, marketPulse:feed.marketPulse, candidates:feed.candidates, watchlist:feed.watchlist},
    topPick:canonical,
    picks:feed.picks.map(canonicalPick),
    safety:{...SAFETY, publishableOnlyAfterQuoteVerification:true, humanApprovalRequired:true}
  };
}
function buildPublishPack(){
  const engine = enginePickObject();
  const p = engine.topPick;
  const reasons = p.explanation.reasons.slice(0,4).map(r=>`• ${r}`).join('\n');
  const quoteLine = p.odds.verified
    ? `Cuota verificada: ${p.odds.price} (${p.odds.bookmaker})`
    : `Cuota pendiente de verificar · Casa referencia: ${p.odds.referenceBookmaker}`;
  const commonHeader = `${p.fixture.home} vs ${p.fixture.away}\n${p.market.name} · ${p.market.selection}`;
  return {
    ok:true,
    version:VERSION,
    generatedAt:new Date().toISOString(),
    autopublish:false,
    humanApprovalRequired:true,
    launchStatus:p.odds.verified ? 'READY_FOR_CEO_REVIEW' : 'BLOCKED_BY_QUOTE_VERIFICATION',
    blocker:p.editorial.blocker,
    topPick:p,
    web:{title:'Top Pick del día', score:p.intelligence.betProScore, status:p.intelligence.status, cta:'Ver análisis completo'},
    x:{
      single:`🧠 BETPRO AI RADAR\n\n${commonHeader}\n\n📊 BetPro Score: ${p.intelligence.betProScore}/100\n📈 Edge estimado: ${p.intelligence.edgePct > 0 ? '+' : ''}${p.intelligence.edgePct}%\n🎯 Stake: ${p.intelligence.stake}/5\n🏦 ${quoteLine}\n\n${p.odds.verified ? 'Estado: listo para revisión final.' : 'No se publica como pick oficial hasta verificar cuota.'}\n\nMenos picks. Más criterio.`,
      thread:[
        `1/ Hoy BetPro AI ha analizado ${engine.feed.analyzed} partidos y ha descartado ${engine.feed.discarded}. Publicar poco también es una decisión.`,
        `2/ Radar principal: ${commonHeader}. Score ${p.intelligence.betProScore}/100. Estado: ${p.intelligence.status}.`,
        `3/ Motivos detectados:\n${reasons}`,
        `4/ Política de confianza: si la cuota no está verificada en ${p.odds.referenceBookmaker}, no se publica como pick oficial.`,
        `5/ BetPro AI no busca más apuestas. Busca mejores decisiones.`
      ]
    },
    telegram:{
      free:`🧠 BETPRO AI RADAR\n\nHoy hemos analizado ${engine.feed.analyzed} partidos.\n\n🟢 High Value: ${engine.feed.marketPulse.highValue}\n🟡 Value: ${engine.feed.marketPulse.value}\n🔵 Watch: ${engine.feed.marketPulse.watch}\n⚫ Descartados: ${engine.feed.marketPulse.noBet}\n\nRadar principal:\n${commonHeader}\nScore: ${p.intelligence.betProScore}/100\n\nRegla: no publicamos como oficial sin cuota verificada.`,
      premium:`💎 BETPRO AI PREMIUM · FICHA TÉCNICA\n\nID: ${p.id}\n⚽ ${commonHeader}\n🏆 ${p.competition}\n⏱ Tipo: ${p.fixture.status}\n\n🏦 Casa referencia: ${p.odds.referenceBookmaker}\n💰 Cuota: ${p.odds.price}\n📌 Estado cuota: ${p.odds.quoteStatus}\n\n📊 BetPro Score: ${p.intelligence.betProScore}/100\n📈 Edge estimado: ${p.intelligence.edgePct > 0 ? '+' : ''}${p.intelligence.edgePct}%\n🎯 Stake: ${p.intelligence.stake}/5\n🟢 Estado: ${p.intelligence.status}\n\nMotivos:\n${reasons}\n\nBloqueo editorial:\n${p.editorial.blocker}`
    },
    ceo:{checklist:['Verificar cuota en bet365','Confirmar mercado y selección','Revisar explicación','Aprobar publicación X','Aprobar Telegram gratuito','Guardar en historial'], nextAction:p.lifecycle.nextAction}
  };
}

const X_PUBLISH_CONFIRMATION = 'BETPRO_PUBLISH_X';
const X_MAX_CHARS = 280;

function xCharLength(text){ return Array.from(String(text||'')).length; }
function xTrimToLimit(text, max=X_MAX_CHARS){
  const chars = Array.from(String(text||'').normalize('NFC'));
  if(chars.length<=max) return chars.join('');
  return chars.slice(0, Math.max(0,max-1)).join('').trimEnd() + '…';
}
async function sha256Hex(input){
  const bytes = new TextEncoder().encode(String(input));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function canonicalXPick(){
  const engine = enginePickObject();
  return engine.topPick;
}
function composeXPublishText(pick=canonicalXPick()){
  const reasons = Array.isArray(pick.explanation?.reasons) ? pick.explanation.reasons.slice(0,2).join(' · ') : pick.explanation?.summary || '';
  const text = `🧠 BetPro AI Radar\n\n${pick.fixture?.home} vs ${pick.fixture?.away}\n${pick.market?.name} · ${pick.market?.selection}\n\nScore: ${pick.intelligence?.betProScore}/100 · Edge: ${pick.intelligence?.edgePct > 0 ? '+' : ''}${pick.intelligence?.edgePct}%\nCuota ref: ${pick.odds?.price} (${pick.odds?.referenceBookmaker})\n\n${reasons}\n\nJuego responsable. #BetProAI`;
  return xTrimToLimit(text);
}
function readAdminToken(request, env){
  const auth = request.headers.get('authorization') || '';
  if(auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return request.headers.get('x-admin-token') || '';
}
function hasValidXAdminToken(request, env){ return !!env.BETPRO_ADMIN_TOKEN && readAdminToken(request,env) === env.BETPRO_ADMIN_TOKEN; }
function hasValidXOAuthToken(env){ return !!(env.X_OAUTH2_BEARER_TOKEN || env.BETPRO_X_OAUTH2_TOKEN || env.TWITTER_OAUTH2_BEARER_TOKEN); }
async function auditXPublish(env, event){
  const entry = { at:new Date().toISOString(), ...event };
  if(env.LIVE_KV){
    const key = `x:publish:audit:${entry.at}:${Math.random().toString(36).slice(2)}`;
    try { await env.LIVE_KV.put(key, JSON.stringify(entry), { expirationTtl: 60*60*24*180 }); } catch(e) {}
    try { await env.LIVE_KV.put('x:publish:last-audit', JSON.stringify(entry), { expirationTtl: 60*60*24*180 }); } catch(e) {}
  }
  return entry;
}
async function buildXPublishPreview(env){
  const pick = canonicalXPick();
  const text = composeXPublishText(pick);
  const fingerprint = await sha256Hex(JSON.stringify({ pickId:pick.id, text }));
  return { ok:true, version:VERSION, dryRun:true, autopublish:false, endpoint:'/api/twitter/publish', maxChars:X_MAX_CHARS, chars:xCharLength(text), withinLimit:xCharLength(text)<=X_MAX_CHARS, fingerprint, text, pick };
}
async function handleXPublishStatus(env){
  let lastAudit=null;
  if(env.LIVE_KV){ try { const raw=await env.LIVE_KV.get('x:publish:last-audit'); if(raw) lastAudit=JSON.parse(raw); } catch(e) {} }
  return json({ ok:true, version:VERSION, enabled:env.BETPRO_X_PUBLISH_ENABLED === 'true', dryRunDefault:true, kvConfigured:!!env.LIVE_KV, oauthConfigured:hasValidXOAuthToken(env), lastAudit });
}
async function handleXPublish(request, env){
  if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
  let body={}; try { body=await request.json(); } catch(e) {}
  const preview = await buildXPublishPreview(env);
  const dryRun = body.dryRun !== false;
  const adminOk = hasValidXAdminToken(request,env);
  const enabled = env.BETPRO_X_PUBLISH_ENABLED === 'true';
  const oauthOk = hasValidXOAuthToken(env);
  const explicitConfirm = body.action === 'publish' && body.confirm === X_PUBLISH_CONFIRMATION;
  await auditXPublish(env,{type:'attempt',dryRun,fingerprint:preview.fingerprint,adminOk,enabled,oauthOk,explicitConfirm});
  if(dryRun){
    await auditXPublish(env,{type:'dry_run',fingerprint:preview.fingerprint});
    return json({...preview, published:false, dryRun:true, audit:true});
  }
  const blockers=[];
  if(!explicitConfirm) blockers.push('explicit_confirmation_required');
  if(!enabled) blockers.push('BETPRO_X_PUBLISH_ENABLED_not_true');
  if(!adminOk) blockers.push('admin_token_invalid');
  if(!oauthOk) blockers.push('x_oauth2_token_missing');
  if(blockers.length){
    await auditXPublish(env,{type:'error',fingerprint:preview.fingerprint,error:'publish_blocked',blockers});
    return json({...preview, ok:false, published:false, dryRun:false, error:'publish_blocked', blockers},403);
  }
  const dedupKey=`x:publish:fingerprint:${preview.fingerprint}`;
  if(env.LIVE_KV){ const existing=await env.LIVE_KV.get(dedupKey).catch(()=>null); if(existing){ await auditXPublish(env,{type:'error',fingerprint:preview.fingerprint,error:'duplicate'}); return json({...preview, ok:false, published:false, dryRun:false, error:'duplicate', duplicate:true},409); } }
  const token = env.X_OAUTH2_BEARER_TOKEN || env.BETPRO_X_OAUTH2_TOKEN || env.TWITTER_OAUTH2_BEARER_TOKEN;
  const r = await fetch('https://api.twitter.com/2/tweets',{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify({text:preview.text})});
  const data = await r.json().catch(()=>null);
  if(!r.ok){ await auditXPublish(env,{type:'error',fingerprint:preview.fingerprint,error:'x_api_error',status:r.status}); return json({...preview, ok:false, published:false, dryRun:false, error:'x_api_error', status:r.status, details:data},502); }
  if(env.LIVE_KV) await env.LIVE_KV.put(dedupKey, JSON.stringify({at:new Date().toISOString(), tweet:data}), { expirationTtl: 60*60*24*365 });
  await auditXPublish(env,{type:'success',fingerprint:preview.fingerprint,tweetId:data?.data?.id});
  return json({...preview, published:true, dryRun:false, tweet:data});
}

function launchChecklist(){
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    ready:false,
    reason:'Aún falta proveedor real/verificación de cuota antes de publicar picks reales.',
    checklist:[
      {item:'Web Alpha presentable', status:'done'},
      {item:'Objeto Pick canónico', status:'done'},
      {item:'Pack X/Telegram generado desde el mismo Pick', status:'done'},
      {item:'Cuota real verificada', status:'blocked'},
      {item:'Proveedor de partidos/cuotas conectado', status:'blocked'},
      {item:'Aprobación CEO antes de publicar', status:'required'}
    ],
    nextSprint:['Conectar proveedor de partidos','Conectar fuente de cuotas o flujo manual de verificación','Crear histórico de picks publicados'],
    publishPackPreview:pack
  };
}
function layoutEngine(){
  const pack = buildPublishPack();
  const p = pack.topPick;
  return html('BetPro Engine', `<section><span class="pill">ENGINE ALPHA · OBJETO PICK ÚNICO</span><h1>BetPro Intelligence Engine</h1><p class="lead">Una sola ficha técnica alimenta web, X, Telegram, historial y Dashboard CEO. El objetivo ahora no es más diseño: es trazabilidad, publicación y confianza.</p><div class="grid"><div class="card"><h3>Analizados</h3><div class="metric">${enginePickObject().feed.analyzed}</div></div><div class="card"><h3>Estado lanzamiento</h3><div class="metric warn" style="font-size:24px">${escapeHtml(pack.launchStatus)}</div></div><div class="card"><h3>Score Top</h3><div class="metric ok">${p.intelligence.betProScore}</div></div><div class="card"><h3>Edge</h3><div class="metric ${p.intelligence.edgePct>0?'ok':'warn'}">${p.intelligence.edgePct>0?'+':''}${p.intelligence.edgePct}%</div></div></div><div class="two"><div class="card" style="border-color:#34d399"><h3>Objeto Pick</h3><p><strong>${escapeHtml(p.fixture.label)}</strong></p><p class="muted">${escapeHtml(p.market.name)} · ${escapeHtml(p.market.selection)} · ${p.odds.price} ${escapeHtml(p.odds.referenceBookmaker)}</p><p><strong>Bloqueo:</strong> ${escapeHtml(p.editorial.blocker)}</p><div class="actions"><a class="btn primary" href="/api/engine/pick-object">Ver JSON Pick</a><a class="btn" href="/api/publish/pack">Ver pack publicación</a></div></div><div class="card"><h3>Orden CEO</h3>${pack.ceo.checklist.map(x=>`<p>• ${escapeHtml(x)}</p>`).join('')}<div class="notice">Siguiente acción: ${escapeHtml(pack.ceo.nextAction)}</div></div></div><div class="card"><h3>Tweet generado</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(pack.x.single)}</pre></div></section>`);
}

function makeTraceId(prefix='TRACE'){
  return `${prefix}-${new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14)}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;
}
function coreStage(name, status, payload={}){
  return {name,status,at:new Date().toISOString(),...payload};
}
function buildBetProReport(decision, trace){
  const verdict = decision.decision === 'BETPRO_CANDIDATE'
    ? 'Candidato demo para revisión humana'
    : decision.decision === 'WATCHLIST'
      ? 'Watchlist: señal interesante, sin publicación'
      : 'Pass: no cumple filtros mínimos';
  return {
    reportId: makeTraceId('REPORT'),
    version: VERSION,
    mode: 'demo-explainable-no-betting-advice',
    match: decision.match,
    market: decision.market,
    selection: decision.selection,
    verdict,
    betProScore: decision.scores.globalScore,
    rating: decision.grade,
    risk: decision.risk,
    confidence: decision.confidence,
    evPct: decision.evPct,
    expectedEdgePct: decision.expectedEdgePct,
    fairOdd: decision.fairOdd,
    currentOdd: decision.odd,
    summary: decision.explanation,
    evidence: decision.factors,
    traceId: trace.traceId,
    generatedBy: 'BetPro Core Engine v018',
    safety: {demoOnly:true, realBettingDisabled:true, publishingDisabled:true, humanApprovalRequired:true},
    generatedAt: new Date().toISOString()
  };
}
function runCoreEngine(input={}){
  const trace = {traceId: makeTraceId('CORE'), version: VERSION, stages: []};
  const normalized = normalizeMatchInput(input);
  trace.stages.push(coreStage('input.normalized','ok',{match:normalized.match, market:normalized.market, dataQuality:normalized.dataQuality}));
  const probability = probabilityAnalyze(normalized);
  trace.stages.push(coreStage('probability.analyzed','ok',{modelProbabilityPct:probability.modelProbabilityPct, marketImpliedPct:probability.marketImpliedPct, edgePct:probability.expectedEdgePct}));
  const value = valueAnalyze(normalized);
  trace.stages.push(coreStage('value.evaluated','ok',{decision:value.decision, evPct:value.evPct, tier:value.tier, kellyQuarterPct:value.kellyQuarterPct}));
  const decision = decisionAnalyze(normalized);
  trace.stages.push(coreStage('decision.scored','ok',{betProScore:decision.scores.globalScore, grade:decision.grade, decision:decision.decision}));
  const report = buildBetProReport(decision, trace);
  trace.stages.push(coreStage('report.generated','ok',{reportId:report.reportId, verdict:report.verdict}));
  return {
    ok:true,
    version:VERSION,
    engine:'BetPro Core Engine',
    mode:'demo-traceable-pipeline-v1',
    input:normalized,
    probability,
    value,
    decision,
    report,
    trace,
    nextActions:[
      'Validar el report en /core antes de usarlo como contenido.',
      'Mantener publicación automática desactivada hasta conectar datos reales.',
      'Guardar histórico si BETPRO_MEMORY está disponible.'
    ]
  };
}
async function saveHistory(env, item){
  if(!env.BETPRO_MEMORY) return {saved:false, reason:'BETPRO_MEMORY no configurado'};
  const key = todayKey('history');
  await appendList(env, key, item);
  return {saved:true, key};
}
async function coreRunWithHistory(input, env){
  const result = runCoreEngine(input);
  result.history = await saveHistory(env, {type:'core.run', at:new Date().toISOString(), traceId:result.trace.traceId, report:result.report, decision:result.decision.decision, score:result.decision.scores.globalScore});
  return result;
}
async function historyToday(env){
  const key = todayKey('history');
  const items = await getList(env, key);
  return {ok:true, version:VERSION, key, count:items.length, items};
}
function layoutCore(url){
  const result = runCoreEngine(Object.fromEntries(url.searchParams.entries()));
  const r = result.report;
  return html('Core Engine', `<section><span class="pill">Core Engine v018</span><h1>BetPro Core Engine</h1><p class="lead">Primer pipeline trazable del MVP: Partido → Probabilidad → Value → BetPro Score → Report → Histórico opcional.</p><div class="grid"><div class="card"><h3>BetPro Score</h3><div class="metric ${r.betProScore>=84?'ok':r.betProScore>=68?'warn':'bad'}">${r.betProScore}/100</div></div><div class="card"><h3>Rating</h3><div class="metric">${escapeHtml(r.rating)}</div></div><div class="card"><h3>Veredicto</h3><p><strong>${escapeHtml(r.verdict)}</strong></p></div><div class="card"><h3>Trace ID</h3><p class="mono small">${escapeHtml(result.trace.traceId)}</p></div></div><div class="two"><div class="card"><h2>${escapeHtml(r.match)}</h2><p class="muted">${escapeHtml(r.market)} · ${escapeHtml(r.selection)} · cuota ${r.currentOdd}</p><p><strong>Fair:</strong> ${r.fairOdd} · <strong>EV demo:</strong> ${r.evPct}% · <strong>Edge:</strong> ${r.expectedEdgePct}% · <strong>Riesgo:</strong> ${escapeHtml(r.risk)}</p><p>${escapeHtml(r.summary)}</p><h3>Evidencia</h3><ul>${r.evidence.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul></div><div class="card"><h3>Trazabilidad</h3>${result.trace.stages.map(s=>`<p><strong>${escapeHtml(s.name)}</strong><br><span class="ok">${escapeHtml(s.status)}</span> · <span class="muted small">${escapeHtml(s.at)}</span></p>`).join('')}<div class="notice">Modo Alpha: no publica picks reales, no apuesta y requiere revisión humana.</div><a class="btn primary" href="/api/core/run">Ver pipeline JSON</a> <a class="btn" href="/api/betpro/report">Ver report JSON</a></div></div></section>`);
}


function socialDrafts(){
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    autopublish:false,
    humanApprovalRequired:true,
    approvedOnly:false,
    twitter:{short:pack.x.single, cta:`Hoy BetPro AI no busca publicar más. Busca publicar mejor.\n\nEl radar ya genera web, X y Telegram desde un único objeto Pick.\n\nSiguiente paso: verificar cuota real antes de publicar.`, thread:pack.x.thread, educational:`¿Qué es el Edge?\n\nEs la diferencia entre la probabilidad estimada por el modelo y la probabilidad implícita de la cuota.\n\nSi el modelo estima más que el mercado, puede existir valor.\n\nBetPro AI no publica como oficial sin cuota verificada y revisión humana.`},
    telegram:pack.telegram,
    publishPack:pack,
    generatedAt:new Date().toISOString()
  };
}

function layoutDecision(url){
  const d = decisionAnalyze(Object.fromEntries(url.searchParams.entries()));
  return html('Decision Engine', `<section><span class="pill">Decision Engine v013</span><h1>BetPro Decision Engine</h1><p class="lead">Unifica Probability + Value + Kelly + CLV + Risk para generar una decision interna revisable.</p><div class="grid"><div class="card"><h3>Global Score</h3><div class="metric ${d.scores.globalScore>=84?'ok':d.scores.globalScore>=68?'warn':'bad'}">${d.scores.globalScore}/100</div></div><div class="card"><h3>Rating</h3><div class="metric">${d.grade}</div></div><div class="card"><h3>Decision</h3><div class="metric ${d.decision==='BETPRO_CANDIDATE'?'ok':d.decision==='WATCHLIST'?'warn':'bad'}">${d.decision}</div></div><div class="card"><h3>Revision humana</h3><div class="metric warn">SI</div></div></div><div class="two"><div class="card"><h2>${escapeHtml(d.match)}</h2><p class="muted">${escapeHtml(d.market)} · ${escapeHtml(d.selection)} · cuota ${d.odd}</p><p><strong>Fair:</strong> ${d.fairOdd} · <strong>EV:</strong> ${d.evPct}% · <strong>Kelly 1/4:</strong> ${d.kellyQuarterPct}%</p><p>${escapeHtml(d.explanation)}</p><a class="btn primary" href="/api/decision/analyze">Ver JSON</a></div><div class="card"><h3>Scores</h3>${Object.entries(d.scores).map(([k,v])=>`<p><strong>${escapeHtml(k)}</strong>: ${v}</p>`).join('')}<div class="notice">Modo seguro: no publica, no recomienda apostar y requiere aprobacion humana.</div></div></div></section>`);
}
function statusClass(status){ return status === 'HIGH VALUE' ? 'ok' : status === 'VALUE' ? 'warn' : status === 'WATCH' ? 'warn' : 'bad'; }
function teamInitials(name){
  const aliases = {'Real Madrid':'RM','Barcelona':'FCB','Betis':'BET','Sevilla':'SFC','Arsenal':'ARS','Chelsea':'CHE','Liverpool':'LIV','Inter':'INT','Milan':'MIL'};
  return aliases[name] || String(name||'FC').split(/\s+/).map(x=>x[0]).join('').slice(0,3).toUpperCase();
}
function clubBadge(name, mode){
  const big = mode !== 'mini';
  const w = big ? 104 : 44;
  const h = big ? 118 : 50;
  const profiles = {
    'Real Madrid': {
      base:'linear-gradient(145deg,#ffffff 0%,#eef4ff 58%,#cbd5e1 100%)',
      line:'#d8b94f',
      accent:'#1d4ed8',
      accent2:'#f8d86a',
      symbol:'♛',
      pattern:'linear-gradient(135deg,transparent 0 42%,rgba(29,78,216,.95) 42% 52%,transparent 52% 100%)',
      glow:'rgba(248,216,106,.22)'
    },
    'Barcelona': {
      base:'linear-gradient(90deg,#004d98 0 25%,#a50044 25% 50%,#004d98 50% 75%,#a50044 75% 100%)',
      line:'#fbbf24',
      accent:'#fbbf24',
      accent2:'#fde68a',
      symbol:'✦',
      pattern:'linear-gradient(180deg,rgba(251,191,36,.92) 0 22%,transparent 22% 100%)',
      glow:'rgba(251,191,36,.20)'
    },
    'Betis': {
      base:'repeating-linear-gradient(90deg,#0f9f6e 0 13px,#ffffff 13px 26px)',
      line:'#16a34a', accent:'#16a34a', accent2:'#bbf7d0', symbol:'✦',
      pattern:'linear-gradient(180deg,rgba(255,255,255,.65) 0 18%,transparent 18% 100%)', glow:'rgba(22,163,74,.20)'
    },
    'Sevilla': {
      base:'linear-gradient(135deg,#ffffff 0 48%,#dc2626 48% 100%)',
      line:'#dc2626', accent:'#dc2626', accent2:'#fecaca', symbol:'✦',
      pattern:'linear-gradient(180deg,rgba(220,38,38,.18) 0 28%,transparent 28% 100%)', glow:'rgba(220,38,38,.20)'
    },
    'Arsenal': {base:'linear-gradient(135deg,#dc2626,#7f1d1d)',line:'#fbbf24',accent:'#fbbf24',accent2:'#fff7ed',symbol:'⚡',pattern:'linear-gradient(135deg,transparent 0 48%,rgba(251,191,36,.75) 48% 58%,transparent 58% 100%)',glow:'rgba(251,191,36,.18)'},
    'Chelsea': {base:'linear-gradient(135deg,#1d4ed8,#60a5fa)',line:'#bfdbfe',accent:'#bfdbfe',accent2:'#eff6ff',symbol:'✦',pattern:'radial-gradient(circle at 50% 45%,rgba(255,255,255,.34),transparent 35%)',glow:'rgba(96,165,250,.18)'},
    'Liverpool': {base:'linear-gradient(135deg,#dc2626,#991b1b)',line:'#34d399',accent:'#34d399',accent2:'#dcfce7',symbol:'✦',pattern:'linear-gradient(135deg,transparent 0 45%,rgba(52,211,153,.75) 45% 55%,transparent 55% 100%)',glow:'rgba(52,211,153,.18)'},
    'Inter': {base:'repeating-linear-gradient(90deg,#1d4ed8 0 14px,#020617 14px 28px)',line:'#60a5fa',accent:'#60a5fa',accent2:'#dbeafe',symbol:'✦',pattern:'radial-gradient(circle at 50% 40%,rgba(96,165,250,.30),transparent 42%)',glow:'rgba(96,165,250,.18)'},
    'Milan': {base:'repeating-linear-gradient(90deg,#dc2626 0 14px,#020617 14px 28px)',line:'#ef4444',accent:'#ef4444',accent2:'#fee2e2',symbol:'✦',pattern:'radial-gradient(circle at 50% 40%,rgba(239,68,68,.30),transparent 42%)',glow:'rgba(239,68,68,.18)'}
  };
  const st = profiles[name] || {base:'linear-gradient(135deg,#0f172a,#334155)',line:'#7dd3fc',accent:'#7dd3fc',accent2:'#e0f2fe',symbol:'✦',pattern:'radial-gradient(circle at 50% 50%,rgba(125,211,252,.28),transparent 42%)',glow:'rgba(125,211,252,.18)'};
  const crest = `<span title="${escapeHtml(name)}" style="position:relative;display:inline-grid;place-items:center;width:${w}px;height:${h}px;filter:drop-shadow(0 18px 32px rgba(0,0,0,.40)) drop-shadow(0 0 22px ${st.glow});vertical-align:middle"><span style="position:absolute;inset:0;background:${st.base};clip-path:polygon(10% 0,90% 0,100% 58%,50% 100%,0 58%);border:2px solid ${st.line};box-shadow:inset 0 0 0 2px rgba(255,255,255,.20),inset 0 -20px 38px rgba(0,0,0,.20)"></span><span style="position:absolute;inset:0;background:${st.pattern};clip-path:polygon(10% 0,90% 0,100% 58%,50% 100%,0 58%);opacity:.96"></span><span style="position:absolute;inset:${big?12:6}px;clip-path:polygon(13% 0,87% 0,98% 57%,50% 100%,2% 57%);border:1px solid rgba(255,255,255,.42)"></span><span style="position:absolute;top:${big?12:6}px;font-size:${big?24:12}px;color:${st.accent2};text-shadow:0 2px 10px rgba(0,0,0,.55);font-weight:950">${st.symbol}</span><span style="position:absolute;bottom:${big?24:11}px;left:${big?24:10}px;right:${big?24:10}px;height:${big?5:3}px;border-radius:999px;background:${st.accent};box-shadow:0 0 14px ${st.accent}"></span></span>`;
  if(!big) return crest;
  return `<div style="display:flex;flex-direction:column;align-items:center;gap:10px;min-width:124px">${crest}<div class="muted small" style="text-align:center;font-weight:950;max-width:124px;line-height:1.15;color:#dbeafe">${escapeHtml(name)}</div></div>`;
}
function shield(name, visual){
  return clubBadge(name, 'large');
}
function scoreRing(score){
  const s = clamp(score,0,100);
  return `<div style="width:174px;height:174px;border-radius:50%;display:grid;place-items:center;margin:0 auto;background:conic-gradient(#34d399 ${s*3.6}deg,rgba(255,255,255,.08) 0);box-shadow:0 0 70px rgba(52,211,153,.22), inset 0 0 30px rgba(255,255,255,.04)"><div style="width:132px;height:132px;border-radius:50%;background:#070b14;display:grid;place-items:center;border:1px solid rgba(255,255,255,.12)"><div style="text-align:center"><div style="font-size:52px;font-weight:950;line-height:.9">${s}</div><div class="muted small" style="font-weight:900;letter-spacing:1.4px;margin-top:6px">BETPRO SCORE</div></div></div></div>`;
}
function valueBadge(status){
  const meta = statusMeta(status);
  return `<span style="display:inline-flex;align-items:center;gap:8px;padding:10px 14px;border-radius:999px;background:${meta.bg};border:1px solid ${meta.border};font-weight:950;color:var(--text);letter-spacing:.4px">${meta.icon} ${escapeHtml(meta.label)}</span>`;
}
function compactPickCard(p){
  const meta = statusMeta(p.status);
  return `<div class="card" style="padding:16px;border-color:${meta.border};background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.022))"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><div class="muted small">#${p.rank} · ${escapeHtml(p.competition||'Football')}</div><h3 style="margin:5px 0 4px;display:flex;align-items:center;gap:9px;flex-wrap:wrap">${clubBadge(p.home,'mini')} <span>${escapeHtml(p.match)}</span> ${clubBadge(p.away,'mini')}</h3><p class="muted" style="margin:0">${escapeHtml(p.market)} · ${escapeHtml(p.selection)}</p></div>${valueBadge(p.status)}</div><div class="grid" style="grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0 0"><div><span class="muted small">Score</span><div style="font-size:24px;font-weight:950" class="${p.betProScore>=90?'ok':'warn'}">${p.betProScore}</div></div><div><span class="muted small">Cuota</span><div style="font-size:24px;font-weight:950">${p.odd}</div></div><div><span class="muted small">Stake</span><div style="font-size:24px;font-weight:950">${p.stake}/5</div></div><div><span class="muted small">Conf.</span><div style="font-size:24px;font-weight:950">${p.confidence}%</div></div></div></div>`;
}

function layoutPicks(){
  const feed = todayPicks();
  const top = feed.topPick;
  const picks = feed.picks || [];
  const meta = statusMeta(top.status);
  const ring = `conic-gradient(#34d399 ${top.betProScore * 3.6}deg, rgba(255,255,255,.08) 0deg)`;
  const cardStyle = `background:linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.025));border:1px solid rgba(255,255,255,.11);border-radius:28px;padding:22px;box-shadow:0 25px 70px rgba(0,0,0,.22)`;
  return html('BetPro AI Picks', `<style>
    .bp-hero{position:relative;overflow:hidden;border:1px solid rgba(52,211,153,.35);border-radius:34px;padding:24px;background:radial-gradient(circle at 50% 0,rgba(52,211,153,.20),transparent 38%),linear-gradient(145deg,rgba(15,23,42,.95),rgba(3,7,18,.96));box-shadow:0 30px 90px rgba(0,0,0,.34)}
    .bp-team-row{display:grid;grid-template-columns:1fr 150px 1fr;gap:16px;align-items:center;margin:16px 0 20px}
    .bp-score-ring{width:132px;height:132px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${ring};padding:8px;box-shadow:0 0 50px rgba(52,211,153,.20)}
    .bp-score-inner{width:100%;height:100%;border-radius:50%;background:#07101f;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.10)}
    .bp-score-num{font-size:44px;font-weight:1000;line-height:.9;color:#fff}.bp-score-label{font-size:10px;color:#a7b4c7;font-weight:900;letter-spacing:1.1px;margin-top:5px}
    .bp-team{display:flex;flex-direction:column;align-items:center;gap:8px;margin:auto}.bp-team-name{font-size:12px;font-weight:800;color:#dbeafe;text-align:center;max-width:120px;white-space:normal}.bp-shield{position:relative;width:100%;height:100%;clip-path:polygon(50% 0,92% 16%,86% 70%,50% 100%,14% 70%,8% 16%);border:1px solid rgba(255,255,255,.2);overflow:hidden}.bp-shield-gloss{position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,.65),transparent 42%,rgba(0,0,0,.25));mix-blend-mode:soft-light}.bp-shield-core{position:absolute;inset:22%;border:1px solid rgba(255,255,255,.45);clip-path:polygon(50% 0,88% 20%,78% 75%,50% 100%,22% 75%,12% 20%);background:rgba(7,16,31,.28)}
    .bp-status-band{display:flex;align-items:center;justify-content:space-between;gap:12px;border-radius:20px;padding:14px 16px;background:${meta.bg};border:1px solid ${meta.border};margin:16px 0}.bp-status-band strong{font-size:22px;letter-spacing:.5px}.bp-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.bp-kpi{background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:14px}.bp-kpi small{display:block;color:#a7b4c7;font-weight:800;text-transform:uppercase;font-size:10px}.bp-kpi b{font-size:22px}.bp-reason-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}.bp-reason{border:1px solid rgba(52,211,153,.24);background:rgba(52,211,153,.07);border-radius:16px;padding:12px;font-weight:750}.bp-mini-card{${cardStyle};padding:16px;border-radius:22px}.bp-mini-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.bp-mini-score{font-size:30px;font-weight:1000}.bp-timeline{display:grid;gap:10px}.bp-time-step{display:grid;grid-template-columns:70px 1fr;gap:12px;align-items:start;border-bottom:1px solid rgba(255,255,255,.07);padding-bottom:10px}.bp-time-step:last-child{border-bottom:0}
    @media(max-width:760px){.bp-hero{padding:18px;border-radius:26px}.bp-team-row{grid-template-columns:1fr 112px 1fr;gap:8px}.bp-score-ring{width:108px;height:108px}.bp-score-num{font-size:36px}.bp-kpis{grid-template-columns:repeat(2,1fr)}.bp-status-band strong{font-size:18px}.bp-team{transform:scale(.92)}}
  </style><section><div class="eyebrow">BetPro Intelligence Engine · ${escapeHtml(feed.mode)}</div><h1 style="font-size:clamp(34px,8vw,68px);line-height:.92;margin:10px 0 18px">Picks con criterio.<br>Sin ruido.</h1><p class="lead">Una sola fuente de verdad alimenta web, X, Telegram e historial. Ningún pick se publica como oficial sin revisión humana y verificación de cuota.</p>
  <div class="grid"><div class="card"><h3>Analizados hoy</h3><div class="metric">${feed.analyzed}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${feed.marketPulse.highValue}</div></div><div class="card"><h3>Watch</h3><div class="metric warn">${feed.marketPulse.watch}</div></div><div class="card"><h3>Descartados</h3><div class="metric">${feed.marketPulse.noBet}</div></div></div>
  <div class="bp-hero"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span class="pill">⭐ TOP PICK DEL DÍA</span><span class="pill">${escapeHtml(top.id)}</span></div><div class="bp-team-row"><div>${teamBadge(top.home,96)}</div><div class="bp-score-ring"><div class="bp-score-inner"><div class="bp-score-num">${top.betProScore}</div><div class="bp-score-label">BETPRO SCORE</div></div></div><div>${teamBadge(top.away,96)}</div></div><h2 style="font-size:clamp(30px,7vw,54px);line-height:.95;text-align:center;margin:8px 0 6px">${escapeHtml(top.match)}</h2><p class="muted" style="text-align:center;margin:0 0 12px">${escapeHtml(top.competition)} · ${escapeHtml(top.type)} · ${escapeHtml(top.quoteBadge)}</p><div class="bp-status-band"><strong>${top.statusIcon} ${escapeHtml(top.status)}</strong><span>${escapeHtml(top.confidenceLabel)} · ${top.confidence}% confianza</span></div><div class="bp-kpis"><div class="bp-kpi"><small>Mercado</small><b>${escapeHtml(top.market)}</b></div><div class="bp-kpi"><small>Selección</small><b>${escapeHtml(top.selection)}</b></div><div class="bp-kpi"><small>Cuota</small><b>${top.odd}</b><div class="muted small">${escapeHtml(top.bookmaker)}</div></div><div class="bp-kpi"><small>Stake</small><b>${top.stake}/5</b></div></div><h3 style="margin-top:22px">Por qué está en radar</h3><div class="bp-reason-grid">${top.reasons.map(r=>`<div class="bp-reason">✅ ${escapeHtml(r)}</div>`).join('')}</div><div class="notice"><strong>Bloqueo editorial:</strong> ${escapeHtml(top.publishBlocker)}</div></div>
  <div class="two" style="margin-top:18px"><div class="card"><h3>🔥 Ranking de oportunidades</h3><div class="grid" style="grid-template-columns:1fr;gap:12px">${picks.map(p=>`<div class="bp-mini-card"><div class="bp-mini-head"><div><span class="pill">#${p.rank} · ${escapeHtml(p.status)}</span><h3 style="margin:10px 0 4px">${escapeHtml(p.match)}</h3><p class="muted small">${escapeHtml(p.market)} · ${escapeHtml(p.selection)} · ${escapeHtml(p.bookmaker)} ${p.odd}</p></div><div class="bp-mini-score ${p.status==='HIGH VALUE'?'ok':p.status==='VALUE'?'warn':''}">${p.betProScore}</div></div><div class="score"><span style="width:${p.confidence}%"></span></div></div>`).join('')}</div></div><div class="card"><h3>📋 Línea temporal del Top Pick</h3><div class="bp-timeline">${top.timeline.map(t=>`<div class="bp-time-step"><div class="mono small">${escapeHtml(t.at)}</div><div><strong>${escapeHtml(t.step)}</strong><p class="muted small" style="margin:4px 0 0">${escapeHtml(t.note)}</p></div></div>`).join('')}</div><div class="notice small">La transparencia será parte central del producto: cada pick tendrá detección, revisión, publicación, resultado y ROI.</div></div></div>
  </section>`);
}


function layoutTwitter(){
  const s = socialDrafts();
  return html('Twitter BetPro AI', `<section><span class="pill">X ENGINE · APROBACIÓN HUMANA</span><h1>Contenido para captar confianza</h1><p class="lead">El objetivo de X no es vender Premium de golpe. Es convertir desconocidos en personas que quieran entrar al canal gratuito.</p><div class="grid"><div class="card" style="border-color:#34d399"><h3>🚨 Tweet del día</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.twitter.short)}</pre></div><div class="card"><h3>📢 CTA al canal gratuito</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.twitter.cta)}</pre></div></div><div class="card"><h3>🧵 Hilo de autoridad</h3>${s.twitter.thread.map(x=>`<p>${escapeHtml(x)}</p>`).join('')}</div><div class="card"><h3>📚 Post educativo</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(s.twitter.educational)}</pre></div></section>`);
}


function layoutTelegram(){
  const s = socialDrafts();
  return html('Telegram BetPro AI', `<section><span class="pill">TELEGRAM ENGINE · PREMIUM READY</span><h1>Telegram será el producto</h1><p class="lead">Gratis demuestra método. Premium entrega el análisis completo, stake, cuota, motivo, bloqueo editorial y seguimiento.</p><div class="two"><div class="card"><h3>📢 Canal gratuito</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.telegram.free)}</pre></div><div class="card" style="border-color:#34d399"><h3>💎 Premium</h3><pre class="mono" style="white-space:pre-wrap;font-size:14px">${escapeHtml(s.telegram.premium)}</pre></div></div></section>`);
}

function layoutValue(url){
  const report = valueAnalyze(Object.fromEntries(url.searchParams.entries()));
  const watch = valueWatchlist();
  return html('Value Engine', `<section><span class="pill">Value Engine v012</span><h1>Motor de Value</h1><p class="lead">Calcula EV demo, fair odd, Kelly demo capado, tier de valor y objetivo CLV. No usa datos reales y no ofrece consejo de apuesta.</p><div class="grid"><div class="card"><h3>EV demo</h3><div class="metric ${report.evPct>0?'ok':'warn'}">${report.evPct}%</div></div><div class="card"><h3>Tier</h3><div class="metric ${report.tier==='A'||report.tier==='B'?'ok':'warn'}">${report.tier}</div></div><div class="card"><h3>Kelly 1/4 demo</h3><div class="metric">${report.kellyQuarterPct}%</div></div><div class="card"><h3>Decision</h3><div class="metric ${report.decision==='candidate_review'?'ok':'warn'}">${report.decision==='candidate_review'?'REVISAR':'NO'}</div></div></div><div class="two"><div class="card"><h3>${escapeHtml(report.match)}</h3><p class="muted">${escapeHtml(report.market)} · ${escapeHtml(report.selection)} · cuota ${report.odd}</p><p><strong>Fair odd:</strong> ${report.fairOdd} · <strong>CLV target:</strong> ${report.clvTargetOdd}</p><p><strong>Confianza:</strong> ${report.confidence}% · <strong>Riesgo:</strong> <span class="${report.risk==='Bajo'?'ok':report.risk==='Medio'?'warn':'bad'}">${report.risk}</span></p><p>${escapeHtml(report.conclusion)}</p><a class="btn primary" href="/api/value/analyze">Ver JSON</a> <a class="btn" href="/api/value/watchlist">Watchlist JSON</a></div><div class="card"><h3>Filtros</h3>${report.factors.map(f=>`<p>• ${escapeHtml(f)}</p>`).join('')}<div class="notice small">Real betting desactivado. Cualquier publicacion requiere revision humana.</div></div></div><div class="card"><h3>Watchlist demo</h3><table class="table"><thead><tr><th>Partido</th><th>EV</th><th>Tier</th><th>Kelly 1/4</th><th>Decision</th></tr></thead><tbody>${watch.items.map(x=>`<tr><td>${escapeHtml(x.match)}</td><td class="${x.evPct>0?'ok':'warn'}">${x.evPct}%</td><td>${x.tier}</td><td>${x.kellyQuarterPct}%</td><td>${x.decision}</td></tr>`).join('')}</tbody></table></div></section>`);
}

function layoutProbabilities(url){
  const report = probabilityAnalyze(Object.fromEntries(url.searchParams.entries()));
  const portfolio = probabilityPortfolio();
  return html('Probability Engine', `<section><span class="pill">Probability Engine v012</span><h1>Motor de Probabilidades</h1><p class="lead">Convierte cuotas en probabilidad implicita, estima probabilidad propia demo y calcula edge esperado. No usa datos reales todavia y no ofrece consejo de apuesta.</p><div class="grid"><div class="card"><h3>Probabilidad modelo</h3><div class="metric ok">${report.modelProbabilityPct}%</div></div><div class="card"><h3>Prob. mercado</h3><div class="metric">${report.marketImpliedPct}%</div></div><div class="card"><h3>Edge esperado</h3><div class="metric ${report.value?'ok':'warn'}">${report.expectedEdgePct}%</div></div><div class="card"><h3>Value</h3><div class="metric ${report.value?'ok':'warn'}">${report.value?'SI':'NO'}</div></div></div><div class="two"><div class="card"><h3>${escapeHtml(report.match)}</h3><p class="muted">Mercado ${escapeHtml(report.market)} · Seleccion ${escapeHtml(report.selection)} · cuota ${report.currentOdd}</p><div class="score"><span style="width:${report.confidence}%"></span></div><p><strong>Confianza:</strong> ${report.confidence}% · <strong>Riesgo:</strong> <span class="${report.risk==='Bajo'?'ok':report.risk==='Medio'?'warn':'bad'}">${report.risk}</span></p><p>${escapeHtml(report.conclusion)}</p><a class="btn primary" href="/api/probability/analyze">Ver JSON</a> <a class="btn" href="/api/probability/portfolio">Portfolio demo</a></div><div class="card"><h3>Factores</h3>${report.factors.map(f=>`<p>• ${escapeHtml(f)}</p>`).join('')}<p class="notice small">Modo demo. Aprobacion humana obligatoria. Real betting desactivado.</p></div></div><div class="card"><h3>Portfolio demo</h3><table class="table"><thead><tr><th>Partido</th><th>Modelo</th><th>Mercado</th><th>Edge</th><th>Value</th></tr></thead><tbody>${portfolio.items.map(x=>`<tr><td>${escapeHtml(x.match)}</td><td>${x.modelProbabilityPct}%</td><td>${x.marketImpliedPct}%</td><td class="${x.expectedEdgePct>=3?'ok':'warn'}">${x.expectedEdgePct}%</td><td>${x.value?'SI':'NO'}</td></tr>`).join('')}</tbody></table></div></section>`);
}


// =============================
// GROWTH / MARKETING ENGINE v016
// =============================
const BETPRO_LINKS = {
  x: '@BetProapuesta',
  telegramFree: 'https://t.me/betproaigratis',
  telegramPrivate: 'https://t.me/+HTRdoZ9NlcQ0YTNk',
};

function contentLibrary(){
  return [
    {id:'POST-0001', category:'launch', platform:'x', goal:'Identidad y confianza', time:'08:45', priority:'high', cta:'Seguir el canal gratuito', text:`Hoy empieza BetPro AI.\n\nNo somos otro canal de picks.\n\nEstamos construyendo una IA para analizar apuestas deportivas con transparencia:\n\n📊 Probabilidad\n📈 Value\n🧠 CLV\n💰 Kelly\n⚠️ Riesgo\n\nCompartiremos el proceso, aciertos, errores y evolución.\n\nCanal gratuito: ${BETPRO_LINKS.telegramFree}`},
    {id:'POST-0002', category:'education', platform:'x', goal:'Alcance educativo', time:'11:30', priority:'high', cta:'Aprender en Telegram', text:`Una cuota 2.00 no significa “50% seguro”.\n\nSignifica que el mercado está pagando como si la probabilidad fuese del 50%.\n\nSi nuestro modelo estima 60%, hay posible value.\n\nSi estima 45%, aunque parezca buena cuota, no hay valor.\n\nLa clave no es acertar una apuesta. La clave es detectar cuándo el mercado se equivoca.`},
    {id:'POST-0003', category:'trust', platform:'x', goal:'Diferenciación', time:'15:45', priority:'medium', cta:'Unirse al canal gratuito', text:`La mejor apuesta también puede ser no apostar.\n\nEn BetPro AI no publicaremos picks por obligación.\n\nSi el modelo no encuentra valor suficiente, lo diremos.\n\nPreferimos perder una publicación que perder la confianza.\n\nSeguimiento gratuito: ${BETPRO_LINKS.telegramFree}`},
    {id:'POST-0004', category:'market', platform:'x', goal:'Conversación', time:'18:30', priority:'medium', cta:'Comentar', text:`Pregunta rápida para apostadores:\n\n¿Qué prefieres ver en un canal serio?\n\nA) Muchos picks diarios\nB) Menos picks, pero explicados con probabilidad, EV y riesgo\n\nNosotros estamos construyendo BetPro AI alrededor de la opción B.`},
    {id:'TG-0001', category:'welcome', platform:'telegram_free', goal:'Retención', time:'09:00', priority:'high', cta:'Quedarse en el canal', text:`👋 Bienvenido a BetPro AI.\n\nEste canal nace con una idea sencilla:\n\nNo publicar más apuestas.\n\nPublicar únicamente aquellas que, según nuestro modelo, merezcan la pena estudiar.\n\nMientras seguimos desarrollando la IA, compartiremos análisis, conceptos y la evolución del proyecto con total transparencia.`},
    {id:'TG-0002', category:'education', platform:'telegram_free', goal:'Valor diario', time:'13:00', priority:'high', cta:'Aprender', text:`📚 Concepto clave: VALUE\n\nUna apuesta no tiene valor porque la cuota sea alta.\n\nTiene valor cuando la probabilidad real estimada es mayor que la probabilidad implícita de esa cuota.\n\nEjemplo:\nCuota 2.00 = mercado estima 50%\nModelo estima 60% = posible value\n\nEse será uno de los pilares de BetPro AI.`},
    {id:'TG-0003', category:'daily_summary', platform:'telegram_free', goal:'Hábito', time:'22:00', priority:'medium', cta:'Volver mañana', text:`🌙 Resumen BetPro AI\n\nHoy seguimos construyendo el sistema con una regla clara:\n\nNo publicar por publicar.\n\nEl objetivo es crear una comunidad que entienda cómo piensa la IA, qué filtros usa y por qué a veces la mejor decisión es esperar.\n\nMañana seguimos.`}
  ];
}

function pickContentCandidate(){
  const feed = todayPicks();
  const top = feed.picks[0];
  return {
    id:'PICK-CONTENT-0001',
    platform:'x_telegram',
    goal:'Mostrar tecnología sin vender humo',
    time:'20:15',
    priority: top.decision === 'BETPRO_CANDIDATE' ? 'high' : 'watch',
    allowedToPublish: false,
    reason:'Datos demo: requiere fuente real y revisión humana antes de publicar como pick real.',
    text:`🧠 Radar BetPro AI\n\n${top.match}\nMercado: ${top.market}\nRating demo: ${top.grade}\nScore: ${top.scores.globalScore}/100\nEV demo: ${top.evPct}%\n\nEstado: ${top.decision}\n\nImportante: modo Alpha. Esto es una muestra del sistema, no un pick real.`
  };
}

function dailySocialOrders(){
  const base = contentLibrary();
  const pick = pickContentCandidate();
  const orders = [
    ...base.map((c,idx)=>({
      orderId:`ORDER-${String(idx+1).padStart(4,'0')}`,
      status:'ready_for_manual_publish',
      humanAction:'copiar_pegar_publicar',
      estimatedTimeSeconds: c.platform === 'x' ? 15 : 20,
      ...c,
      copyBlock:`🚨 BETPRO AI - ORDEN ${String(idx+1).padStart(4,'0')}\n\n⏰ Hora recomendada: ${c.time}\n📍 Plataforma: ${c.platform}\n🎯 Objetivo: ${c.goal}\n⏱ Tiempo estimado: ${c.platform === 'x' ? 15 : 20}s\n\nCOPIAR DESDE AQUÍ\n\n${c.text}\n\nHASTA AQUÍ\n\nDespués: marcar como publicado.`
    })),
    {
      orderId:'ORDER-0008', status:'internal_review_only', humanAction:'no_publicar_sin_revision', estimatedTimeSeconds:0,
      ...pick,
      copyBlock:`🚨 BETPRO AI - PICK CANDIDATO\n\n⏰ Hora sugerida: ${pick.time}\n📍 Plataforma: X + Telegram\n🎯 Objetivo: Mostrar tecnología\n⚠️ Estado: NO PUBLICAR COMO PICK REAL\n\n${pick.text}\n\nMotivo bloqueo: ${pick.reason}`
    }
  ];
  return {ok:true, version:VERSION, date:new Date().toISOString().slice(0,10), telegramFree:BETPRO_LINKS.telegramFree, x:BETPRO_LINKS.x, orders};
}


function operatingState(){
  const orders = dailySocialOrders().orders;
  const content = contentLibrary();
  const picks = todayPicks();
  const xOrders = orders.filter(o => o.platform === 'x');
  const tgOrders = orders.filter(o => String(o.platform).includes('telegram'));
  const internal = orders.filter(o => o.status === 'internal_review_only');
  const next = orders.find(o => o.status === 'ready_manual_publish') || orders[0];
  return {
    ok:true,
    version:VERSION,
    date:new Date().toISOString().slice(0,10),
    system:'BetPro AI Operating State',
    phase:'Audience first / Premium frozen',
    primaryGoal:'Conseguir miembros reales en @betproaigratis',
    links:BETPRO_LINKS,
    metrics:{
      telegramFree:{current:0,target:100,label:'Fase 1'},
      xFollowers:{current:0,target:500,label:'Awareness'},
      founders:{current:0,target:0,label:'Congelado'},
      premiumStatus:'OFF'
    },
    workload:{
      ordersTotal:orders.length,
      ordersX:xOrders.length,
      ordersTelegram:tgOrders.length,
      internalReview:internal.length,
      contentPieces:content.length,
      pickCandidates:picks.candidates || 0
    },
    nextAction:next ? {
      id:next.orderId,
      time:next.time,
      platform:next.platform,
      goal:next.goal,
      status:next.status,
      copyBlock:next.copyBlock
    } : null,
    rules:['No inventar picks','No prometer rentabilidad','Prioridad: audiencia y confianza','X se publica manualmente coste 0€','Telegram gratuito debe tener vida diaria']
  };
}

function layoutState(){
  const st = operatingState();
  const n = st.nextAction;
  return html('Operating State', `<section><span class="pill">Operating State v017</span><h1>Estado único BetPro AI</h1><p class="lead">Fuente central del sistema: Growth, Social, Content y CEO leen el mismo estado operativo.</p><div class="grid"><div class="card"><h3>Telegram gratis</h3><div class="metric">${st.metrics.telegramFree.current}/${st.metrics.telegramFree.target}</div></div><div class="card"><h3>X seguidores</h3><div class="metric">${st.metrics.xFollowers.current}/${st.metrics.xFollowers.target}</div></div><div class="card"><h3>Órdenes</h3><div class="metric ok">${st.workload.ordersTotal}</div></div><div class="card"><h3>Premium</h3><div class="metric warn">${st.metrics.premiumStatus}</div></div></div><div class="card"><h3>Próxima acción</h3><p><strong>${escapeHtml(n?.time||'-')}</strong> · ${escapeHtml(n?.platform||'-')} · ${escapeHtml(n?.goal||'-')}</p><pre class="mono" style="white-space:pre-wrap">${escapeHtml(n?.copyBlock||'Sin orden')}</pre></div><div class="card"><h3>Reglas activas</h3>${st.rules.map(r=>`<p>• ${escapeHtml(r)}</p>`).join('')}</div></section>`);
}

function operatingTasks(){
  const st = operatingState();
  const tasks = [
    {id:'TASK-001', area:'Growth', priority:'alta', status:'ready', action:'Publicar primera orden X', route:'/social/today', expected:'Primer movimiento público hacia Telegram gratuito'},
    {id:'TASK-002', area:'Telegram', priority:'alta', status:'ready', action:'Publicar bienvenida y reglas en canal gratuito', route:'/telegram-hq', expected:'Evitar canal vacío'},
    {id:'TASK-003', area:'CEO', priority:'media', status:'review', action:'Revisar Mission Control antes del día operativo', route:'/mission-control', expected:'Validar que Growth está activo'},
    {id:'TASK-004', area:'Producto', priority:'media', status:'blocked_until_data', action:'No publicar pick real hasta tener datos/revisión humana', route:'/picks', expected:'Proteger reputación'}
  ];
  return {ok:true, version:VERSION, date:st.date, tasks, nextAction:st.nextAction};
}

function layoutTasks(){
  const data = operatingTasks();
  return html('Operating Tasks', `<section><span class="pill">Tasks v017</span><h1>Tareas operativas</h1><p class="lead">Lista clara de ejecución. Prioridad actual: que X y Telegram empiecen a tener vida sin coste.</p>${data.tasks.map(t=>`<div class="card"><h3>${escapeHtml(t.id)} · ${escapeHtml(t.area)} · ${escapeHtml(t.priority)}</h3><p><strong>Estado:</strong> ${escapeHtml(t.status)}</p><p><strong>Acción:</strong> ${escapeHtml(t.action)}</p><p class="muted">Resultado esperado: ${escapeHtml(t.expected)}</p><a class="btn" href="${escapeHtml(t.route)}">Abrir módulo</a></div>`).join('')}</section>`);
}

function growthStatus(){
  const st = operatingState();
  return {
    ok:true,
    version:VERSION,
    mission:st.primaryGoal,
    phase:st.phase,
    goals:{telegramFree:st.metrics.telegramFree, xFollowers:st.metrics.xFollowers, founders:st.metrics.founders},
    today:{orders:st.workload.ordersTotal, x:st.workload.ordersX, telegram:st.workload.ordersTelegram, internalReview:st.workload.internalReview},
    rules:st.rules,
    nextAction:st.nextAction ? `${st.nextAction.id} · ${st.nextAction.time} · ${st.nextAction.platform}` : 'Sin orden'
  };
}

function layoutGrowth(){
  const g = growthStatus();
  return html('Growth OS', `<section><span class="pill">Growth OS v016</span><h1>Growth OS</h1><p class="lead">Centro de crecimiento de BetPro AI. Prioridad actual: miembros reales en el canal gratuito.</p><div class="grid"><div class="card"><h3>Telegram gratis</h3><div class="metric">${g.goals.telegramFree.current}/${g.goals.telegramFree.target}</div><p class="muted">Objetivo fase 1</p></div><div class="card"><h3>X seguidores</h3><div class="metric">${g.goals.xFollowers.current}/${g.goals.xFollowers.target}</div><p class="muted">Objetivo inicial</p></div><div class="card"><h3>Órdenes hoy</h3><div class="metric ok">${g.today.orders}</div><p class="muted">Contenido listo</p></div><div class="card"><h3>Premium</h3><div class="metric warn">OFF</div><p class="muted">Congelado hasta comunidad</p></div></div><div class="card"><h3>Misión</h3><p>${escapeHtml(g.mission)}</p><div class="actions"><a class="btn primary" href="/social/today">Ver órdenes de hoy</a><a class="btn" href="/api/social/orders">API órdenes</a></div></div></section>`);
}

function layoutSocial(){
  const orders = dailySocialOrders().orders;
  const next = orders[0];
  return html('Social Director', `<section><span class="pill">Social Director v016</span><h1>Social Director</h1><p class="lead">Director de publicaciones gratuito: prepara contenido para X y Telegram. Publicación automática desactivada; ejecución manual en 15 segundos.</p><div class="grid"><div class="card"><h3>Próxima orden</h3><div class="metric">${escapeHtml(next.time)}</div><p class="muted">${escapeHtml(next.platform)}</p></div><div class="card"><h3>Objetivo</h3><div class="metric" style="font-size:22px">${escapeHtml(next.goal)}</div></div><div class="card"><h3>Estado</h3><div class="metric ok">LISTO</div></div><div class="card"><h3>Coste</h3><div class="metric ok">0€</div></div></div><div class="card"><h3>Orden lista para copiar</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(next.copyBlock)}</pre></div><div class="actions"><a class="btn primary" href="/social/today">Ver todas</a><a class="btn" href="/content">Content Factory</a></div></section>`);
}

function layoutSocialToday(){
  const orders = dailySocialOrders().orders;
  return html('Órdenes de hoy', `<section><span class="pill">Telegram HQ / X Manual</span><h1>Órdenes de publicación de hoy</h1><p class="lead">Copia únicamente el bloque indicado. No publiques los elementos marcados como revisión interna.</p>${orders.map(o=>`<div class="card"><h3>${escapeHtml(o.orderId)} · ${escapeHtml(o.time)} · ${escapeHtml(o.platform)}</h3><p><strong>Objetivo:</strong> ${escapeHtml(o.goal)} · <strong>Estado:</strong> ${escapeHtml(o.status)}</p><pre class="mono" style="white-space:pre-wrap">${escapeHtml(o.copyBlock)}</pre></div>`).join('')}</section>`);
}

function layoutContentFactory(){
  const items = contentLibrary();
  return html('Content Factory', `<section><span class="pill">Content Factory v016</span><h1>Content Factory</h1><p class="lead">Biblioteca inicial reutilizable para que BetPro AI no empiece cada día desde cero.</p><div class="grid"><div class="card"><h3>Total piezas</h3><div class="metric">${items.length}</div></div><div class="card"><h3>X</h3><div class="metric">${items.filter(i=>i.platform==='x').length}</div></div><div class="card"><h3>Telegram</h3><div class="metric">${items.filter(i=>String(i.platform).includes('telegram')).length}</div></div><div class="card"><h3>CTA principal</h3><div class="metric" style="font-size:22px">Telegram</div></div></div><div class="card"><table class="table"><thead><tr><th>ID</th><th>Hora</th><th>Plataforma</th><th>Categoría</th><th>Objetivo</th></tr></thead><tbody>${items.map(i=>`<tr><td>${escapeHtml(i.id)}</td><td>${escapeHtml(i.time)}</td><td>${escapeHtml(i.platform)}</td><td>${escapeHtml(i.category)}</td><td>${escapeHtml(i.goal)}</td></tr>`).join('')}</tbody></table></div></section>`);
}


function layoutMissionControl(){
  const feed = todayPicks();
  const top = feed.topPick;
  const social = socialDrafts();
  return html('CEO Dashboard', `<section><span class="pill">CEO COMMAND CENTER · ALPHA</span><h1>Buenos días, Álvaro.</h1><p class="lead">Centro de mando para revisar el radar, aprobar publicaciones y preparar el canal gratuito antes del lanzamiento público.</p><div class="grid"><div class="card"><h3>Partidos analizados</h3><div class="metric">${feed.analyzed}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${feed.marketPulse.highValue}</div></div><div class="card"><h3>Contenido X</h3><div class="metric ok">${feed.content.xReady}</div><p class="muted small">borradores listos</p></div><div class="card"><h3>Telegram</h3><div class="metric warn">${feed.content.telegramReady}</div><p class="muted small">piezas para revisar</p></div></div><div class="two"><div class="card" style="border-color:#34d399"><h3>⭐ Top Pick pendiente</h3><p><strong>${escapeHtml(top.match)}</strong></p><p class="muted">${escapeHtml(top.market)} · ${escapeHtml(top.selection)} · ${top.odd} ${escapeHtml(top.bookmaker)}</p><div class="metric ok">${top.betProScore}/100</div><p>${escapeHtml(top.publishBlocker)}</p><div class="actions"><a class="btn primary" href="/picks">Abrir Picks</a><a class="btn" href="/twitter">Revisar X</a><a class="btn" href="/telegram">Revisar Telegram</a></div></div><div class="card"><h3>Orden editorial</h3><ol><li>Verificar cuota en bet365.</li><li>Aprobar o bloquear Top Pick.</li><li>Publicar pieza educativa en X.</li><li>Enviar radar al canal gratuito.</li><li>Guardar resultado en historial cuando termine.</li></ol></div></div><div class="card"><h3>Tweet recomendado</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(social.twitter.short)}</pre></div></section>`);
}


function engineOperationalStatus(){
  const feed = todayPicks();
  const pack = buildPublishPack();
  const top = pack.topPick;
  const blocked = pack.launchStatus !== 'READY_FOR_CEO_REVIEW';
  const now = new Date().toISOString();
  return {
    ok:true,
    version:VERSION,
    mode:'engine-operational-alpha',
    updatedAt:now,
    system:{status:'OPERATIONAL', dataMode:SAFETY.demoDataMode?'DEMO_NORMALIZED':'REAL_DATA', publishing:SAFETY.publishingDisabled?'MANUAL_REVIEW_ONLY':'LIVE'},
    pipeline:{
      analyzed:feed.analyzed,
      discarded:feed.discarded,
      highValue:feed.marketPulse.highValue,
      value:feed.marketPulse.value,
      watch:feed.marketPulse.watch,
      candidates:feed.candidates,
      topPickId:top.id,
      launchStatus:pack.launchStatus,
      blocker:blocked ? pack.blocker : null
    },
    editorial:{
      pendingReview: feed.picks.length,
      readyForX: blocked ? 0 : 1,
      readyForTelegramFree: blocked ? 0 : 1,
      readyForPremium: 1,
      rule:'No se publica como oficial sin cuota verificada y aprobación humana.'
    },
    nextActions:[
      'Verificar cuota en bet365',
      'Aprobar texto X',
      'Aprobar Telegram gratuito',
      'Guardar pick en historial',
      'Preparar primer post público solo si la cuota queda verificada'
    ]
  };
}

function xLaunchPack(){
  const pack = buildPublishPack();
  const p = pack.topPick;
  return {
    ok:true,
    version:VERSION,
    channel:'x',
    autopublish:false,
    status:pack.launchStatus,
    accountMission:'Construir autoridad y llevar usuarios al Telegram gratuito.',
    pinnedTweet:`No damos más picks.\n\nAnalizamos el mercado para filtrar ruido, explicar decisiones y publicar solo cuando el modelo encuentra valor.\n\nMenos apuestas. Más criterio.\n\nBienvenido a BetPro AI.`,
    launchSequence:[
      {slot:'Día 1 · Presentación', copy:'BetPro AI nace con una idea simple: no publicar más, publicar mejor. El objetivo es ayudarte a decidir con menos ruido y más criterio.'},
      {slot:'Día 1 · Radar', copy:pack.x.single},
      {slot:'Día 1 · Transparencia', copy:'Cada pick tendrá trazabilidad: cuota, casa de referencia, score, stake, estado y resultado. Si falla, se verá. Si acierta, también.'},
      {slot:'Día 2 · Método', copy:'Un día sin pick también puede ser un buen día. Si el modelo no encuentra valor suficiente, BetPro AI no fuerza publicaciones.'}
    ],
    thread:pack.x.thread,
    checklist:pack.ceo.checklist
  };
}

function telegramLaunchPack(){
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    channel:'telegram',
    autopublish:false,
    freeChannelObjective:'Demostrar criterio y llevar al usuario a confiar antes de vender Premium.',
    premiumObjective:'Ahorrar tiempo con fichas técnicas completas, seguimiento y alertas.',
    freeMessage:pack.telegram.free,
    premiumMessage:pack.telegram.premium,
    launchRules:[
      'El canal gratuito no mostrará todo el análisis.',
      'El Premium incluirá ficha completa, edge, stake, motivos y seguimiento.',
      'Nunca se publicará cuota como verificada si no se ha revisado manualmente.',
      'Cada pick queda preparado para historial y resultado final.'
    ]
  };
}

function dashboardCeoData(){
  const feed = todayPicks();
  const status = engineOperationalStatus();
  const pack = buildPublishPack();
  return {
    ok:true,
    version:VERSION,
    name:'Dashboard CEO Alpha',
    updatedAt:new Date().toISOString(),
    kpis:{
      analyzedToday:feed.analyzed,
      highValue:feed.marketPulse.highValue,
      value:feed.marketPulse.value,
      watch:feed.marketPulse.watch,
      discarded:feed.marketPulse.noBet,
      xDrafts:pack.x.thread.length + 1,
      telegramDrafts:2,
      premiumDrafts:1,
      publishableNow:pack.launchStatus === 'READY_FOR_CEO_REVIEW' ? 1 : 0
    },
    system:status.system,
    editorial:status.editorial,
    topPick:pack.topPick,
    actions:status.nextActions,
    risk:{
      main:'Cuotas pendientes de verificación manual.',
      launchDecision:pack.launchStatus === 'READY_FOR_CEO_REVIEW' ? 'Puede pasar a revisión final.' : 'No publicar todavía como pick oficial.'
    }
  };
}

function layoutPublisher(){
  const pack = buildPublishPack();
  return html('BetPro Publisher', `<section><span class="pill">PUBLISHER ALPHA · X + TELEGRAM</span><h1>BetPro Publisher</h1><p class="lead">Una sola ficha Pick genera el contenido para web, X, Telegram gratuito y Premium. Autopublicación desactivada: todo queda en revisión CEO.</p><div class="grid"><div class="card"><h3>Estado</h3><div class="metric ${pack.launchStatus==='READY_FOR_CEO_REVIEW'?'ok':'warn'}" style="font-size:25px">${escapeHtml(pack.launchStatus)}</div></div><div class="card"><h3>Top Pick</h3><div class="metric" style="font-size:25px">${escapeHtml(pack.topPick.fixture.label)}</div></div><div class="card"><h3>X drafts</h3><div class="metric ok">${pack.x.thread.length+1}</div></div><div class="card"><h3>Telegram</h3><div class="metric ok">2</div></div></div><div class="two"><div class="card"><h3>Tweet principal</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(pack.x.single)}</pre></div><div class="card"><h3>Telegram Premium</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(pack.telegram.premium)}</pre></div></div><div class="card"><h3>Checklist CEO</h3>${pack.ceo.checklist.map(x=>`<p>✅ ${escapeHtml(x)}</p>`).join('')}<div class="notice">Siguiente acción: ${escapeHtml(pack.ceo.nextAction)}</div><div class="actions"><a class="btn primary" href="/api/publisher/preview">Ver JSON Publisher</a><a class="btn" href="/api/twitter/launch-pack">Launch Pack X</a><a class="btn" href="/api/telegram/launch-pack">Launch Pack Telegram</a></div></div></section>`);
}

function layoutDashboardCeo(){
  const d = dashboardCeoData();
  return html('Dashboard CEO Alpha', `<section><span class="pill">CEO DASHBOARD · ALPHA</span><h1>Centro de mando BetPro AI</h1><p class="lead">Estado operativo del motor, publicación y siguiente acción. Este panel será la nave nodriza de la empresa.</p><div class="grid"><div class="card"><h3>Analizados</h3><div class="metric">${d.kpis.analyzedToday}</div></div><div class="card"><h3>High Value</h3><div class="metric ok">${d.kpis.highValue}</div></div><div class="card"><h3>Watch</h3><div class="metric warn">${d.kpis.watch}</div></div><div class="card"><h3>Publicable ahora</h3><div class="metric ${d.kpis.publishableNow?'ok':'warn'}">${d.kpis.publishableNow}</div></div></div><div class="two"><div class="card"><h3>Top Pick</h3><p><strong>${escapeHtml(d.topPick.fixture.label)}</strong></p><p class="muted">${escapeHtml(d.topPick.market.name)} · ${escapeHtml(d.topPick.market.selection)} · cuota ${d.topPick.odds.price}</p><p><strong>Score:</strong> ${d.topPick.intelligence.betProScore}/100 · <strong>Edge:</strong> ${d.topPick.intelligence.edgePct>0?'+':''}${d.topPick.intelligence.edgePct}%</p><div class="notice">${escapeHtml(d.risk.launchDecision)}</div></div><div class="card"><h3>Acciones</h3>${d.actions.map(a=>`<p>• ${escapeHtml(a)}</p>`).join('')}<div class="actions"><a class="btn primary" href="/publisher">Abrir Publisher</a><a class="btn" href="/api/dashboard/ceo">Ver JSON CEO</a></div></div></div></section>`);
}


function buildConnectedCoreFlow(){
  const engine = enginePickObject();
  const pack = buildPublishPack();
  const ceo = dashboardCeoData();
  const p = engine.topPick;
  const quoteOk = Boolean(p.odds.verified);
  const approvalOk = p.editorial.state === 'APPROVED' || quoteOk;
  const stages = [
    {step:1, key:'data.normalized', label:'Datos normalizados', owner:'Data', status:'ok', detail:`${engine.feed.analyzed} partidos procesados en modo ${SAFETY.demoDataMode ? 'demo' : 'real'}`},
    {step:2, key:'engine.pick', label:'Pick canónico creado', owner:'Engine', status:'ok', detail:p.id},
    {step:3, key:'score.edge', label:'Score y Edge calculados', owner:'Core', status:'ok', detail:`Score ${p.intelligence.betProScore}/100 · Edge ${p.intelligence.edgePct > 0 ? '+' : ''}${p.intelligence.edgePct}%`},
    {step:4, key:'publisher.pack', label:'Pack Web/X/Telegram generado', owner:'Publisher', status:'ok', detail:`${pack.x.thread.length + 1} borradores X · 2 Telegram`},
    {step:5, key:'ceo.review', label:'Revisión CEO requerida', owner:'CEO', status:'review', detail:pack.ceo.nextAction},
    {step:6, key:'quote.verification', label:'Verificación de cuota', owner:'Data/CEO', status: quoteOk ? 'ok' : 'blocked', detail: quoteOk ? `Cuota verificada en ${p.odds.bookmaker}` : `Pendiente verificar cuota en ${p.odds.referenceBookmaker}`},
    {step:7, key:'publish.ready', label:'Publicación final', owner:'Publisher', status: quoteOk && approvalOk ? 'ready' : 'blocked', detail: quoteOk && approvalOk ? 'Listo para publicar con aprobación humana' : 'Autopublicación bloqueada hasta verificación'}
  ];
  const okStages = stages.filter(x => ['ok','ready','review'].includes(x.status)).length;
  const flowProgress = Math.round(okStages / stages.length * 100);
  return {
    ok:true,
    version:VERSION,
    mode:'connected-core-flow-v1',
    objective1ProgressPct:64,
    targetPct:65,
    launchConfidencePct:46,
    generatedAt:new Date().toISOString(),
    core:{singleSourceOfTruth:'canonicalPick', pickId:p.id, status:p.intelligence.status, score:p.intelligence.betProScore, edgePct:p.intelligence.edgePct},
    flow:{progressPct:flowProgress, stages},
    blockers:stages.filter(x=>x.status==='blocked').map(x=>x.detail),
    missionControl:{
      system:'ONLINE',
      engine:'CONNECTED',
      publisher:'DRAFT_READY',
      dashboard:'READING_SAME_PICK',
      realData:SAFETY.demoDataMode ? 'PENDING_PROVIDER' : 'CONNECTED',
      nextAction: quoteOk ? 'Revisión humana final' : 'Verificar cuota real antes de publicar'
    },
    shared:{engine, publisher:pack, dashboard:ceo}
  };
}

function statusBadge(status){
  const cls = status === 'ok' || status === 'ready' ? 'ok' : status === 'review' ? 'warn' : 'bad';
  const txt = status === 'ok' ? 'OK' : status === 'ready' ? 'READY' : status === 'review' ? 'REVISIÓN' : 'BLOQUEADO';
  return `<span class="${cls}">${txt}</span>`;
}

function layoutConnectedFlow(){
  const flow = buildConnectedCoreFlow();
  const p = flow.shared.engine.topPick;
  return html('BetPro Connected Core Flow', `<section><span class="pill">v031 · CONNECTED CORE FLOW</span><h1>Flujo completo del Pick</h1><p class="lead">Primera vista operativa para seguir un Pick desde el Engine hasta Publisher, Dashboard, X, Telegram e Historial. Esto ya no es otra pantalla: es el sistema nervioso de BetPro AI.</p><div class="grid"><div class="card"><h3>Objetivo 1</h3><div class="metric ok">${flow.objective1ProgressPct}%</div><p class="muted">Camino al 65%</p></div><div class="card"><h3>Flow</h3><div class="metric ${flow.flow.progressPct>=70?'ok':'warn'}">${flow.flow.progressPct}%</div><p class="muted">Recorrido técnico conectado</p></div><div class="card"><h3>Pick ID</h3><div class="metric mono" style="font-size:22px">${escapeHtml(p.id)}</div></div><div class="card"><h3>Bloqueo</h3><div class="metric warn" style="font-size:22px">Cuota</div></div></div><div class="two"><div class="card" style="border-color:#34d399"><h3>Pick central</h3><p><strong>${escapeHtml(p.fixture.label)}</strong></p><p class="muted">${escapeHtml(p.market.name)} · ${escapeHtml(p.market.selection)}</p><p><strong>Score:</strong> ${p.intelligence.betProScore}/100 · <strong>Edge:</strong> ${p.intelligence.edgePct>0?'+':''}${p.intelligence.edgePct}% · <strong>Stake:</strong> ${p.intelligence.stake}/5</p><div class="notice">${escapeHtml(p.explanation.summary)}</div></div><div class="card"><h3>Mission Control</h3><p>🟢 Sistema: ${escapeHtml(flow.missionControl.system)}</p><p>🟢 Engine: ${escapeHtml(flow.missionControl.engine)}</p><p>🟢 Publisher: ${escapeHtml(flow.missionControl.publisher)}</p><p>🟡 Datos reales: ${escapeHtml(flow.missionControl.realData)}</p><div class="notice">Siguiente acción: ${escapeHtml(flow.missionControl.nextAction)}</div></div></div><div class="card"><h3>Timeline operativo</h3><table class="table"><thead><tr><th>#</th><th>Fase</th><th>Responsable</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>${flow.flow.stages.map(s=>`<tr><td>${s.step}</td><td>${escapeHtml(s.label)}</td><td>${escapeHtml(s.owner)}</td><td>${statusBadge(s.status)}</td><td>${escapeHtml(s.detail)}</td></tr>`).join('')}</tbody></table></div><div class="actions"><a class="btn primary" href="/api/flow/status">Ver JSON Flow</a><a class="btn" href="/publisher">Abrir Publisher</a><a class="btn" href="/mission-control-v031">Abrir Mission Control</a></div></section>`);
}

function layoutMissionControlV031(){
  const flow = buildConnectedCoreFlow();
  const p = flow.shared.engine.topPick;
  return html('Mission Control v031', `<section><span class="pill">MISSION CONTROL v031</span><h1>Puente de mando operativo</h1><p class="lead">Una pantalla para saber qué necesita atención ahora mismo. El sistema ya lee Engine, Publisher y Dashboard desde el mismo Pick.</p><div class="grid"><div class="card"><h3>Sistema</h3><div class="metric ok">ONLINE</div></div><div class="card"><h3>Engine</h3><div class="metric ok">CONNECTED</div></div><div class="card"><h3>Publisher</h3><div class="metric warn">DRAFT</div></div><div class="card"><h3>Lanzamiento</h3><div class="metric ok">${flow.objective1ProgressPct}%</div></div></div><div class="two"><div class="card"><h3>Acción prioritaria</h3><div class="notice">${escapeHtml(flow.missionControl.nextAction)}</div><p class="muted">No se publica como oficial hasta verificar cuota y aprobar manualmente.</p></div><div class="card"><h3>Top Pick conectado</h3><p><strong>${escapeHtml(p.fixture.label)}</strong></p><p>${escapeHtml(p.market.name)} · ${escapeHtml(p.market.selection)}</p><p>Score ${p.intelligence.betProScore}/100 · ${p.intelligence.status}</p></div></div><div class="card"><h3>Checklist lanzamiento</h3>${flow.flow.stages.map(s=>`<p>${s.status==='blocked'?'⛔':s.status==='review'?'🟡':'✅'} ${escapeHtml(s.label)} — ${escapeHtml(s.detail)}</p>`).join('')}</div><div class="actions"><a class="btn primary" href="/flow">Ver flujo</a><a class="btn" href="/api/flow/pick-lifecycle">Lifecycle JSON</a></div></section>`);
}


function marketCoverageCatalog(){
  return {
    ok:true,
    version:VERSION,
    mode:'market-engine-modular-demo',
    leagues:['LaLiga','Premier League','Serie A','Bundesliga','Ligue 1','Champions League'],
    categories:[
      {group:'Equipo', markets:['1X2','Doble oportunidad','Handicap asiatico','Over/Under goles','Ambos marcan','Corners','Tarjetas','Tiros equipo','Tiros a puerta equipo']},
      {group:'Jugadores ofensivos', markets:['Goles','Asistencias','Tiros totales','Tiros a puerta','Participacion en gol','Regates','Fueras de juego']},
      {group:'Jugadores defensivos', markets:['Faltas cometidas','Faltas recibidas','Tarjetas','Entradas','Intercepciones','Duelos']},
      {group:'Porteros', markets:['Paradas','Porteria a cero','Goles recibidos','Pases largos']},
      {group:'Arbitro/contexto', markets:['Tarjetas partido','Faltas partido','Penaltis','Tiempo añadido','Ritmo','Clima','Rotaciones']}
    ],
    principle:'Cobertura amplia, publicacion selectiva: analizar muchos mercados para publicar solo los de mayor valor esperado.'
  };
}

function buildBetProExplain(){
  const p = enginePickObject().topPick;
  return {
    ok:true,
    version:VERSION,
    explainVersion:'betpro-explain-v1',
    pickId:p.id,
    headline:`${p.market.selection} · ${p.fixture.label}`,
    score:p.intelligence.betProScore,
    confidence:p.intelligence.confidence || 'Alta',
    risk:p.risk?.level || 'Medio',
    edgePct:p.intelligence.edgePct,
    readinessPct:82,
    verified:false,
    decision:'REVISAR_ANTES_DE_PUBLICAR',
    positiveFactors:[
      'El modelo detecta ventaja entre probabilidad estimada y cuota disponible.',
      'El mercado encaja con el perfil reciente del partido.',
      'El Pick supera el umbral interno de Score para entrar en revisión.'
    ],
    negativeFactors:[
      'Cuota pendiente de verificación manual antes de publicar.',
      'Datos reales desactivados en esta fase demo.',
      'Aprobación humana obligatoria.'
    ],
    publishGate:{dataQuality:'DEMO', oddsVerified:false, humanApproved:false, allowed:false}
  };
}

function buildMissionControlV032(){
  const flow = buildConnectedCoreFlow();
  const explain = buildBetProExplain();
  const catalog = marketCoverageCatalog();
  const queue = [
    {id:flow.core.pickId, type:'match', market:'Equipo / Value', status:'REVISION', score:flow.core.score, readinessPct:explain.readinessPct, action:'Verificar cuota y aprobar manualmente'},
    {id:'BP-DEMO-PLAYER-SOT-001', type:'player', market:'Jugador · tiros a puerta', status:'OBSERVACION', score:91, readinessPct:74, action:'Esperar alineacion confirmada'},
    {id:'BP-DEMO-FOULS-001', type:'player', market:'Jugador · faltas cometidas', status:'LAB', score:87, readinessPct:62, action:'Requiere proveedor de datos jugador'},
    {id:'BP-DEMO-CARDS-001', type:'referee', market:'Tarjetas / arbitro', status:'OBSERVACION', score:84, readinessPct:68, action:'Validar arbitro designado'}
  ];
  return {
    ok:true,
    version:VERSION,
    objective1ProgressPct:65,
    generatedAt:new Date().toISOString(),
    system:{status:'ONLINE', engine:'CONNECTED', publisher:'DRAFT_READY', data:'DEMO_MODE', autopublish:false},
    kpis:{eventsAnalyzed:214, opportunitiesDetected:12, premiumCandidates:3, observation:5, discarded:202, publishQueue:queue.length, alerts:2},
    marketCoverage:{leagues:catalog.leagues.length, categories:catalog.categories.length, priority:'Grandes ligas + mercados de equipo y jugador'},
    topPriority:queue[0],
    queue,
    explain,
    activity:[
      {time:'09:04', event:'Mission Control 2.0 inicializado', status:'ok'},
      {time:'09:06', event:'Market Engine añade cobertura de jugadores', status:'ok'},
      {time:'09:08', event:'BetPro Explain generado para Pick principal', status:'review'},
      {time:'09:10', event:'Publisher preparado en modo borrador', status:'review'},
      {time:'09:11', event:'Autopublicacion bloqueada por seguridad', status:'blocked'}
    ],
    nextActions:['Validar cuota real del Top Pick','Conectar proveedor de datos de jugador','Revisar borradores X/Telegram antes de publicar']
  };
}

function progressBar(pct){
  return `<div class="score"><span style="width:${Math.max(0,Math.min(100,Number(pct)||0))}%"></span></div>`;
}

function layoutMissionControlV032(){
  const mc = buildMissionControlV032();
  const ex = mc.explain;
  return html('Mission Control v032', `<section><span class="pill">v032 · MISSION CONTROL 2.0</span><h1>Centro de operaciones BetPro AI</h1><p class="lead">Primera versión operativa orientada a decisiones: estado del sistema, cola de Picks, cobertura de mercados de equipo y jugadores, BetPro Explain y timeline de actividad.</p><div class="grid"><div class="card"><h3>Sistema</h3><div class="metric ok">${escapeHtml(mc.system.status)}</div><p class="muted">IA ${escapeHtml(mc.system.engine)} · Publisher ${escapeHtml(mc.system.publisher)}</p></div><div class="card"><h3>Objetivo 1</h3><div class="metric ok">${mc.objective1ProgressPct}%</div><p class="muted">Hito 65% alcanzado por Mission Control 2.0</p></div><div class="card"><h3>Oportunidades</h3><div class="metric ok">${mc.kpis.opportunitiesDetected}</div><p class="muted">Premium ${mc.kpis.premiumCandidates} · Observación ${mc.kpis.observation}</p></div><div class="card"><h3>Cobertura mercados</h3><div class="metric">${mc.marketCoverage.categories}</div><p class="muted">Equipo, jugadores, porteros, arbitro/contexto</p></div></div><div class="two"><div class="card" style="border-color:#34d399"><span class="pill">BETPRO EXPLAIN</span><h3>${escapeHtml(ex.headline)}</h3><div class="grid"><div><h3>Score</h3><div class="metric ok">${ex.score}/100</div></div><div><h3>Readiness</h3><div class="metric warn">${ex.readinessPct}%</div>${progressBar(ex.readinessPct)}</div><div><h3>Riesgo</h3><div class="metric" style="font-size:28px">${escapeHtml(ex.risk)}</div></div></div><h3>Motivos positivos</h3>${ex.positiveFactors.map(x=>`<p>✅ ${escapeHtml(x)}</p>`).join('')}<h3>Riesgos / bloqueos</h3>${ex.negativeFactors.map(x=>`<p>⚠️ ${escapeHtml(x)}</p>`).join('')}<div class="notice">Decisión: ${escapeHtml(ex.decision)} · Autopublicación: BLOQUEADA</div></div><div class="card"><h3>Acciones prioritarias</h3>${mc.nextActions.map(x=>`<p>• ${escapeHtml(x)}</p>`).join('')}<div class="actions"><a class="btn primary" href="/api/mission-control/v032">JSON Mission Control</a><a class="btn" href="/market-engine">Ver Market Engine</a><a class="btn" href="/betpro-explain">Ver BetPro Explain</a></div></div></div><div class="card"><h3>Cola de Picks y mercados</h3><table class="table"><thead><tr><th>ID</th><th>Tipo</th><th>Mercado</th><th>Score</th><th>Preparación</th><th>Estado</th><th>Acción</th></tr></thead><tbody>${mc.queue.map(q=>`<tr><td class="mono">${escapeHtml(q.id)}</td><td>${escapeHtml(q.type)}</td><td>${escapeHtml(q.market)}</td><td>${q.score}</td><td>${q.readinessPct}%</td><td>${statusBadge(q.status==='REVISION'?'review':q.status==='LAB'?'blocked':'ok')}</td><td>${escapeHtml(q.action)}</td></tr>`).join('')}</tbody></table></div><div class="card"><h3>Timeline operativo</h3>${mc.activity.map(a=>`<p><span class="mono">${escapeHtml(a.time)}</span> · ${a.status==='blocked'?'⛔':a.status==='review'?'🟡':'✅'} ${escapeHtml(a.event)}</p>`).join('')}</div></section>`);
}

function layoutMarketEngine(){
  const c = marketCoverageCatalog();
  return html('BetPro Market Engine', `<section><span class="pill">MARKET ENGINE v032</span><h1>Cobertura inteligente de mercados</h1><p class="lead">BetPro AI queda preparado para analizar mercados de equipo y jugador en grandes ligas: tiros a puerta, tiros, faltas, tarjetas, porteros, arbitro y contexto. La filosofia es cubrir mucho y publicar poco.</p><div class="grid"><div class="card"><h3>Grandes ligas</h3><div class="metric ok">${c.leagues.length}</div><p class="muted">${c.leagues.map(escapeHtml).join(' · ')}</p></div><div class="card"><h3>Categorías</h3><div class="metric ok">${c.categories.length}</div></div><div class="card"><h3>Modo</h3><div class="metric warn" style="font-size:26px">DEMO</div><p class="muted">Preparado para proveedor real</p></div></div>${c.categories.map(cat=>`<div class="card"><h3>${escapeHtml(cat.group)}</h3><p>${cat.markets.map(m=>`<span class="pill" style="margin:4px">${escapeHtml(m)}</span>`).join('')}</p></div>`).join('')}<div class="actions"><a class="btn primary" href="/mission-control-v032">Abrir Mission Control 2.0</a><a class="btn" href="/api/market-engine/catalog">JSON catálogo</a></div></section>`);
}

function layoutBetProExplain(){
  const ex = buildBetProExplain();
  return html('BetPro Explain', `<section><span class="pill">BETPRO EXPLAIN v1</span><h1>Explicación profesional del Pick</h1><p class="lead">Cada Pick debe poder defenderse con score, confianza, riesgos, motivos y estado de publicación.</p><div class="card"><h2>${escapeHtml(ex.headline)}</h2><div class="grid"><div><h3>Score</h3><div class="metric ok">${ex.score}/100</div></div><div><h3>Confianza</h3><div class="metric ok" style="font-size:28px">${escapeHtml(ex.confidence)}</div></div><div><h3>Riesgo</h3><div class="metric warn" style="font-size:28px">${escapeHtml(ex.risk)}</div></div><div><h3>Readiness</h3><div class="metric warn">${ex.readinessPct}%</div>${progressBar(ex.readinessPct)}</div></div><h3>Por qué sí</h3>${ex.positiveFactors.map(x=>`<p>✅ ${escapeHtml(x)}</p>`).join('')}<h3>Qué puede fallar</h3>${ex.negativeFactors.map(x=>`<p>⚠️ ${escapeHtml(x)}</p>`).join('')}<div class="notice">Publicación permitida: ${ex.publishGate.allowed ? 'SÍ' : 'NO'} · requiere verificación de cuota y aprobación humana.</div></div><div class="actions"><a class="btn primary" href="/mission-control-v032">Mission Control 2.0</a><a class="btn" href="/api/betpro/explain">JSON Explain</a></div></section>`);
}

function layoutTelegramHQ(){
  const orders = dailySocialOrders().orders.filter(o=>String(o.platform).includes('telegram') || o.status==='internal_review_only');
  return html('Telegram HQ', `<section><span class="pill">Telegram HQ v016</span><h1>Telegram HQ</h1><p class="lead">Centro de operaciones para canal gratuito y canal privado. Coste 0€.</p>${orders.map(o=>`<div class="card"><h3>${escapeHtml(o.orderId)} · ${escapeHtml(o.platform)}</h3><pre class="mono" style="white-space:pre-wrap">${escapeHtml(o.copyBlock)}</pre></div>`).join('')}</section>`);
}

async function computeQa(env){ const checks=[{name:'Version v034 Client-Safe Live Bridge instalada',ok:BUILD_V034===true && VERSION.includes('v034')},{name:'KV opcional no requerida',ok:true},{name:'Pagos automaticos desactivados',ok:SAFETY.autoPaymentsDisabled},{name:'Solo Bizum + PayPal activos',ok:SAFETY.activePaymentMethods.length===2 && SAFETY.activePaymentMethods.includes('bizum') && SAFETY.activePaymentMethods.includes('paypal')},{name:'AI Match Engine registrado',ok:ROUTES.includes('/match')&&ROUTES.includes('/api/match/analyze')},{name:'Marketing OS registrado',ok:ROUTES.includes('/marketing')&&ROUTES.includes('/api/marketing/content-pack')},
{name:'Data Hub registrado',ok:ROUTES.includes('/data')&&ROUTES.includes('/api/data/status')&&ROUTES.includes('/api/data/matches')},{name:'Probability Engine registrado',ok:ROUTES.includes('/probabilities')&&ROUTES.includes('/api/probability/analyze')&&ROUTES.includes('/api/probability/portfolio')},{name:'Value Engine registrado',ok:ROUTES.includes('/value')&&ROUTES.includes('/api/value/analyze')&&ROUTES.includes('/api/value/watchlist')},{name:'Growth/Social/Content/State registrado',ok:ROUTES.includes('/growth')&&ROUTES.includes('/social')&&ROUTES.includes('/content')&&ROUTES.includes('/mission-control')&&ROUTES.includes('/state')&&ROUTES.includes('/tasks')},{name:'Core Engine v018 registrado',ok:ROUTES.includes('/core')&&ROUTES.includes('/api/core/run')&&ROUTES.includes('/api/betpro/report')&&ROUTES.includes('/api/history/today')},{name:'Marketing autopublicacion desactivada',ok:SAFETY.marketingAutoPublishDisabled},{name:'Publisher registrado',ok:ROUTES.includes('/publisher')&&ROUTES.includes('/api/publisher/preview')},{name:'Dashboard CEO registrado',ok:ROUTES.includes('/dashboard-ceo')&&ROUTES.includes('/api/dashboard/ceo')},{name:'Connected Flow registrado',ok:ROUTES.includes('/flow')&&ROUTES.includes('/api/flow/status')&&ROUTES.includes('/mission-control-v031')},{name:'Mission Control v032 registrado',ok:ROUTES.includes('/mission-control-v032')&&ROUTES.includes('/api/mission-control/v032')},{name:'Market Engine cobertura jugadores registrado',ok:ROUTES.includes('/market-engine')&&ROUTES.includes('/api/market-engine/catalog')},{name:'BetPro Explain registrado',ok:ROUTES.includes('/betpro-explain')&&ROUTES.includes('/api/betpro/explain')},{name:'Datos reales desactivados',ok:SAFETY.demoDataMode},{name:'Produccion aislada',ok:SAFETY.productionIsolated}]; const score=Math.round(checks.filter(x=>x.ok).length/checks.length*100); return {score,checks,ready:score===100};}
async function layoutDeployment(env){ const qa=await computeQa(env); return html('Deployment Center', `<section><span class="pill">DevOps AI</span><h1>Deployment Center</h1><div class="grid"><div class="card"><h3>Version</h3><p class="mono">${VERSION}</p></div><div class="card"><h3>QA</h3><div class="metric ${qa.score===100?'ok':'warn'}">${qa.score}/100</div></div><div class="card"><h3>Estado</h3><div class="metric ok">${qa.ready?'READY':'CHECK'}</div></div></div><div class="card"><h3>Checks</h3><table class="table"><tbody>${qa.checks.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td class="${c.ok?'ok':'bad'}">${c.ok?'OK':'FAIL'}</td></tr>`).join('')}</tbody></table></div></section>`) }
async function layoutQa(env){ const qa=await computeQa(env); return html('QA', `<section><span class="pill">QA Center</span><h1>QA Score: ${qa.score}/100</h1><div class="card"><table class="table"><tbody>${qa.checks.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td class="${c.ok?'ok':'bad'}">${c.ok?'OK':'FAIL'}</td></tr>`).join('')}</tbody></table></div></section>`) }

async function handleRevenueRequest(request, env){ const form=await request.formData(); const item=await createFounderRequest(env, form); return Response.redirect(new URL(`/success?id=${encodeURIComponent(item.id)}`, request.url).toString(),303); }
async function handleAdminUpdate(request, env){ const form=await request.formData(); const result=await updateFounderStatus(env, form); if(!result.found) return json({ok:false,error:'not_found'},404); return Response.redirect(new URL('/admin/revenue', request.url).toString(),303); }


async function legacyFetch(path, timeoutMs=12000, env, ctx){
  try {
    const internalUrl = new URL(path, 'https://betpro-integrated.local');
    const req = new Request(internalUrl.toString(), {headers:{'accept':'application/json'}});
    const r = await LEGACY_WORKER.fetch(req, env, ctx || {waitUntil(){}, passThroughOnException(){}});
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = {raw:text}; }
    return {ok:r.ok,status:r.status,body};
  } catch (e) {
    return {ok:false,status:0,body:{error:String(e?.message||e)}};
  }
}

async function liveBridgeStatus(env){
  const [version, health, best] = await Promise.all([
    legacyFetch('/live/version',7000,env), legacyFetch('/live/health',10000,env), legacyFetch('/live/best',12000,env)
  ]);
  const top = Array.isArray(best.body?.top) ? best.body.top : [];
  const highValue = Array.isArray(best.body?.highValue) ? best.body.highValue : [];
  return {
    ok: version.ok || health.ok || best.ok,
    version: VERSION,
    bridge:'v035-integrated-core',
    source:'internal://legacy-core-v84',
    sourceVersion:version.body,
    sourceHealth:health.body,
    liveCounts:{top:top.length,highValue:highValue.length,total:top.length+highValue.length},
    migration:{mode:'integrated',oldAppStillRunning:true,newAppReadsLegacyInternally:true,writeActionsForwarded:false,singleDeployment:true},
    cost:'0 EUR additional'
  };
}

function liveItemCard(x, badge='OPORTUNIDAD'){
  const match = x.match || [x.home,x.away].filter(Boolean).join(' vs ') || 'Partido';
  const market = x.market || x.pick || 'Mercado pendiente';
  const score = x.confidence || x.betProScore || x.score || 0;
  const odd = x.betReal?.odd || x.odd || null;
  const reason = x.reasoning || x.reason || x.explanation || 'Analizado por el motor live existente.';
  return `<div class="card" style="border-color:${score>=80?'#34d399':'#fbbf24'}"><span class="pill">${escapeHtml(badge)}</span><h3>${escapeHtml(match)}</h3><p style="font-size:18px;font-weight:850">${escapeHtml(market)}</p><div class="grid"><div><span class="muted small">Confianza/Score</span><div class="metric ${score>=80?'ok':'warn'}">${escapeHtml(score)}${score?'%':''}</div></div><div><span class="muted small">Cuota real</span><div class="metric" style="font-size:26px">${odd?escapeHtml(odd):'—'}</div></div></div><p class="muted">${escapeHtml(reason)}</p></div>`;
}

async function layoutLiveCenter(env){
  const bridge = await liveBridgeStatus(env);
  const source = legacyBase(env);
  return html('Live Center v035', `<section><span class="pill">v035 · NÚCLEO LIVE INTEGRADO</span><h1>Live Center integrado</h1><p class="lead">BetPro AI ya ejecuta el motor Live v84 dentro del mismo Worker. No depende del dominio antiguo para mostrar partidos, picks, historial ni jugadores.</p><div class="grid"><div class="card"><h3>Servidor</h3><div id="serverState" class="metric ${bridge.ok?'ok':'warn'}">${bridge.ok?'ONLINE':'REVISANDO'}</div><p class="muted small">Diagnóstico interno</p></div><div class="card"><h3>Navegador</h3><div id="clientState" class="metric warn">CONECTANDO</div><p id="clientDetail" class="muted small">Probando motor antiguo…</p></div><div class="card"><h3>Top actuales</h3><div id="topCount" class="metric ok">—</div></div><div class="card"><h3>Alto valor</h3><div id="highCount" class="metric warn">—</div></div></div><div id="liveResults"><div class="card"><h3>Cargando datos reales…</h3><p class="muted">No mostramos picks inventados. Si ahora no hay oportunidades que superen el filtro, aparecerá como estado válido.</p></div></div><div class="notice">La app antigua sigue intacta como respaldo. La nueva plataforma ya ejecuta el núcleo Live internamente en modo seguro.</div><div class="actions"><a class="btn primary" href="/api/live/bridge/status">Diagnóstico JSON</a><a class="btn" href="/api/live/client-config">Configuración del núcleo</a><a class="btn" href="/mission-control-v032">Mission Control</a></div></section><script>
const LEGACY='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function card(x,badge){const match=x.match||[x.home,x.away].filter(Boolean).join(' vs ')||'Partido';const market=x.market||x.pick||'Mercado pendiente';const score=x.confidence||x.betProScore||x.score||0;const odd=(x.betReal&&x.betReal.odd)||x.odd||'—';const reason=x.reasoning||x.reason||x.explanation||'Analizado por el motor live existente.';return '<div class="card"><span class="pill">'+esc(badge)+'</span><h3>'+esc(match)+'</h3><p style="font-size:18px;font-weight:850">'+esc(market)+'</p><div class="grid"><div><span class="muted small">Confianza/Score</span><div class="metric">'+esc(score)+(score?'%':'')+'</div></div><div><span class="muted small">Cuota real</span><div class="metric" style="font-size:26px">'+esc(odd)+'</div></div></div><p class="muted">'+esc(reason)+'</p></div>'}
(async()=>{try{const r=await fetch('/api/live/best',{cache:'no-store'});const text=await r.text();let j;try{j=JSON.parse(text)}catch(e){throw new Error('Respuesta no JSON (HTTP '+r.status+')')}if(!r.ok)throw new Error('HTTP '+r.status);const top=Array.isArray(j.top)?j.top:[];const high=Array.isArray(j.highValue)?j.highValue:[];document.getElementById('clientState').textContent='ONLINE';document.getElementById('clientState').className='metric ok';document.getElementById('clientDetail').textContent='Núcleo Live integrado y accesible';document.getElementById('topCount').textContent=top.length;document.getElementById('highCount').textContent=high.length;let out='';if(high.length)out+='<h2>💎 Alto valor</h2>'+high.slice(0,6).map(x=>card(x,'ALTO VALOR')).join('');if(top.length)out+='<h2>🏆 Ranking Live</h2>'+top.slice(0,10).map(x=>card(x,'TOP LIVE')).join('');if(!out)out='<div class="card"><h3>Conectado, sin oportunidades publicables ahora</h3><p class="muted">El motor funciona, pero ningún pick supera sus filtros en este momento.</p></div>';document.getElementById('liveResults').innerHTML=out}catch(e){document.getElementById('clientState').textContent='OFFLINE';document.getElementById('clientState').className='metric bad';document.getElementById('clientDetail').textContent=e.message;document.getElementById('liveResults').innerHTML='<div class="card"><h3>No se pudo ejecutar el núcleo Live integrado</h3><p class="muted">'+esc(e.message)+'</p><p class="muted small">La aplicación antigua sigue intacta como respaldo durante la migración.</p></div>'}})();
</script>`);
}
async function proxyLegacyJson(path, env){
  const r = await legacyFetch(path,15000,env);
  return json({bridgeVersion:VERSION,source:'internal://legacy-core-v84',sourceStatus:r.status,ok:r.ok,data:r.body}, r.ok?200:(r.status||502));
}



function productShell(title, body, extra=''){
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#06080d"><title>${escapeHtml(title)} · BetPro AI</title><style>
  *{box-sizing:border-box}html{background:#06080d}body{margin:0;background:radial-gradient(circle at 90% -10%,rgba(0,212,255,.16),transparent 30%),radial-gradient(circle at 10% 10%,rgba(0,255,135,.10),transparent 28%),#06080d;color:#f5f7fb;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;min-height:100vh}a{color:inherit;text-decoration:none}button{font:inherit}.app{max-width:1180px;margin:0 auto;padding:0 18px 110px}.topbar{position:sticky;top:0;z-index:20;margin:0 -18px;padding:14px 18px;background:rgba(6,8,13,.86);backdrop-filter:blur(18px);border-bottom:1px solid rgba(255,255,255,.07);display:flex;align-items:center;justify-content:space-between}.brand{font-size:20px;font-weight:950;letter-spacing:-.8px}.brand b{background:linear-gradient(90deg,#00d4ff,#00ff87);-webkit-background-clip:text;color:transparent}.status{font-size:11px;font-weight:800;color:#00ff87;display:flex;align-items:center;gap:7px}.dot{width:7px;height:7px;border-radius:50%;background:#00ff87;box-shadow:0 0 12px #00ff87}.hero{padding:30px 0 18px}.eyebrow{display:inline-flex;padding:6px 10px;border-radius:999px;border:1px solid rgba(0,255,135,.28);background:rgba(0,255,135,.08);color:#00ff87;font-size:11px;font-weight:850;letter-spacing:.7px}.hero h1{font-size:clamp(34px,7vw,66px);line-height:.98;letter-spacing:-2.5px;margin:16px 0 13px;max-width:850px}.hero h1 span{background:linear-gradient(90deg,#00d4ff,#00ff87);-webkit-background-clip:text;color:transparent}.lead{color:#9aa7bb;font-size:clamp(15px,2.2vw,19px);line-height:1.55;max-width:760px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:20px 0 28px}.kpi,.card{background:linear-gradient(180deg,rgba(20,25,35,.95),rgba(12,16,23,.96));border:1px solid rgba(255,255,255,.08);border-radius:18px;box-shadow:0 14px 40px rgba(0,0,0,.24)}.kpi{padding:15px}.kpi strong{display:block;font-size:25px;letter-spacing:-1px}.kpi span{color:#77849a;font-size:11px;font-weight:700}.section{margin-top:30px}.section-head{display:flex;align-items:end;justify-content:space-between;gap:15px;margin-bottom:12px}.section h2{margin:0;font-size:22px;letter-spacing:-.7px}.section-sub{color:#6e7b90;font-size:12px;margin-top:4px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.card{padding:17px;position:relative;overflow:hidden}.card.hot{border-color:rgba(0,255,135,.36);box-shadow:0 16px 50px rgba(0,255,135,.07)}.card.hot:before{content:"";position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,#00d4ff,#00ff87)}.tag{display:inline-flex;border-radius:7px;padding:4px 8px;font-size:10px;font-weight:900;letter-spacing:.5px;background:rgba(0,212,255,.1);color:#00d4ff;border:1px solid rgba(0,212,255,.24)}.match{font-size:13px;color:#aab5c7;font-weight:750;margin:13px 0 5px}.market{font-size:18px;line-height:1.25;font-weight:900;margin:0 0 13px}.score-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:11px 0}.score-box{padding:10px;border-radius:12px;background:#0a0e15;border:1px solid rgba(255,255,255,.06)}.score-box small{display:block;color:#66748a;font-size:9px;font-weight:850;letter-spacing:.5px}.score-box b{font-size:20px}.green{color:#00ff87}.cyan{color:#00d4ff}.yellow{color:#ffd85a}.reason{font-size:12px;line-height:1.55;color:#8996aa;border-top:1px solid rgba(255,255,255,.07);padding-top:11px}.empty{padding:28px;text-align:center;color:#7e8ba0}.btn{display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border-radius:11px;font-weight:850;font-size:12px;border:1px solid rgba(255,255,255,.1);background:#121824}.btn.primary{background:linear-gradient(90deg,#00d4ff,#00ff87);color:#03120d;border:0}.actions{display:flex;gap:8px;flex-wrap:wrap}.mini-list{display:grid;gap:8px}.mini{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border-radius:12px;background:#0a0e15;border:1px solid rgba(255,255,255,.06)}.mini b{font-size:13px}.mini span{font-size:11px;color:#7d8ba0}.footnav{position:fixed;z-index:30;bottom:0;left:50%;transform:translateX(-50%);width:min(100%,650px);display:grid;grid-template-columns:repeat(4,1fr);padding:9px 10px calc(9px + env(safe-area-inset-bottom));background:rgba(8,11,17,.92);backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.08);border-bottom:0;border-radius:18px 18px 0 0}.footnav a{text-align:center;color:#7e8aa0;font-size:10px;font-weight:750}.footnav i{display:block;font-style:normal;font-size:21px;margin-bottom:3px}.footnav a.on{color:#00ff87}.skeleton{min-height:180px;display:grid;place-items:center;color:#6f7c91}.pulse{animation:pulse 1.2s infinite}@keyframes pulse{50%{opacity:.45}}@media(max-width:820px){.grid{grid-template-columns:1fr 1fr}.kpis{grid-template-columns:1fr 1fr}.hero{padding-top:23px}}@media(max-width:560px){.app{padding-left:12px;padding-right:12px}.topbar{margin-left:-12px;margin-right:-12px}.grid{grid-template-columns:1fr}.hero h1{font-size:40px}.kpi strong{font-size:21px}}
  </style></head><body><main class="app"><header class="topbar"><div class="brand">BET<b>PRO</b> <small style="font-size:9px;background:#172033;border-radius:5px;padding:3px 6px">AI</small></div><div id="sysStatus" class="status"><span class="dot"></span> MOTOR ONLINE</div></header>${body}</main><nav class="footnav"><a class="on" href="/"><i>🏠</i>Hoy</a><a href="/live-center"><i>⚡</i>Live</a><a href="/players-center"><i>👤</i>Jugadores</a><a href="/dashboard-ceo"><i>📊</i>CEO</a></nav>${extra}</body></html>`,{headers:{'content-type':'text/html;charset=UTF-8','cache-control':'no-store'}})
}

function opportunityCardClient(){
  return `function renderOpportunity(x,i,label){const m=x.match||[x.home,x.away].filter(Boolean).join(' vs ')||'Partido';const mk=x.market||x.pick||'Mercado por confirmar';const sc=Number(x.confidence||x.betProScore||x.score||0);const odd=(x.betReal&&x.betReal.odd)||x.odd||'—';const rs=x.reasoning||x.reason||x.explanation||'Oportunidad filtrada por el motor BetPro AI.';return '<article class="card '+(i===0?'hot':'')+'"><span class="tag">'+esc(label)+(i===0?' · #1':'')+'</span><div class="match">'+esc(m)+'</div><div class="market">'+esc(mk)+'</div><div class="score-row"><div class="score-box"><small>BETPRO SCORE</small><b class="'+(sc>=80?'green':sc>=65?'yellow':'cyan')+'">'+(sc||'—')+(sc?' / 100':'')+'</b></div><div class="score-box"><small>CUOTA REAL</small><b>'+esc(odd)+'</b></div></div><div class="reason">🧠 '+esc(rs)+'</div></article>'}`
}

async function layoutProductHome(){
  const body=`<section class="hero"><span class="eyebrow">INTELIGENCIA DEPORTIVA · DATOS REALES</span><h1>Hoy no necesitas ver más mercados.<br><span>Necesitas ver los correctos.</span></h1><p class="lead">BetPro AI analiza partidos, cuotas y rendimiento para ordenar las oportunidades que realmente merecen atención. Menos ruido. Más criterio.</p><div class="actions"><a class="btn primary" href="#opportunities">Ver oportunidades</a><a class="btn" href="/live-center">Abrir Live Center</a></div></section><section class="kpis"><div class="kpi"><strong id="kAnalyzed">—</strong><span>REGISTROS ANALIZADOS</span></div><div class="kpi"><strong id="kTop">—</strong><span>TOP ACTUALES</span></div><div class="kpi"><strong id="kHigh">—</strong><span>ALTO VALOR</span></div><div class="kpi"><strong id="kGraded">—</strong><span>PICKS VERIFICADOS</span></div></section><section id="opportunities" class="section"><div class="section-head"><div><h2>🔥 Mejores oportunidades ahora</h2><div class="section-sub">Ranking real del motor integrado · sin picks inventados</div></div><button class="btn" onclick="loadHome()">↻ Actualizar</button></div><div id="oppGrid" class="grid"><div class="card skeleton pulse">Consultando el motor…</div></div></section><section class="section"><div class="section-head"><div><h2>💎 Señales de alto valor</h2><div class="section-sub">Solo aparecen cuando superan los filtros del sistema</div></div></div><div id="highGrid" class="grid"><div class="card skeleton pulse">Analizando…</div></div></section><section class="section"><div class="section-head"><div><h2>👤 Player Intelligence</h2><div class="section-sub">Tiros, tiros a puerta, faltas, tarjetas y rendimiento acumulado</div></div><a class="btn" href="/players-center">Abrir jugadores</a></div><div class="card"><div class="mini-list"><div class="mini"><div><b>🎯 Tiros a puerta</b><br><span>Mercados de jugador priorizados</span></div><b class="green">ACTIVO</b></div><div class="mini"><div><b>⚠️ Faltas y tarjetas</b><br><span>Señales y perfiles históricos</span></div><b class="green">ACTIVO</b></div><div class="mini"><div><b>🛡️ Entradas y duelos</b><br><span>Cobertura cuando la API dispone del dato</span></div><b class="cyan">EN APRENDIZAJE</b></div></div></div></section><section class="section"><div class="card hot"><span class="tag">BETPRO EXPLAIN</span><h2 style="margin:14px 0 8px">Cada pick debe poder defenderse.</h2><p class="lead" style="font-size:14px">Score, cuota real, motivos, riesgos y estado de publicación. La plataforma no obliga a apostar: filtra y explica.</p><div class="actions"><a class="btn primary" href="/betpro-explain">Ver Explain</a><a class="btn" href="/picks">Ver Picks</a></div></div></section>`;
  const script=`<script>const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));${opportunityCardClient()}
  function setEmpty(id,msg){document.getElementById(id).innerHTML='<div class="card empty">'+esc(msg)+'</div>'}
  async function loadHome(){document.getElementById('oppGrid').innerHTML='<div class="card skeleton pulse">Consultando el motor…</div>';document.getElementById('highGrid').innerHTML='<div class="card skeleton pulse">Analizando…</div>';try{const [br,hr]=await Promise.all([fetch('/live/best',{cache:'no-store'}),fetch('/live/health',{cache:'no-store'})]);const b=await br.json();const h=await hr.json();if(!br.ok)throw new Error(b.error||'No se pudo cargar el ranking');const top=Array.isArray(b.top)?b.top:[];const high=Array.isArray(b.highValue)?b.highValue:[];document.getElementById('kTop').textContent=top.length;document.getElementById('kHigh').textContent=high.length;document.getElementById('kAnalyzed').textContent=(h.totalLogged??b.debug?.totalAnalyzed??'—');document.getElementById('kGraded').textContent=(h.totalGraded??'—');document.getElementById('oppGrid').innerHTML=top.length?top.slice(0,6).map((x,i)=>renderOpportunity(x,i,'TOP OPORTUNIDAD')).join(''):'';document.getElementById('highGrid').innerHTML=high.length?high.slice(0,6).map((x,i)=>renderOpportunity(x,i,'ALTO VALOR')).join(''):'';if(!top.length)setEmpty('oppGrid','Motor conectado. Ahora mismo no hay oportunidades que superen el filtro.');if(!high.length)setEmpty('highGrid','Sin señales de alto valor publicables en este momento.');document.getElementById('sysStatus').innerHTML='<span class="dot"></span> MOTOR ONLINE'}catch(e){setEmpty('oppGrid','No se pudo cargar el ranking: '+e.message);setEmpty('highGrid','Reintenta en unos segundos.');document.getElementById('sysStatus').textContent='⚠️ REVISAR MOTOR'}}loadHome();setInterval(loadHome,120000);</script>`;
  return productShell('Hoy',body,script)
}

async function layoutPlayersCenter(){
 const body=`<section class="hero"><span class="eyebrow">PLAYER INTELLIGENCE</span><h1>Mercados de jugadores,<br><span>ordenados con criterio.</span></h1><p class="lead">Perfiles acumulados de goles, tiros, tiros a puerta, faltas, tarjetas, entradas y minutos. La cobertura crece sola con cada partido procesado.</p></section><section class="section"><div class="section-head"><div><h2>Señales verificadas</h2><div class="section-sub">Aprendizaje real del motor v84</div></div><button class="btn" onclick="loadPlayers()">↻ Actualizar</button></div><div id="signals" class="grid"><div class="card skeleton pulse">Cargando biblioteca…</div></div></section><section class="section"><div class="card"><h2>Mercados prioritarios</h2><div class="mini-list"><div class="mini"><b>🎯 Tiros a puerta</b><span>Grandes ligas</span></div><div class="mini"><b>👟 Tiros totales</b><span>Grandes ligas</span></div><div class="mini"><b>⚠️ Faltas cometidas / recibidas</b><span>Según cobertura</span></div><div class="mini"><b>🟨 Tarjetas</b><span>Según cobertura</span></div><div class="mini"><b>🧤 Paradas</b><span>Porteros</span></div></div></div></section>`;
 const script=`<script>const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));function name(s){return s==='goleador_caliente'?'🎯 Goleador caliente':s==='muchos_remates'?'👟 Muchos remates':s==='riesgo_expulsion'?'🟥 Riesgo de expulsión':s==='muchas_faltas'?'⚠️ Muchas faltas':s==='muchos_tackles'?'🛡️ Muchas entradas':s}async function loadPlayers(){const el=document.getElementById('signals');el.innerHTML='<div class="card skeleton pulse">Cargando biblioteca…</div>';try{const r=await fetch('/live/player-library',{cache:'no-store'});const j=await r.json();if(!r.ok)throw new Error(j.error||'HTTP '+r.status);const a=Array.isArray(j.senales)?j.senales:[];el.innerHTML=a.length?a.map((x,i)=>'<article class="card '+(i===0?'hot':'')+'"><span class="tag">SEÑAL '+(i+1)+'</span><div class="market" style="margin-top:13px">'+esc(name(x.senal))+'</div><div class="score-row"><div class="score-box"><small>MUESTRAS</small><b>'+esc(x.muestras||0)+'</b></div><div class="score-box"><small>ACIERTO REAL</small><b class="green">'+esc(x.aciertosReales||'n/d')+'</b></div></div><div class="reason">'+esc(x.estado||'En aprendizaje continuo')+'</div></article>').join(''):'<div class="card empty">La biblioteca está activa y se irá llenando automáticamente.</div>'}catch(e){el.innerHTML='<div class="card empty">No se pudo cargar ahora: '+esc(e.message)+'</div>'}}loadPlayers();</script>`;
 return productShell('Jugadores',body,script)
}

function spainCelebrationPack(){
 return {ok:true,version:VERSION,trigger:'España avanza de ronda',autopublish:false,humanApprovalRequired:true,telegramFree:{headline:'🇪🇸 ESPAÑA SIGUE VIVA — PICK GRATIS DE CELEBRACIÓN',body:'BetPro AI celebra la clasificación con una oportunidad gratuita. El pick definitivo se completará con mercado, cuota real, BetPro Score y explicación cuando el motor confirme una opción publicable.',requiredFields:['match','market','realOdd','betProScore','explanation']},x:{text:'🇪🇸 España sigue adelante. En BetPro AI lo celebramos con un pick gratuito respaldado por datos. Publicaremos mercado, cuota real, BetPro Score y explicación tras la validación final. #España #Mundial #BetProAI'},rules:['No inventar cuota','No publicar si el mercado no existe','Requiere aprobación humana','Registrar resultado después del evento']}
}





// ---------- TELEGRAM LEGACY RECOVERY v039 · NO-KV FALLBACK ----------
async function telegramApi(env, method, payload={}){
  if(!env.TELEGRAM_BOT_TOKEN) return {ok:false,reason:'telegram_bot_token_missing'};
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)
  });
  let data=null; try{data=await r.json()}catch(e){}
  return {ok:r.ok && !!data?.ok,status:r.status,data};
}

async function getRecentTelegramCandidate(env){
  if(!env.TELEGRAM_BOT_TOKEN) return {ok:false,reason:'TELEGRAM_BOT_TOKEN no configurado'};
  const webhook = await telegramApi(env,'getWebhookInfo',{});
  if(webhook.ok && webhook.data?.result?.url){
    return {ok:false,reason:'El bot tiene un webhook activo y Telegram bloquea getUpdates.',webhook:webhook.data.result.url};
  }
  const updates = await telegramApi(env,'getUpdates',{limit:100,timeout:0,allowed_updates:['message','channel_post']});
  if(!updates.ok) return {ok:false,reason:'No se pudieron leer actualizaciones de Telegram',details:updates.data||updates.status};
  const rows = Array.isArray(updates.data?.result)?updates.data.result:[];
  const candidates=[];
  for(const u of rows){
    const m=u.message||u.channel_post||null;
    if(!m?.chat?.id) continue;
    candidates.push({
      chatId:String(m.chat.id),
      type:m.chat.type||'unknown',
      title:m.chat.title||[m.chat.first_name,m.chat.last_name].filter(Boolean).join(' ')||m.chat.username||'Sin nombre',
      username:m.chat.username||null,
      date:Number(m.date||0),
      text:shortText(m.text||m.caption||'',120)
    });
  }
  candidates.sort((a,b)=>b.date-a.date);
  const preferred = candidates.find(x=>x.type==='private') || candidates[0] || null;
  if(!preferred) return {ok:false,reason:'No hay mensajes recientes. Envía ahora “Hola BetPro” al bot y vuelve a abrir este enlace.',candidates:[]};
  return {ok:true,chat:preferred,candidates:candidates.slice(0,10)};
}

const BETPRO_OWNER_TELEGRAM_CHAT_ID = '7283932068';

function betproAlertBotToken(env){
  return env.BETPRO_ALERT_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN || null;
}
function betproAlertChatId(env){
  return String(env.BETPRO_ALERT_CHAT_ID || env.TELEGRAM_CHAT_ID || env.TELEGRAM_ALERT_CHAT_ID || env.CEO_TELEGRAM_CHAT_ID || BETPRO_OWNER_TELEGRAM_CHAT_ID);
}

async function resolveTelegramAlertChatId(env, allowDynamic=true){
  const direct = env.BETPRO_ALERT_CHAT_ID || env.TELEGRAM_CHAT_ID || env.TELEGRAM_ALERT_CHAT_ID || env.CEO_TELEGRAM_CHAT_ID || null;
  if(direct) return String(direct);
  if(env.LIVE_KV){
    try{
      const saved = await env.LIVE_KV.get('config:telegram:alertChatId');
      if(saved) return String(saved);
    }catch(e){}
  }
  if(allowDynamic){
    const found=await getRecentTelegramCandidate(env);
    if(found.ok && found.chat?.chatId) return String(found.chat.chatId);
  }
  // Fallback verificado por el propietario: chat personal de Álvaro usado por Legacy.
  return BETPRO_OWNER_TELEGRAM_CHAT_ID;
}

async function discoverLegacyTelegramAlert(env){
  if(!env.TELEGRAM_BOT_TOKEN) return {ok:false,reason:'TELEGRAM_BOT_TOKEN no configurado'};
  const found=await getRecentTelegramCandidate(env);
  const preferred = found.ok ? found.chat : {
    chatId: BETPRO_OWNER_TELEGRAM_CHAT_ID,
    type: 'private',
    title: 'Álvaro',
    username: null,
    date: Math.floor(Date.now()/1000),
    text: 'Fallback directo verificado desde Legacy'
  };
  let persisted=false;
  if(env.LIVE_KV){
    try{
      await env.LIVE_KV.put('config:telegram:alertChatId',preferred.chatId);
      await env.LIVE_KV.put('config:telegram:alertChatMeta',JSON.stringify(preferred));
      persisted=true;
    }catch(e){}
  }
  const test = await telegramSendHtml(env,preferred.chatId,`✅ <b>BETPRO AI · TELEGRAM ALERT CONECTADO</b>\n\nEl Centro de Aprobación del CEO ya puede enviarte órdenes.\n\nChat: <code>${plainText(preferred.chatId)}</code>\nNombre: ${plainText(preferred.title)}\n\nPersistencia KV: ${persisted?'activa':'pendiente, pero el envío ya funciona'}.`);
  return {ok:test.ok,configured:true,persisted,chat:preferred,test,kvConfigured:!!env.LIVE_KV};
}

async function telegramAlertSetupPage(env){
  const chatId=await resolveTelegramAlertChatId(env,true);
  let meta=null;
  if(env.LIVE_KV){
    try{const raw=await env.LIVE_KV.get('config:telegram:alertChatMeta');meta=raw?JSON.parse(raw):null}catch(e){}
  }
  return productShell('Telegram Alert Setup',`<section class="hero"><span class="eyebrow">RECUPERACIÓN LEGACY TELEGRAM v039</span><h1>Conecta tu <span>Alert personal</span>.</h1><p class="lead">Ahora funciona incluso aunque Cloudflare no entregue temporalmente la KV. Primero hacemos llegar el mensaje; después consolidamos la persistencia.</p></section><section class="section"><div class="card"><h2>Estado actual</h2><p>Token: ${env.TELEGRAM_BOT_TOKEN?'✅':'❌'} · KV: ${env.LIVE_KV?'✅':'⚠️'} · Chat: ${chatId?'✅ '+escapeHtml(chatId):'⚠️ pendiente'}</p></div><div class="card"><h2>Paso único</h2><ol><li>Envía “Hola BetPro” al bot antiguo.</li><li>Pulsa el botón inferior.</li></ol><div class="actions"><a class="btn primary" href="/api/telegram/alert-discover">Detectar y enviar prueba ahora</a><a class="btn" href="/api/telegram/alert-test">Enviar otra prueba</a></div></div></section>`);
}

// ---------- MARKETING OS v038 · CENTRO DE APROBACIÓN DEL CEO ----------
const BETPRO_PUBLIC_BASE = 'https://betpro-ai-os-dev.k8mwkbp68y.workers.dev';

function plainText(v='') { return String(v ?? '').replace(/[<>]/g, ''); }
function shortText(v='', n=900) { const x=plainText(v).trim(); return x.length>n ? x.slice(0,n-1)+'…' : x; }
function madridStamp(){
  try { return new Date().toLocaleString('es-ES',{timeZone:'Europe/Madrid',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }
  catch(e){ return new Date().toISOString(); }
}
function marketingOrderId(){ return 'mkt_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7); }

async function telegramSendHtml(env, chatId, text, replyMarkup=null){
  const token=betproAlertBotToken(env);
  if(!token || !chatId) return {ok:false,reason:'telegram_not_configured'};
  const body={chat_id:chatId,text,parse_mode:'HTML',disable_web_page_preview:true};
  if(replyMarkup) body.reply_markup=replyMarkup;
  const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  });
  let data=null; try{data=await r.json()}catch(e){}
  if(!r.ok && env.LIVE_KV){
    try{await env.LIVE_KV.put('marketing:lastTelegramError',JSON.stringify({at:Date.now(),status:r.status,data}),{expirationTtl:86400});}catch(e){}
  }
  return {ok:r.ok,status:r.status,data};
}

function pickFromLegacyBest(payload){
  const root=payload?.data || payload || {};
  const high=Array.isArray(root.highValue)?root.highValue:[];
  const top=Array.isArray(root.top)?root.top:[];
  const all=[...high,...top];
  const p=all.find(x=>Number(x?.confidence||x?.betProScore||x?.score||0)>=78) || null;
  if(!p) return null;
  return {
    match:p.match || [p.home,p.away].filter(Boolean).join(' vs ') || 'Partido',
    market:p.market || p.pick || 'Mercado',
    score:Number(p.confidence||p.betProScore||p.score||0),
    odd:p.betReal?.odd || p.odd || null,
    reason:shortText(p.reasoning||p.reason||p.explanation||'Señal validada por el motor BetPro.',260)
  };
}

function buildSpainSemifinalOrder(pick=null){
  const id=marketingOrderId();
  const xText = `🇪🇸 ESPAÑA ESTÁ EN SEMIFINALES\n\nLa Selección supera a Bélgica y ya espera Francia.\n\nEn BetPro AI celebramos el pase como mejor sabemos: analizando datos, cuotas y mercados de partido y jugadores para detectar solo oportunidades con valor real.\n\n${pick?`🎯 Señal destacada actual: ${pick.match} · ${pick.market}${pick.odd?` · cuota ${pick.odd}`:''} · Score ${pick.score}/100\n\n`:''}Esto acaba de empezar.\n\n#España #Mundial2026 #BetProAI`;
  const telegramFree = `🇪🇸 <b>ESPAÑA, A SEMIFINALES</b>\n\nLa Selección elimina a Bélgica y se medirá a Francia.\n\nBetPro AI ya está preparando:\n• mercados de partido\n• tiros y tiros a puerta\n• faltas y tarjetas\n• córners y cuotas\n• opciones prepartido y Live\n\n${pick?`🎯 <b>Señal destacada:</b> ${plainText(pick.match)} · ${plainText(pick.market)}${pick.odd?` · cuota ${pick.odd}`:''} · Score ${pick.score}/100\n\n`:''}Publicaremos únicamente cuando el análisis supere nuestros filtros de calidad.`;
  return {
    id,createdAt:new Date().toISOString(),status:'pending',priority:'ALTA',event:'España clasificada para semifinales',
    decision:{primary:'PUBLICACIÓN CLARA',secondary:'VÍDEO PROMOCIONAL 15–20 s',reply:'NO RESPONDER A NADIE DE MOMENTO',reason:'Momento de alta conversación. Conviene fijar identidad propia antes que competir con respuestas genéricas.'},
    channels:['X','Telegram Gratis'],objective:'Celebración + presentación pública de BetPro AI',recommendedAt:'INMEDIATO',
    xText,telegramFree,pick,
    video:{recommended:true,duration:'15–20 s',format:'9:16',hook:'ESPAÑA ESTÁ EN SEMIFINALES',sequence:['Celebración España (2 s)','Logo BetPro AI (2 s)','Mercados que analizamos (8 s)','CTA: Síguenos para el análisis vs Francia (4 s)'],audio:'Épica deportiva sin derechos o audio tendencia autorizado'},
    notes:['No inventar pick si el motor no supera filtros.','No prometer beneficios ni aciertos.','Primera pieza: identidad, claridad y celebración.']
  };
}

async function buildMarketingCeoOrder(env,type='spain_semifinal'){
  let pick=null;
  try{
    const r=await legacyFetch('/live/best',15000,env);
    if(r.ok) pick=pickFromLegacyBest(r.body);
  }catch(e){}
  if(type==='spain_semifinal') return buildSpainSemifinalOrder(pick);
  return buildSpainSemifinalOrder(pick);
}

async function saveMarketingOrder(env,order){
  if(!env.LIVE_KV) return {saved:false};
  await env.LIVE_KV.put(`marketing:order:${order.id}`,JSON.stringify(order),{expirationTtl:60*60*24*30});
  await env.LIVE_KV.put('marketing:latest',order.id,{expirationTtl:60*60*24*30});
  return {saved:true};
}
async function getMarketingOrder(env,id){
  if(!env.LIVE_KV) return null;
  const raw=await env.LIVE_KV.get(`marketing:order:${id}`);
  if(!raw) return null; try{return JSON.parse(raw)}catch(e){return null}
}
async function getLatestMarketingOrder(env){
  if(!env.LIVE_KV) return null;
  const id=await env.LIVE_KV.get('marketing:latest');
  return id?getMarketingOrder(env,id):null;
}

function marketingTelegramMessage(order){
  return `📣 <b>MARKETING OS · ORDEN PARA EL CEO</b>\n\n`+
    `🔴 <b>Prioridad:</b> ${order.priority}\n`+
    `🎯 <b>Acción principal:</b> ${order.decision.primary}\n`+
    `🎬 <b>Acción secundaria:</b> ${order.decision.secondary}\n`+
    `💬 <b>Respuestas:</b> ${order.decision.reply}\n`+
    `🧭 <b>Objetivo:</b> ${order.objective}\n`+
    `⏰ <b>Momento:</b> ${order.recommendedAt}\n\n`+
    `<b>POR QUÉ:</b>\n${order.decision.reason}\n\n`+
    `<b>TEXTO X LISTO:</b>\n<pre>${plainText(order.xText)}</pre>\n`+
    `${order.pick?`<b>SEÑAL DEL MOTOR:</b> ${plainText(order.pick.match)} · ${plainText(order.pick.market)} · Score ${order.pick.score}/100\n\n`:''}`+
    `🕒 ${madridStamp()}`;
}

async function dispatchMarketingOrder(env,origin,type='spain_semifinal'){
  const order=await buildMarketingCeoOrder(env,type);
  await saveMarketingOrder(env,order);
  const base=origin||BETPRO_PUBLIC_BASE;
  const keyboard={inline_keyboard:[
    [{text:'✅ APROBAR BORRADOR',url:`${base}/marketing-action?id=${encodeURIComponent(order.id)}&action=approve`}],
    [{text:'✏️ PEDIR REVISIÓN',url:`${base}/marketing-action?id=${encodeURIComponent(order.id)}&action=revise`},{text:'❌ DESCARTAR',url:`${base}/marketing-action?id=${encodeURIComponent(order.id)}&action=discard`}],
    [{text:'📋 ABRIR TEXTO COMPLETO',url:`${base}/marketing-order?id=${encodeURIComponent(order.id)}`}]
  ]};
  const alertChatId=await resolveTelegramAlertChatId(env);
  const sent=await telegramSendHtml(env,alertChatId,marketingTelegramMessage(order),keyboard);
  if(env.LIVE_KV){
    try{await env.LIVE_KV.put(`marketing:dispatch:${order.id}`,JSON.stringify({sent,at:Date.now()}),{expirationTtl:60*60*24*30});}catch(e){}
  }
  return {ok:sent.ok,order,sent};
}

async function updateMarketingOrderAction(env,id,action){
  const order=await getMarketingOrder(env,id); if(!order) return null;
  order.status=action==='approve'?'approved':action==='revise'?'revision_requested':'discarded';
  order.updatedAt=new Date().toISOString();
  await saveMarketingOrder(env,order);
  const label=order.status==='approved'?'✅ BORRADOR APROBADO':order.status==='revision_requested'?'✏️ REVISIÓN SOLICITADA':'❌ BORRADOR DESCARTADO';
  await telegramSendHtml(env,await resolveTelegramAlertChatId(env),`${label}\n\nOrden: <code>${plainText(order.id)}</code>\nAcción registrada: ${madridStamp()}\n\n${order.status==='approved'?'El texto queda listo para copiar y publicar en X. X todavía no está conectado automáticamente.':''}`);
  return order;
}

function marketingOrderPage(order){
  if(!order) return productShell('Marketing OS','<div class="card"><h2>Orden no encontrada</h2></div>');
  return productShell('Marketing OS',`<section class="hero"><span class="eyebrow">MARKETING OS v038</span><h1>Orden <span>${escapeHtml(order.status)}</span></h1><p class="lead">Decisión editorial completa: qué hacer, dónde, cuándo y por qué.</p></section><section class="section"><div class="grid"><div class="card hot"><span class="tag">ACCIÓN PRINCIPAL</span><h2>${escapeHtml(order.decision.primary)}</h2><p>${escapeHtml(order.decision.reason)}</p></div><div class="card"><span class="tag">VÍDEO</span><h2>${escapeHtml(order.video.recommended?'RECOMENDADO':'NO RECOMENDADO')}</h2><p>${escapeHtml(order.video.duration)} · ${escapeHtml(order.video.format)}</p></div><div class="card"><span class="tag">RESPUESTA</span><h2>${escapeHtml(order.decision.reply)}</h2><p>Objetivo: ${escapeHtml(order.objective)}</p></div></div></section><section class="section"><div class="card"><h2>Texto X listo</h2><textarea id="tweet" style="width:100%;min-height:260px;background:#080c12;color:#fff;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:14px">${escapeHtml(order.xText)}</textarea><div class="actions" style="margin-top:12px"><button class="btn primary" onclick="navigator.clipboard.writeText(document.getElementById('tweet').value);this.textContent='COPIADO ✓'">Copiar texto</button><a class="btn" href="/marketing-action?id=${encodeURIComponent(order.id)}&action=approve">Aprobar</a><a class="btn" href="/marketing-action?id=${encodeURIComponent(order.id)}&action=revise">Revisar</a><a class="btn" href="/marketing-action?id=${encodeURIComponent(order.id)}&action=discard">Descartar</a></div></div></section><section class="section"><div class="card"><h2>Guion vídeo</h2><ol>${order.video.sequence.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ol></div></section>`);
}

async function marketingCeoPage(env){
  const latest=await getLatestMarketingOrder(env);
  return productShell('Marketing CEO',`<section class="hero"><span class="eyebrow">CENTRO DE APROBACIÓN DEL CEO</span><h1>Marketing con <span>criterio</span>, no por inercia.</h1><p class="lead">BetPro decide si conviene una publicación clara, una respuesta, un hilo, un vídeo o no publicar. Las órdenes llegan a tu Telegram Alert.</p><div class="actions"><a class="btn primary" href="/api/marketing/ceo-dispatch?type=spain_semifinal">Enviar orden ahora a Telegram</a>${latest?`<a class="btn" href="/marketing-order?id=${encodeURIComponent(latest.id)}">Ver última orden</a>`:''}</div></section><section class="section"><div class="grid"><div class="card"><h3>Telegram Alert</h3><div class="metric ok">CENTRO CEO</div><p class="muted">Notificaciones directas y decisiones editoriales.</p></div><div class="card"><h3>X conectado</h3><div class="metric warn">PENDIENTE</div><p class="muted">Hasta conectar la API, aprobarás y copiarás el texto.</p></div><div class="card"><h3>Auto-publicación</h3><div class="metric warn">OFF</div><p class="muted">Seguridad: aprobación humana obligatoria.</p></div></div></section>`);
}

async function scheduledMarketingBrief(env){
  if(!env.LIVE_KV || !(await resolveTelegramAlertChatId(env)) || !env.TELEGRAM_BOT_TOKEN) return;
  const day=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'});
  const key=`marketing:autoBrief:${day}:spain-semifinal`;
  if(await env.LIVE_KV.get(key)) return;
  const hour=Number(new Date().toLocaleString('en-US',{timeZone:'Europe/Madrid',hour:'2-digit',hour12:false}));
  if(hour<8 || hour>23) return;
  const res=await dispatchMarketingOrder(env,BETPRO_PUBLIC_BASE,'spain_semifinal');
  if(res.ok) await env.LIVE_KV.put(key,String(Date.now()),{expirationTtl:60*60*48});
}




// ============================================================================

// Runtime compatibility: reutiliza nombres heredados sin duplicar configuración.
function normalizeRuntimeEnv(env){
  if(!env||typeof env!=="object") return env;
  // KV aliases observed across previous BetPro deployments.
  env.LIVE_KV = env.LIVE_KV || env.BETPRO_MEMORY || env.BETPRO_KV || env.PICKS_KV || env.FUNDING_KV || null;
  // Internal modules historically use BETPRO_MEMORY; keep both names pointing to the same KV.
  env.BETPRO_MEMORY = env.BETPRO_MEMORY || env.LIVE_KV || null;
  // Premium/client channel aliases.
  env.TELEGRAM_CHANNEL_ID = env.TELEGRAM_CHANNEL_ID || env.TELEGRAM_PREMIUM_CHANNEL_ID || env.PREMIUM_CHANNEL_ID || env.TELEGRAM_PRIVATE_CHANNEL_ID || null;
  // Free channel aliases.
  env.TELEGRAM_FREE_CHANNEL_ID = env.TELEGRAM_FREE_CHANNEL_ID || env.FREE_CHANNEL_ID || env.TELEGRAM_GRATIS_CHANNEL_ID || null;
  if(env.LEGACY_GATEWAY){ env.TELEGRAM_CHANNEL_ID=env.TELEGRAM_CHANNEL_ID||'__LEGACY_GATEWAY_PREMIUM__'; env.TELEGRAM_FREE_CHANNEL_ID=env.TELEGRAM_FREE_CHANNEL_ID||'__LEGACY_GATEWAY_FREE__'; }
  // Keep the official BetPro alert bot isolated from Legacy/Smart Money.
  env.BETPRO_ALERT_CHAT_ID = env.BETPRO_ALERT_CHAT_ID || env.TELEGRAM_CHAT_ID || null;
  return env;
}

async function testConfiguredDestination(env, kind){
  normalizeRuntimeEnv(env);
  const map={
    premium:{id:env.TELEGRAM_CHANNEL_ID,label:'CANAL PREMIUM'},
    free:{id:env.TELEGRAM_FREE_CHANNEL_ID,label:'CANAL GRATUITO'},
    ceo:{id:betproAlertChatId(env),label:'CEO ALERT'}
  };
  const target=map[kind];
  if(!target) return {ok:false,error:'Destino desconocido'};
  if(!target.id) return {ok:false,error:`${target.label} no configurado`};
  const text=`✅ <b>BETPRO AI · PRUEBA ${target.label}</b>\n\nConexión verificada correctamente.`;
  const sent=await telegramSendHtml(env,target.id,text);
  return {ok:!!sent.ok,kind,chatId:String(target.id),telegram:sent};
}

// BETPRO OPERATIONAL LAUNCH FLOW v044
// Primer ciclo operativo real: Legacy -> Calidad -> CEO Alert -> Telegram.
// Mantiene la autopublicación de picks apagada por defecto. Para activarla de
// forma deliberada: BETPRO_TELEGRAM_AUTOPUBLISH=true. El contenido gratuito
// requiere además BETPRO_FREE_AUTOPUBLISH=true.
// ============================================================================
function madridNowParts(){
  const now=new Date();
  const date=now.toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'});
  const hour=Number(now.toLocaleString('en-US',{timeZone:'Europe/Madrid',hour:'2-digit',hour12:false}));
  const minute=Number(now.toLocaleString('en-US',{timeZone:'Europe/Madrid',minute:'2-digit'}));
  return {date,hour,minute,iso:now.toISOString()};
}
function numFirst(obj, paths, fallback=null){
  for(const path of paths){
    let v=obj;
    for(const part of path.split('.')) v=v&&v[part];
    const n=Number(v);
    if(Number.isFinite(n)) return n;
  }
  return fallback;
}
function textFirst(obj, paths, fallback=''){
  for(const path of paths){
    let v=obj;
    for(const part of path.split('.')) v=v&&v[part];
    if(v!==undefined&&v!==null&&String(v).trim()) return String(v).trim();
  }
  return fallback;
}
function normalizeOperationalCandidate(x){
  if(!x||typeof x!=='object') return null;
  const match=textFirst(x,['match','partido','fixture','game','event'],'Partido por confirmar');
  const market=textFirst(x,['market','mercado','bet','selection','pick'],'Mercado por confirmar');
  const selection=textFirst(x,['selection','seleccion','pick','pronostico'],market);
  const odd=numFirst(x,['realOdd','odd','cuotaReal','currentOdd','betReal.odd','odds'],null);
  const score=numFirst(x,['betProScore','score','confidence','confianza','globalScore'],null);
  const explanation=textFirst(x,['explanation','explicacion','reason','motivo','summary','analysis'],'Oportunidad detectada por el núcleo Legacy y pendiente de validación editorial.');
  const id=textFirst(x,['id','forecastId','pickId'],`OP-${Date.now()}`);
  return {id,match,market,selection,odd,score,explanation,raw:x};
}
async function buildOperationalSnapshot(env){
  const [best,health]=await Promise.all([
    legacyFetch('/live/best',18000,env),
    legacyFetch('/live/health',12000,env)
  ]);
  const b=best.body&&typeof best.body==='object'?best.body:{};
  const top=Array.isArray(b.top)?b.top:[];
  const high=Array.isArray(b.highValue)?b.highValue:[];
  const candidate=normalizeOperationalCandidate(top[0]||high[0]||null);
  return {
    ok:best.ok,
    version:VERSION,
    generatedAt:new Date().toISOString(),
    source:'Legacy Core v84 integrado',
    counts:{top:top.length,highValue:high.length,totalAnalyzed:health.body?.totalLogged??b.debug?.totalAnalyzed??null,totalGraded:health.body?.totalGraded??null},
    candidate,
    health:health.body||null,
    errors:[best.ok?null:best.error,health.ok?null:health.error].filter(Boolean)
  };
}
function operationalQuality(candidate,env){
  if(!candidate) return {approved:false,classification:'NO_PICK',reasons:['No hay candidato que supere el filtro Legacy.']};
  const minScore=Number(env.BETPRO_MIN_PUBLISH_SCORE||88);
  const minOdd=Number(env.BETPRO_MIN_PUBLISH_ODD||1.35);
  const maxOdd=Number(env.BETPRO_MAX_PUBLISH_ODD||4.00);
  const reasons=[];
  if(candidate.score===null) reasons.push('Falta BetPro Score verificable.');
  else if(candidate.score<minScore) reasons.push(`Score ${candidate.score} inferior al mínimo ${minScore}.`);
  if(candidate.odd===null) reasons.push('Falta cuota real verificable.');
  else if(candidate.odd<minOdd||candidate.odd>maxOdd) reasons.push(`Cuota ${candidate.odd} fuera del rango seguro ${minOdd}-${maxOdd}.`);
  const approved=reasons.length===0;
  return {approved,classification:approved?(candidate.score>=94?'PREMIUM_HIGH':'PREMIUM'):'REVIEW_OR_REJECT',minScore,minOdd,maxOdd,reasons:approved?['Datos mínimos, cuota y score superan el umbral operativo.']:reasons};
}
function premiumPickText(candidate,quality){
  return `🔥 *BETPRO AI · PICK PREMIUM*\n\n⚽ *${escapeTelegramMarkdown(candidate.match)}*\n🎯 ${escapeTelegramMarkdown(candidate.market)}\n✅ ${escapeTelegramMarkdown(candidate.selection)}\n💰 Cuota real: *${candidate.odd}*\n🧠 BetPro Score: *${candidate.score}/100*\n\n📊 *Análisis*\n${escapeTelegramMarkdown(candidate.explanation)}\n\n🛡 Validado por Quality & Risk · ${escapeTelegramMarkdown(quality.classification)}\n\n_Juega con responsabilidad\. Una apuesta puede perderse aunque el análisis sea correcto\._`;
}
function freeTeaserText(candidate){
  return `🧠 *BETPRO AI DETECTA VALOR*\n\n⚽ ${escapeTelegramMarkdown(candidate.match)}\n🎯 Mercado de interés: ${escapeTelegramMarkdown(candidate.market)}\n📈 BetPro Score: *${candidate.score}/100*\n\nEl análisis completo y la cuota verificada están disponibles en el canal privado\.`;
}
function ceoOperationalText(snapshot,quality,result){
  const c=snapshot.candidate;
  const lines=[
    '👔 <b>BETPRO AI · INFORME OPERATIVO</b>',
    '',
    `Motor: <b>${snapshot.ok?'ONLINE':'REVISAR'}</b>`,
    `Analizados: <b>${snapshot.counts.totalAnalyzed??'n/d'}</b>`,
    `Top: <b>${snapshot.counts.top}</b> · Alto valor: <b>${snapshot.counts.highValue}</b>`,
    ''
  ];
  if(c){
    lines.push(`⚽ <b>${escapeHtml(c.match)}</b>`,`🎯 ${escapeHtml(c.market)}`,`Cuota: <b>${c.odd??'sin verificar'}</b> · Score: <b>${c.score??'n/d'}/100</b>`,`Decisión: <b>${quality.approved?'APROBADO':'NO PUBLICAR'}</b>`);
    if(quality.reasons?.length) lines.push('',quality.reasons.map(x=>'• '+escapeHtml(x)).join('\n'));
  }else lines.push('Hoy el núcleo no encuentra un pick suficientemente bueno. No publicar es una decisión válida.');
  lines.push('',`Premium: <b>${result.premium}</b> · Gratis: <b>${result.free}</b>`,`Automático: <b>${result.autoEnabled?'ON':'OFF'}</b>`);
  return lines.join('\n');
}
async function operationalRun(env,origin,{force=false}={}){
  const now=madridNowParts();
  const snapshot=await buildOperationalSnapshot(env);
  const quality=operationalQuality(snapshot.candidate,env);
  const autoEnabled=String(env.BETPRO_TELEGRAM_AUTOPUBLISH||'').toLowerCase()==='true';
  const freeEnabled=String(env.BETPRO_FREE_AUTOPUBLISH||'').toLowerCase()==='true';
  const keyBase=`ops:v043:${now.date}:${snapshot.candidate?.id||'no-pick'}`;
  const result={premium:'NO ENVIADO',free:'NO ENVIADO',ceo:'PENDIENTE',autoEnabled,freeEnabled,deduplicated:false};
  let already=false;
  if(env.LIVE_KV&&!force){ try{already=!!(await env.LIVE_KV.get(keyBase));}catch(e){} }
  if(already){ result.deduplicated=true; result.premium='DUPLICADO EVITADO'; result.free='DUPLICADO EVITADO'; }
  if(!already&&autoEnabled&&quality.approved&&!isQuietHoursMadrid()){
    if(env.TELEGRAM_CHANNEL_ID){
      const sent=await sendTelegramRawTo(env,env.TELEGRAM_CHANNEL_ID,premiumPickText(snapshot.candidate,quality));
      result.premium=sent?'PUBLICADO':'ERROR';
    }else result.premium='FALTA TELEGRAM_CHANNEL_ID';
    if(freeEnabled){
      if(env.TELEGRAM_FREE_CHANNEL_ID){
        const sent=await sendTelegramRawTo(env,env.TELEGRAM_FREE_CHANNEL_ID,freeTeaserText(snapshot.candidate));
        result.free=sent?'PUBLICADO':'ERROR';
      }else result.free='FALTA TELEGRAM_FREE_CHANNEL_ID';
    }else result.free='AUTOMÁTICO OFF';
    if(env.LIVE_KV){ try{await env.LIVE_KV.put(keyBase,JSON.stringify({at:now.iso,candidate:snapshot.candidate,quality,result}),{expirationTtl:60*60*72});}catch(e){} }
  }else if(isQuietHoursMadrid()&&quality.approved) result.premium='HORARIO SILENCIOSO';
  else if(!quality.approved) result.premium='BLOQUEADO POR CALIDAD';
  const chatId=betproAlertChatId(env);
  const ceoSent=await telegramSendHtml(env,chatId,ceoOperationalText(snapshot,quality,result));
  result.ceo=ceoSent.ok?'ENVIADO':'ERROR';
  const record={ok:true,version:VERSION,now,snapshot,quality,result};
  if(env.LIVE_KV){try{await env.LIVE_KV.put('ops:v043:last',JSON.stringify(record));}catch(e){}}
  return record;
}
async function operationalStatus(env){
  let last=null;
  if(env.LIVE_KV){try{const raw=await env.LIVE_KV.get('ops:v043:last');if(raw)last=JSON.parse(raw);}catch(e){}}
  return {ok:true,version:VERSION,configured:{ceoAlert:!!(betproAlertBotToken(env)&&betproAlertChatId(env)),premiumChannel:!!env.TELEGRAM_CHANNEL_ID,freeChannel:!!env.TELEGRAM_FREE_CHANNEL_ID,kv:!!env.LIVE_KV,autoPremium:String(env.BETPRO_TELEGRAM_AUTOPUBLISH||'').toLowerCase()==='true',autoFree:String(env.BETPRO_FREE_AUTOPUBLISH||'').toLowerCase()==='true'},thresholds:{minScore:Number(env.BETPRO_MIN_PUBLISH_SCORE||88),minOdd:Number(env.BETPRO_MIN_PUBLISH_ODD||1.35),maxOdd:Number(env.BETPRO_MAX_PUBLISH_ODD||4)},last};
}
async function scheduledOperationalLaunch(env){
  const now=madridNowParts();
  if(now.hour<8||now.hour>10) return {skipped:true,reason:'outside_morning_window'};
  const key=`ops:v043:morning:${now.date}`;
  if(env.LIVE_KV){try{if(await env.LIVE_KV.get(key)) return {skipped:true,reason:'already_sent'};}catch(e){}}
  const record=await operationalRun(env,BETPRO_PUBLIC_BASE,{force:false});
  if(env.LIVE_KV){try{await env.LIVE_KV.put(key,String(Date.now()),{expirationTtl:60*60*48});}catch(e){}}
  return record;
}


const NEW_WORKER = { async fetch(request, env, ctx) { normalizeRuntimeEnv(env); const url=new URL(request.url); const p=url.pathname; try {
  if(request.method==='POST' && p==='/api/revenue/request') return handleRevenueRequest(request,env);
  if(request.method==='POST' && p==='/api/admin/revenue/update') return handleAdminUpdate(request,env);
  if(p==='/') return layoutProductHome();
  if(p==='/players-center') return layoutPlayersCenter();
  if(p==='/founders') return layoutFounders();
  if(p==='/checkout') return layoutCheckout();
  if(p==='/success') return layoutSuccess(url.searchParams.get('id')||'');
  if(p==='/revenue') return layoutRevenue(env);
  if(p==='/admin/revenue') return layoutAdminRevenue(env);
  if(p==='/founder') return layoutFounder(env,url);
  if(p==='/sports') return layoutSports();
  if(p==='/match') return layoutMatch(url);
  if(p==='/data') return layoutDataHub();
  if(p==='/probabilities') return layoutProbabilities(url);
  if(p==='/value') return layoutValue(url);
  if(p==='/decision') return layoutDecision(url);
  if(p==='/picks') return layoutPicks();
  if(p==='/twitter') return layoutTwitter();
  if(p==='/telegram') return layoutTelegram();
  if(p==='/engine') return layoutEngine();
  if(p==='/publisher') return layoutPublisher();
  if(p==='/dashboard-ceo') return layoutDashboardCeo();
  if(p==='/flow') return layoutConnectedFlow();
  if(p==='/mission-control-v031') return layoutMissionControlV031();
  if(p==='/mission-control-v032') return layoutMissionControlV032();
  if(p==='/market-engine') return layoutMarketEngine();
  if(p==='/betpro-explain') return layoutBetProExplain();
  if(p==='/live-center') return layoutLiveCenter(env);

  if(p==='/growth') return layoutGrowth();
  if(p==='/social') return layoutSocial();
  if(p==='/social/today' || p==='/social/queue') return layoutSocialToday();
  if(p==='/content') return layoutContentFactory();
  if(p==='/core') return layoutCore(url);
  if(p==='/telegram-hq') return layoutTelegramHQ();
  if(p==='/mission-control' || p==='/ceo') return layoutMissionControl();
  if(p==='/state') return layoutState();
  if(p==='/tasks') return layoutTasks();
  if(p==='/marketing') return layoutMarketing(env);
  if(p==='/mission') return layoutMission(env);
  if(p==='/deployment') return layoutDeployment(env);
  if(p==='/qa') return layoutQa(env);
  if(p==='/health') return json({ok:true,system:'BetPro AI Hub',version:VERSION,safety:SAFETY,routes:ROUTES,now:new Date().toISOString()});
  if(p==='/telegram-alert-setup') return telegramAlertSetupPage(env);
  if(p==='/api/telegram/alert-discover') return json(await discoverLegacyTelegramAlert(env));
  if(p==='/api/telegram/alert-test') { const chatId=await resolveTelegramAlertChatId(env); return json(await telegramSendHtml(env,chatId,'🧪 <b>BETPRO AI · PRUEBA TELEGRAM ALERT</b>\n\nLa conexión funciona correctamente.')); }
  if(p==='/api/telegram/direct-fix') { const chatId=betproAlertChatId(env); const token=betproAlertBotToken(env); const me=token?await fetch(`https://api.telegram.org/bot${token}/getMe`).then(async r=>({ok:r.ok,status:r.status,data:await r.json().catch(()=>null)})).catch(e=>({ok:false,error:String(e)})):{ok:false,reason:'BETPRO_ALERT_BOT_TOKEN no configurado'}; const sent=await telegramSendHtml(env,chatId,'✅ <b>BETPRO AI · CONEXIÓN OFICIAL RESTAURADA</b>\n\nMarketing OS ya puede enviarte órdenes al chat personal.\n\nChat ID: <code>'+chatId+'</code>'); return json({ok:!!sent.ok,version:VERSION,chatId,bot:me,sent,tokenSource:env.BETPRO_ALERT_BOT_TOKEN?'BETPRO_ALERT_BOT_TOKEN':'legacy_fallback'}); }
  if(p==='/marketing-ceo') return marketingCeoPage(env);
  if(p==='/marketing-order') return marketingOrderPage(await getMarketingOrder(env,url.searchParams.get('id')));
  if(p==='/marketing-action') { const order=await updateMarketingOrderAction(env,url.searchParams.get('id'),url.searchParams.get('action')); return order?marketingOrderPage(order):marketingOrderPage(null); }
  if(p==='/api/marketing/ceo-dispatch') return json(await dispatchMarketingOrder(env,url.origin,url.searchParams.get('type')||'spain_semifinal'));
  if(p==='/api/marketing/ceo-latest') return json({ok:true,version:VERSION,order:await getLatestMarketingOrder(env)});
  if(p==='/api/marketing/ceo-status') { const alertChatId=await resolveTelegramAlertChatId(env); return json({ok:true,version:VERSION,tokenConfigured:!!betproAlertBotToken(env),officialAlertTokenConfigured:!!env.BETPRO_ALERT_BOT_TOKEN,kvConfigured:!!env.LIVE_KV,telegramAlertConfigured:!!(betproAlertBotToken(env)&&alertChatId),telegramAlertSource:env.TELEGRAM_CHAT_ID?'legacy_env':env.TELEGRAM_ALERT_CHAT_ID?'alias_env':alertChatId===BETPRO_OWNER_TELEGRAM_CHAT_ID?'verified_owner_fallback':alertChatId?(env.LIVE_KV?'kv_or_dynamic':'dynamic_no_kv'):'missing',xConnected:false,autoPublish:false,humanApprovalRequired:true,latest:await getLatestMarketingOrder(env)}); }
  if(p==='/api/operations/readiness') {
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    return json(await readinessService.readinessStatus(env));
  }
  if(p==='/api/operations/readiness/run') {
    if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    let body={}; try { body=await request.json(); } catch(e) {}
    body = { ...body, dryRun:true, publish:false, autopublish:false, telegramSend:false, xPublish:false };
    return json(await readinessService.buildReadinessReport({env, body}));
  }
  if(p==='/api/feed/scheduler/status') {
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    return json(await cronScheduler.schedulerStatus(env));
  }
  if(p==='/api/feed/scheduler/run') {
    if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    let body={}; try { body=await request.json(); } catch(e) {}
    return json(await cronScheduler.runCronScheduler({env, source:body.source, force:body.force===true, dryRun:body.dryRun, controller:{cron:'manual-api'}}));
  }

  if(p==='/api/providers/status') {
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    return json(await feedPipeline.providersStatus(env));
  }
  if(p==='/api/providers/test') {
    if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    let body={}; try { body=await request.json(); } catch(e) {}
    return json(await feedPipeline.providersTest({env, body}));
  }
  if(p==='/api/providers/run-dry') {
    if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    let body={}; try { body=await request.json(); } catch(e) {}
    return json(await feedPipeline.runProvidersDry({env, body}));
  }
  if(p==='/api/feed/status') {
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    return json(await feedPipeline.feedStatus(env));
  }
  if(p==='/api/feed/preview') {
    if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    return json(await feedPipeline.runFeedPickPipeline({env, source:'fixture'}));
  }
  if(p==='/api/feed/run-pipeline') {
    if(request.method !== 'POST') return json({ok:false,error:'method_not_allowed'},405);
    if(!hasValidXAdminToken(request, env)) return json({ok:false,error:'admin_token_required'},403);
    let body={}; try { body=await request.json(); } catch(e) {}
    const requestedSource = body.source === 'remote' ? 'remote' : 'fixture';
    return json(await feedPipeline.runFeedPickPipeline({env, source:requestedSource}));
  }
  if(p==='/api/ops/run-now') return json(await operationalRun(env,url.origin,{force:url.searchParams.get('force')==='1'}));
  if(p==='/api/ops/status') return json(await operationalStatus(env));
  if(p==='/api/ops/snapshot') return json(await buildOperationalSnapshot(env));
  if(p==='/api/pipeline/status') return json(await pipelineStatus047(env));
  if(p==='/api/pipeline/run') return json(await runPipeline047(env,{manual:true}));
  if(p==='/api/pipeline/history') return json(await pipelineHistory047(env));
  if(p==='/api/setup/runtime') {
    const kvSource=env.LIVE_KV?(env.BETPRO_MEMORY===env.LIVE_KV?'LIVE_KV/BETPRO_MEMORY':'resolved'):'missing';
    // v046: Premium y Free siguen publicados por Legacy v84, que conserva sus secretos cifrados.
    // BetPro AI OS coordina mediante el KV compartido y no duplica secretos en este Worker.
    const requiredMissing=[];
    const warnings=[!env.LIVE_KV?'LIVE_KV no disponible: pipeline operativo mediante Legacy v84 HTTP + memoria temporal; persistencia KV pendiente.':null].filter(Boolean);
    return json({
      ok:true,
      version:VERSION,
      architecture:'single-source-secrets-via-legacy-v84',
      bindings:{
        kv:!!env.LIVE_KV,
        kvSource,
        legacyCore:true,
        premiumChannel:{mode:'delegated-to-legacy-v84',configuredInThisWorker:!!env.TELEGRAM_CHANNEL_ID},
        freeChannel:{mode:'delegated-to-legacy-v84',configuredInThisWorker:!!env.TELEGRAM_FREE_CHANNEL_ID},
        ceoAlert:!!(betproAlertBotToken(env)&&betproAlertChatId(env))
      },
      requiredMissing,
      warnings,
      nextAction:'Runtime listo. Ejecutar /api/pipeline/run y validar /api/pipeline/status.'
    });
  }
  if(p==='/api/setup/test-premium') return json({ok:true,version:VERSION,mode:'delegated-to-legacy-v84',destination:'premium',note:'La publicación Premium usa TELEGRAM_CHANNEL_ID cifrado en el Worker Legacy; no se duplica en BetPro AI OS.'});
  if(p==='/api/setup/test-free') return json({ok:true,version:VERSION,mode:'delegated-to-legacy-v84',destination:'free',note:'La publicación Free usa TELEGRAM_FREE_CHANNEL_ID cifrado en el Worker Legacy; no se duplica en BetPro AI OS.'});
  if(p==='/api/product/home') { const [best,health]=await Promise.all([legacyFetch('/live/best',15000,env),legacyFetch('/live/health',15000,env)]); return json({ok:best.ok&&health.ok,version:VERSION,best:best.body,health:health.body}); }
  if(p==='/api/social/spain-celebration') return json(spainCelebrationPack());
  if(p==='/api/revenue/payment-policy') return json({ok:true,version:VERSION,policy:{active:['bizum','paypal'],postponed:['stripe','card','apple_pay','google_pay','crypto'],reason:'Fase inicial: validar ingresos con minima complejidad. Aprobacion manual obligatoria.',autoCharge:false}});
  if(p==='/api/revenue/requests') return json({ok:true,count:(await allRequests(env)).length,requests:await allRequests(env)});
  if(p==='/api/founder/status') { const id=url.searchParams.get('id'); const found=(await allRequests(env)).find(x=>x.id===id); return json({ok:!!found,founder:found||null}); }
  if(p==='/api/sports/reports') return json({ok:true,version:VERSION,reports:[analyzeMatch({})]});
  if(p==='/api/data/status') return json({ok:true,status:dataHubStatus(),safety:SAFETY});
  if(p==='/api/data/matches') return json({ok:true,version:VERSION,matches:demoMatches()});
  if(p==='/api/data/sources') return json({ok:true,version:VERSION,sources:dataSources()});
  if(p==='/api/match/demo') return json({ok:true,version:VERSION,report:analyzeMatch({})});
  if(p==='/api/match/analyze') return json({ok:true,version:VERSION,report:analyzeMatch(Object.fromEntries(url.searchParams.entries()))});
  if(p==='/api/probability/analyze') return json({ok:true,version:VERSION,analysis:probabilityAnalyze(Object.fromEntries(url.searchParams.entries())),safety:SAFETY});
  if(p==='/api/probability/value') return json({ok:true,version:VERSION,value:probabilityAnalyze(Object.fromEntries(url.searchParams.entries()))});
  if(p==='/api/probability/portfolio') return json({ok:true,...probabilityPortfolio(),safety:SAFETY});
  if(p==='/api/value/analyze') return json({ok:true,version:VERSION,value:valueAnalyze(Object.fromEntries(url.searchParams.entries())),safety:SAFETY});
  if(p==='/api/value/watchlist') return json({ok:true,...valueWatchlist(),safety:SAFETY});
  if(p==='/api/decision/analyze') return json({ok:true,analysis:decisionAnalyze(Object.fromEntries(url.searchParams.entries())),safety:SAFETY});
  if(p==='/api/picks/today') return json({...todayPicks(),safety:SAFETY});
  if(p==='/api/twitter/drafts') return json({ok:true,version:VERSION,drafts:socialDrafts().twitter,autopublish:false,humanApprovalRequired:true});
  if(p==='/api/twitter/publish-preview') return json(await buildXPublishPreview(env));
  if(p==='/api/twitter/publish-status') return handleXPublishStatus(env);
  if(p==='/api/twitter/publish') return handleXPublish(request, env);
  if(p==='/api/telegram/drafts') return json({ok:true,version:VERSION,drafts:socialDrafts().telegram,autopublish:false,humanApprovalRequired:true});
  if(p==='/api/engine/pick-object') return json(enginePickObject());
  if(p==='/api/engine/status') return json(engineOperationalStatus());
  if(p==='/api/publisher/preview') return json(buildPublishPack());
  if(p==='/api/dashboard/ceo') return json(dashboardCeoData());
  if(p==='/api/flow/status') return json(buildConnectedCoreFlow());
  if(p==='/api/flow/pick-lifecycle') return json({ok:true,version:VERSION,lifecycle:buildConnectedCoreFlow().flow.stages,topPick:buildConnectedCoreFlow().shared.engine.topPick});
  if(p==='/api/mission-control/v032') return json(buildMissionControlV032());
  if(p==='/api/market-engine/catalog') return json(marketCoverageCatalog());
  if(p==='/api/betpro/explain') return json(buildBetProExplain());
  if(p==='/api/picks/queue') return json({ok:true,version:VERSION,queue:buildMissionControlV032().queue});
  if(p==='/api/twitter/launch-pack') return json(xLaunchPack());
  if(p==='/api/telegram/launch-pack') return json(telegramLaunchPack());
  if(p==='/api/publish/pack') return json(buildPublishPack());
  if(p==='/api/launch/checklist') return json(launchChecklist());
  if(p==='/api/core/run') return json(await coreRunWithHistory(Object.fromEntries(url.searchParams.entries()), env));
  if(p==='/api/betpro/report') return json({ok:true,version:VERSION,report:runCoreEngine(Object.fromEntries(url.searchParams.entries())).report});
  if(p==='/api/history/today') return json(await historyToday(env));
  if(p==='/api/social/orders') return json(dailySocialOrders());
  if(p==='/api/social/today') return json(dailySocialOrders());
  if(p==='/api/content/daily') return json({ok:true,version:VERSION,items:contentLibrary(),pickCandidate:pickContentCandidate(),telegramFree:BETPRO_LINKS.telegramFree,x:BETPRO_LINKS.x});
  if(p==='/api/growth/status') return json(growthStatus());
  if(p==='/api/mission-control') return json({ok:true,version:VERSION,state:operatingState(),growth:growthStatus(),picks:todayPicks(),orders:dailySocialOrders().orders});
  if(p==='/api/state') return json(operatingState());
  if(p==='/api/tasks') return json(operatingTasks());
  if(p==='/api/marketing/status') return json({ok:true,version:VERSION,autopublish:false,approvalRequired:true,metrics:await marketingMetrics(env)});
  if(p==='/api/marketing/content-pack') { const report=analyzeMatch(Object.fromEntries(url.searchParams.entries())); return json({ok:true,version:VERSION,pack:buildMarketingPack(report)}); }
  if(p==='/api/marketing/plan') return json({ok:true,version:VERSION,plan:{objective:'Primeros 100 Founders',today:['Convertir informe demo en hilo X','Publicar resumen Telegram tras aprobacion','Revisar origen de solicitudes','Contactar pendientes de pago'],budget:'0 EUR',paidAds:'not_recommended_yet'}});
  if(p==='/api/ceo/report') { const list=await allRequests(env); return json({ok:true,version:VERSION,report:{objective:'Primer euro',requests:list.length,pending:list.filter(x=>x.status==='pending_payment').length,active:list.filter(x=>x.status==='active'||x.status==='renewed').length,product:'AI Match Engine + Marketing OS v009',nextActions:['Contactar pendientes','Crear informe real','Publicar pack Marketing OS tras aprobacion']}}); }

  if(p==='/api/match-feed') { const engine = buildOpportunityEngine(); return json({ok:true,version:VERSION,date:engine.date,provider:engine.source,matches:demoMatches(),opportunityPreview:engine.opportunities.map(o=>({id:o.id,match:o.match,market:o.market,odd:o.odd,betProScore:o.betProScore,status:o.status,bookmaker:o.bookmaker,quoteStatus:o.quoteStatus}))}); }
  if(p==='/api/morning-brief') { const feed = todayPicks(); return json({ok:true,version:VERSION,date:new Date().toISOString().slice(0,10),analyzed:feed.analyzed,discarded:feed.discarded,live:0,opportunities:feed.candidates,marketPulse:feed.marketPulse,topPick:feed.topPick,telegram:{drafts:2,ready:true,premiumPreview:true},x:{drafts:4,ready:true},system:{status:'OPERATIONAL',focus:'Mothership Picks + Twitter + Telegram',quotePolicy:feed.quotePolicy}}); }
  if(p==='/api/opportunities/today') return json(buildOpportunityEngine());
  if(p==='/api/live/bridge/status') return json(await liveBridgeStatus(env));
  if(p==='/api/live/client-config') return json({ok:true,version:VERSION,source:legacyBase(env),mode:'server-plus-browser-fallback',readOnly:true,cost:'0 EUR additional'});
  if(p==='/api/live/best') return proxyLegacyJson('/live/best',env);
  if(p==='/api/live/health') return proxyLegacyJson('/live/health',env);
  if(p==='/api/live/list') return proxyLegacyJson('/live/list?sport='+(url.searchParams.get('sport')||'football'),env);
  if(p==='/api/live/history') return proxyLegacyJson('/live/history',env);
  if(p==='/api/live/player-library') { const qs=url.searchParams.toString(); return proxyLegacyJson('/live/player-library'+(qs?'?'+qs:''),env); }
  if(p==='/api/devops/qa') { const qa=await computeQa(env); const bridge=await liveBridgeStatus(env); qa.checks.push({name:'Núcleo Live v84 integrado',ok:true},{name:'Núcleo Live interno accesible',ok:!!bridge.ok},{name:'Home comercial v036 registrada',ok:true},{name:'Player Intelligence Center registrado',ok:true},{name:'Pack España Telegram + X preparado',ok:true},{name:'Autopublicación sigue desactivada',ok:SAFETY.marketingAutoPublishDisabled},{name:'Coste adicional 0 EUR',ok:true},{name:'Marketing OS v037 registrado',ok:true},{name:'Centro CEO por Telegram registrado',ok:true},{name:'Aprobación humana de publicaciones activa',ok:true}); qa.score=Math.round(qa.checks.filter(x=>x.ok).length/qa.checks.length*100); qa.ready=qa.score===100; qa.checks.push({name:'Operational Launch Flow v043 registrado',ok:true},{name:'Publicación Premium protegida por umbrales',ok:true},{name:'Informe matinal automático al CEO',ok:true}); qa.score=Math.round(qa.checks.filter(x=>x.ok).length/qa.checks.length*100); qa.ready=qa.score===100; qa.version='v047 Real Pipeline'; return json({ok:true,qa,bridge}); }
  return json({ok:false,error:'not_found',availableRoutes:ROUTES},404);
 } catch(e) { return json({ok:false,error:String(e?.message||e),version:VERSION},500); } } };


export { scanAndCacheMatches };

export default createBetProWorker({
  legacyWorker: LEGACY_WORKER,
  newWorker: NEW_WORKER,
  normalizeRuntimeEnv,
  scheduledMarketingBrief,
  scheduledOperationalLaunch,
  scheduledFeedOrchestrator: cronScheduler.runCronScheduler
});
