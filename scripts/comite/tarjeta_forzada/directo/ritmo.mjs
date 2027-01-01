// ¿Cada cuánto se puede consultar? Sube el ritmo por escalones de 60 s y PARA a la primera respuesta 429/403. Uso: ritmo.mjs
const S = 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard'; let malo = 0;
for (const ps of [0.2, 0.5, 1, 2, 4]) {
  const n = Math.max(6, Math.round(ps * 60)), P = []; let ok = 0, ms = 0;
  for (let i = 0; i < n && !malo; i++) { P.push((async () => { const t = Date.now(); try { const r = await fetch(S, { headers: { 'user-agent': 'research-client/1.0' } }); await r.arrayBuffer(); if (r.status === 429 || r.status === 403) malo = r.status; ok += r.ok; ms += Date.now() - t; } catch {} })()); await new Promise((r) => setTimeout(r, 1000 / ps)); }
  await Promise.all(P); console.log(`${ps}/s: ${ok}/${P.length} bien, ${Math.round(ms / P.length)} ms`); if (malo) { console.log('BLOQUEO', malo); break; }
}
