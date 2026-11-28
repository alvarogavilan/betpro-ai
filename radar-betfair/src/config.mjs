// Configuración del radar. Todo sale de variables de entorno (archivo .env en el servidor).
const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const env = process.env;

export const config = {
  betfair: {
    appKey: env.BETFAIR_APP_KEY || '',
    username: env.BETFAIR_USERNAME || '',
    password: env.BETFAIR_PASSWORD || '',
    // Cuentas españolas: login en betfair.es, apuestas/datos en api.betfair.com
    ssoUrl: env.BETFAIR_SSO_URL || 'https://identitysso.betfair.es/api',
    apiUrl: env.BETFAIR_API_URL || 'https://api.betfair.com/exchange/betting/json-rpc/v1',
    webBase: env.BETFAIR_WEB_BASE || 'https://www.betfair.es/exchange/plus/football/market/',
    commission: num(env.BETFAIR_COMMISSION, 0.05),
  },
  telegram: {
    token: env.TELEGRAM_BOT_TOKEN || env.BETPRO_TELEGRAM_BOT_TOKEN || '',
    chatId: env.TELEGRAM_CHAT_ID || env.BETPRO_TELEGRAM_CHAT_ID || '',
    apiBase: env.TELEGRAM_API_BASE || 'https://api.telegram.org',
  },
  goles: {
    minOdds: num(env.GOLES_CUOTA_MIN, 1.50),
    maxOdds: num(env.GOLES_CUOTA_MAX, 1.90),
    minProb: num(env.GOLES_PROB_MIN, 0.75),      // "certeza muy alta" para avisar
    shadowProb: num(env.GOLES_PROB_SOMBRA, 0.62), // se registra sin avisar, para medir el modelo
    stake: num(env.GOLES_IMPORTE, 50),
    minRemaining1H: num(env.GOLES_MIN_RESTANTES_1T, 8),
    minRemainingFT: num(env.GOLES_MIN_RESTANTES_PARTIDO, 12),
  },
  arbitraje: {
    stakeTotal: num(env.ARB_IMPORTE_TOTAL, 100),
    minProfitPct: num(env.ARB_BENEFICIO_MIN, 0.005),
    prematchHours: num(env.ARB_HORAS_PREPARTIDO, 3),
  },
  // Opción B (estadísticas en directo). Vacío = desactivado.
  apiFootball: {
    key: env.API_FOOTBALL_KEY || '',
    base: env.API_FOOTBALL_URL || 'https://v3.football.api-sports.io',
    dailyBudget: num(env.API_FOOTBALL_PRESUPUESTO_DIARIO, 7000),
    statsPerCycle: num(env.API_FOOTBALL_ESTADISTICAS_POR_CICLO, 4),
    defaultLeagueGoals: num(env.GOLES_MEDIA_POR_DEFECTO, 2.9),
  },
  cycleSeconds: num(env.CICLO_SEGUNDOS, 60),
  dataDir: env.DATA_DIR || new URL('../data/', import.meta.url).pathname,
  port: num(env.PORT, 8080),
  dashboardToken: env.DASHBOARD_TOKEN || '',
  publicUrl: env.PUBLIC_URL || '',
  gitBackup: env.REGISTRO_GIT === '1',
};

export function missingConfig() {
  const m = [];
  if (!config.betfair.appKey) m.push('BETFAIR_APP_KEY');
  if (!config.betfair.username) m.push('BETFAIR_USERNAME');
  if (!config.betfair.password) m.push('BETFAIR_PASSWORD');
  if (!config.telegram.token) m.push('TELEGRAM_BOT_TOKEN');
  if (!config.telegram.chatId) m.push('TELEGRAM_CHAT_ID');
  return m;
}
