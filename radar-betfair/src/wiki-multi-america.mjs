// Descarga de wikitexto desde cualquier Wikipedia (en/es/pt...), hasta 50 títulos por petición.
// Respeta los límites de Wikipedia: 3 s entre peticiones y el retry-after de los 429.
const UA = 'LeagueTablesResearch/1.0 (non-commercial research script; low request rate)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const apiFor = (lang) => `https://${lang}.wikipedia.org/w/api.php`;
export const pageUrl = (lang, title) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

/** Map(título pedido -> {title, text}) con los títulos que existen (sigue redirecciones). */
export async function wikitextManyLang(lang, titles, fetchImpl = globalThis.fetch, { pause = 3000, retryPad = 2000 } = {}) {
  const out = new Map();
  const list = [...new Set(titles)];
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50);
    const url = `${apiFor(lang)}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(chunk.join('|'))}`;
    let data = null;
    for (let attempt = 0; attempt < 8 && !data; attempt++) {
      const res = await fetchImpl(url, { headers: { 'User-Agent': UA } });
      if (res.status === 429 || res.status >= 500) {
        const ra = res.headers.get('retry-after');
        const wait = ra !== null && ra !== '' && Number.isFinite(Number(ra)) ? Number(ra) : 30;
        await sleep(wait * 1000 + retryPad);
        continue;
      }
      data = await res.json().catch(() => null);
      if (!data) break;
    }
    if (data?.query) {
      const alias = new Map();
      for (const n of data.query.normalized || []) alias.set(n.from, n.to);
      for (const r of data.query.redirects || []) alias.set(r.from, r.to);
      const byTitle = new Map((data.query.pages || []).filter((p) => !p.missing && p.revisions)
        .map((p) => [p.title, p.revisions[0].slots.main.content]));
      for (const t of chunk) {
        let final = t;
        for (let k = 0; k < 4 && alias.has(final); k++) final = alias.get(final);
        if (byTitle.has(final)) out.set(t, { title: final, text: byTitle.get(final) });
      }
    }
    if (i + 50 < list.length) await sleep(pause);
  }
  return out;
}
