// Sonda: forma de los datos de ESPN y partidos de los próximos 4 días. Uso: sonda.mjs <carpeta>
import fs from 'node:fs';
const D = process.argv[2]; fs.mkdirSync(D, { recursive: true });
const S = 'https://site.api.espn.com/apis/site/v2/sports/soccer', ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
async function g(u, nom) {
  const t = Date.now(), r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'betpro-avisos/1.0' } }), x = await r.text();
  console.log(r.status, x.length, `${Date.now() - t}ms`, ['cache-control', 'age', 'x-cache', 'via', 'date'].map((h) => `${h}=${r.headers.get(h)}`).join(' '), u.slice(40));
  if (nom) fs.writeFileSync(`${D}/${nom}.json`, x); try { return JSON.parse(x); } catch { return {}; }
}
const a = Date.now(), L = [];
for (let k = 0; k < 5; k++) for (const e of (await g(`${S}/all/scoreboard?dates=${ymd(a + k * 864e5)}&limit=500`)).events || []) L.push([e.date, e.id, e.uid, e.name, e.status?.type?.state, e.season?.slug, e.links?.[0]?.href]);
fs.writeFileSync(`${D}/proximos.json`, JSON.stringify(L, null, 0).replace(/\],\[/g, '],\n['));
const T = await g(`${S}/esp.1/scoreboard?dates=20260801-20270601&limit=900`, 'esp_temporada'); console.log('temporada esp.1', T.events?.length, T.events?.filter((e) => e.status.type.completed).length, 'con detalles', T.events?.filter((e) => e.competitions[0].details?.length).length);
const C = await g(`${S}/uefa.champions/scoreboard?dates=20260701-20270601&limit=900`, 'cl_temporada'); console.log('CL', C.events?.length);
await g('https://site.api.espn.com/apis/v2/sports/soccer/esp.1/standings', 'esp_tabla');
const f = T.events?.filter((e) => e.status.type.completed).at(-1); if (f) await g(`${S}/esp.1/summary?event=${f.id}`, 'esp_resumen');
await g(`${S}/eng.1/scoreboard`, 'eng_hoy');
const v = L.find((x) => x[4] === 'in'); if (v) await g(`${S}/all/summary?event=${v[1]}`, 'vivo');
