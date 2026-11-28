// Descarga de wikitext en lote desde cualquier Wikipedia (en, nl, de, ...).
// Igual que wikitextMany de biblioteca.mjs pero con el idioma como parámetro.
const UA = 'LeagueTablesResearch/1.0 (non-commercial research script; low request rate)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Hasta 50 páginas por petición. Devuelve Map(títuloPedido -> {title, text}). */
export async function wikitextManyLang(lang, titles, fetchImpl = globalThis.fetch) {
  const api = `https://${lang}.wikipedia.org/w/api.php`;
  const out = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const chunk = titles.slice(i, i + 50);
    const url = `${api}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(chunk.join('|'))}`;
    let data = null;
    for (let attempt = 0; attempt < 8 && !data; attempt++) {
      const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429) { await sleep((Number(res.headers.get('retry-after')) || 30) * 1000 + 2000); continue; }
      data = await res.json().catch(() => null);
      if (!data) await sleep(5000);
    }
    if (data?.query) {
      const alias = new Map();
      for (const n of data.query.normalized || []) alias.set(n.from, n.to);
      for (const r of data.query.redirects || []) alias.set(r.from, r.to);
      const byTitle = new Map((data.query.pages || []).filter((p) => !p.missing && p.revisions)
        .map((p) => [p.title, p.revisions[0].slots.main.content]));
      for (const t of chunk) {
        let final = t; for (let k = 0; k < 3 && alias.has(final); k++) final = alias.get(final);
        if (byTitle.has(final)) out.set(t, { title: final, text: byTitle.get(final) });
      }
    }
    if (i + 50 < titles.length) await sleep(3000);
  }
  return out;
}
