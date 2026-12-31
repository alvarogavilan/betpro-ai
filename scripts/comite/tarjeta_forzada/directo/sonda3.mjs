// Ficha y estadísticas de un jugador en ESPN (edad, puesto, minutos, amarillas por temporada). Uso: sonda3.mjs
const C = 'https://sports.core.api.espn.com/v2/sports/soccer', H = { headers: { 'user-agent': 'betpro-avisos/1.0' } };
const g = async (u, n = 500) => { const r = await fetch(u, H), t = await r.text(); console.log('\n', r.status, u.slice(45), t.length); if (n) console.log(t.slice(0, n)); try { return JSON.parse(t); } catch { return {}; } };
const id = '181355';                                                     // Djené
await g(`${C}/leagues/esp.1/seasons/2026/athletes/${id}`, 1500); await g(`${C}/athletes/${id}`, 300); await g(`${C}/athletes/${id}/statisticslog`, 1500); await g(`${C}/leagues/esp.1/athletes/${id}/statisticslog`, 1500);
for (const y of [2026, 2025, 2024]) for (const t of [1, 2]) { const j = await g(`${C}/leagues/esp.1/seasons/${y}/types/${t}/athletes/${id}/statistics`, 0); console.log(y, t, JSON.stringify((j.splits?.categories || []).flatMap((c) => c.stats).filter((s) => /yellow|red|minutes|appear|starts|foulsC|sub/i.test(s.name)).map((s) => [s.name, s.value]))); }
await g(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/esp.1/athletes/${id}/stats`, 1500); await g(`https://site.web.api.espn.com/apis/common/v3/sports/soccer/athletes/${id}/bio`, 800);
