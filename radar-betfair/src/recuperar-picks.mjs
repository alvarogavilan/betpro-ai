#!/usr/bin/env node
// Recupera en el libro avisos del directo que llegaron a Telegram pero no se guardaron (fallo de subida del 04/12/2026).
// Busca el partido en ESPN, lo liquida SIN volver a mandar el resultado (ya se mandó) y marca el resumen de ese día
// para que se reenvíe corregido.
// Uso: node src/recuperar-picks.mjs <dir registro> '<json: [{liga, local, visitante, gl, gv, minuto, cuota, enviado}]>'
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { anotar, deDirecto, leer, guardar, sincronizar, diaMadrid } from './registro.mjs';
import { resultado, parecido } from './liquidador.mjs';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');

export async function recuperar(dir, lista, { fetchFn = globalThis.fetch, log = console.log } = {}) {
  const dias = new Set(); let n = 0;
  for (const x of lista) {
    let ev = null;
    try {
      const js = await (await fetchFn(`${ESPN}/${x.liga}/scoreboard?dates=${ymd(x.enviado)}`, { headers: { accept: 'application/json' } })).json();
      ev = (js.events || []).find((e) => { const c = e.competitions?.[0]?.competitors || [], h = c.find((k) => k.homeAway === 'home'), a = c.find((k) => k.homeAway === 'away');
        return h && a && parecido(x.local, h.team?.displayName) >= 0.5 && parecido(x.visitante, a.team?.displayName) >= 0.5; });
    } catch (e) { log(`${x.local}: ${e.message}`); }
    if (!ev) { log(`no encontrado en ESPN: ${x.liga} ${x.local} – ${x.visitante}`); continue; }
    const r = deDirecto({ liga: x.liga, id: ev.id, local: x.local, visitante: x.visitante, gl: x.gl, gv: x.gv, minuto: x.minuto }, x.cuota, undefined, new Date(x.enviado));
    r.importe = x.importe ?? 100; r.recuperado = true;
    anotar(dir, [r]);
    const rec = leer(dir).find((y) => y.id === r.id);
    if (rec && rec.estado === 'pendiente') {
      const res = await resultado(rec, fetchFn).catch(() => null);
      if (res) Object.assign(rec, res, { liquidado: new Date().toISOString(), avisado: 'ya enviado en su momento' });
      guardar(rec);
    }
    log(`recuperado: ${r.partido} → ${rec?.estado} ${rec?.marcador || ''}`); n++; dias.add(diaMadrid(r.enviado));
  }
  for (const d of dias) {   // el resumen de ese día se vuelve a mandar, corregido
    const f = path.join(dir, 'resumenes', `${d}.json`);
    if (fs.existsSync(f)) { fs.rmSync(f); fs.writeFileSync(path.join(dir, 'resumenes', `${d}.corregir`), '1\n'); }
  }
  if (n) sincronizar(dir, `Recuperados ${n} avisos del directo que no se guardaron`);
  return n;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  recuperar(process.argv[2] || 'registro', JSON.parse(process.argv[3] || '[]')).then((n) => console.log(`${n} recuperados`)).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
