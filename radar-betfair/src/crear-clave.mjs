// Crea (o recupera) la clave gratuita "DELAYED" de Betfair con usuario y contraseña,
// para no tener que usar la herramienta web de Betfair.
// Uso: BF_USER=... BF_PASS=... node src/crear-clave.mjs   -> imprime "OK <clave>" o "ERROR <motivo>"
const SSO = process.env.BETFAIR_SSO_URL || 'https://identitysso.betfair.es/api';
const ACCOUNT = process.env.BETFAIR_ACCOUNT_URL || 'https://api.betfair.com/exchange/account/json-rpc/v1';
const APP_NAME = 'radarbetpro';

async function login(appKey) {
  const r = await fetch(`${SSO}/login`, {
    method: 'POST',
    headers: { 'X-Application': appKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: process.env.BF_USER, password: process.env.BF_PASS }),
  });
  const d = await r.json().catch(() => ({}));
  if (d.status !== 'SUCCESS') throw new Error(`login:${d.error || d.status || r.status}`);
  return d.token;
}

async function account(token, method, params = {}) {
  const r = await fetch(ACCOUNT, {
    method: 'POST',
    headers: { 'X-Authentication': token, 'X-Application': APP_NAME, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: `AccountAPING/v1.0/${method}`, params, id: 1 }),
  });
  const d = await r.json().catch(() => ({}));
  if (d.error) throw new Error(`${method}:${JSON.stringify(d.error.data?.AccountAPINGException?.errorCode || d.error)}`);
  return d.result;
}

export function pickDelayedKey(apps) {
  for (const a of apps || []) for (const v of a.appVersions || []) if (v.delayData && v.applicationKey) return v.applicationKey;
  return null;
}

async function main() {
  const token = await login(process.env.BF_APP_KEY || APP_NAME);
  let key = pickDelayedKey(await account(token, 'getDeveloperAppKeys'));
  if (!key) {
    try { await account(token, 'createDeveloperAppKeys', { appName: APP_NAME }); } catch (e) { if (!/APP_KEY_CREATION_FAILED|DUPLICATE/.test(e.message)) throw e; }
    key = pickDelayedKey(await account(token, 'getDeveloperAppKeys'));
  }
  if (!key) throw new Error('sin_clave_delayed');
  await login(key); // comprueba que la clave nueva sirve para entrar
  return key;
}

if (process.argv[1] && process.argv[1].endsWith('crear-clave.mjs')) {
  main().then((k) => console.log(`OK ${k}`)).catch((e) => console.log(`ERROR ${e.message}`));
}
