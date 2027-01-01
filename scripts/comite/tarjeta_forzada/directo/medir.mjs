// RETRASO de ESPN: segundos entre la tarjeta/cambio (hora «wallclock» que trae el propio suceso) y su aparición en el resumen y en el marcador.
// Uso: medir.mjs <salida.jsonl> <minutos> [cada_s] [liga1,liga2…]   Para a la primera respuesta 429/403. Solo lee.
import fs from 'node:fs';
const [, , SAL, MIN, CADA = '5', LIGAS = ''] = process.argv, S = 'https://site.api.espn.com/apis/site/v2/sports/soccer', fin = Date.now() + MIN * 60e3, paso = CADA * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), W = (o) => { fs.appendFileSync(SAL, JSON.stringify(o) + '\n'); }, C = { n: 0, ms: 0, max: 0 }; let malo = null;
async function g(u) {
  const t = Date.now(), r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': 'research-client/1.0' }, signal: AbortSignal.timeout(15000) }), j = await r.json().catch(() => ({})), ms = Date.now() - t;
  C.n++; C.ms += ms; C.max = Math.max(C.max, ms); if (r.status === 429 || r.status === 403) malo = r.status; if (!r.ok) throw new Error(String(r.status)); return { j, t: Date.now() };
}
const vis = new Map(), act = new Map(); let lista = 0;
while (Date.now() < fin && !malo) {
  const ini = Date.now();
  try {
    const { j, t } = await g(`${S}/all/scoreboard`); const vivos = [];
    for (const e of j.events || []) {
      const c = e.competitions?.[0], st = c?.status || e.status; if (st?.type?.state !== 'in') { if (act.has(e.id)) { act.delete(e.id); W({ q: 'fin', ev: e.id, t }); } continue; }
      vivos.push(e); if (!act.has(e.id)) { act.set(e.id, e.name); W({ q: 'partido', ev: e.id, n: e.name, uid: e.uid, t }); }
      for (const d of c.details || []) { const q = d.yellowCard || d.redCard || /card/i.test(d.type?.text || '') ? 'tarjeta' : d.scoringPlay ? 'gol' : null; if (!q) continue; const k = `m|${e.id}|${q}|${d.clock?.displayValue}|${d.athletesInvolved?.[0]?.id}`; if (!vis.has(k)) { vis.set(k, t); if (lista) W({ q: 'marcador', que: q, ev: e.id, min: d.clock?.displayValue, a: d.athletesInvolved?.[0]?.id, t }); } }
    }
    const ver = LIGAS ? vivos.filter((e) => LIGAS.split(',').some((l) => e.uid.includes(`l:${l}~`))) : vivos;
    await Promise.all(ver.slice(0, 12).map(async (e) => {
      try {
        const { j: r, t: t2 } = await g(`${S}/all/summary?event=${e.id}`), pr = !vis.has('p|' + e.id); vis.set('p|' + e.id, t2);
        for (const k of r.keyEvents || []) { if (!/yellow|red card|substitution|goal|halftime|kickoff/i.test(k.type?.text || '')) continue; const id = `s|${e.id}|${k.id}`; if (vis.has(id)) continue; vis.set(id, t2); if (!pr) W({ q: 'resumen', que: k.type.text, ev: e.id, min: k.clock?.displayValue, a: k.participants?.[0]?.athlete?.id, wall: k.wallclock, t: t2, ret: k.wallclock ? Math.round((t2 - Date.parse(k.wallclock)) / 100) / 10 : null }); }
        for (const eq of r.rosters || []) for (const p of eq.roster || []) if (p.subbedOut === true || p.subbedOut?.didSub) { const id = `f|${e.id}|${p.athlete?.id}`; if (vis.has(id)) continue; vis.set(id, t2); if (!pr) W({ q: 'fuera', ev: e.id, a: p.athlete?.id, t: t2 }); }
      } catch (x) { W({ q: 'error', ev: e.id, e: x.message, t: Date.now() }); }
    })); lista = 1;
  } catch (x) { W({ q: 'error', e: x.message, t: Date.now() }); }
  await sleep(Math.max(0, paso - (Date.now() - ini)));
}
W({ q: 'total', consultas: C.n, msMedia: Math.round(C.ms / C.n), msMax: C.max, malo }); console.log('consultas', C.n, 'ms media', Math.round(C.ms / C.n), 'máx', C.max, 'bloqueo', malo);
