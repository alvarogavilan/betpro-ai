const S = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
for (const q of ['dates=20260801-20270601', 'dates=20260801-20270601&limit=500', 'dates=2026', 'dates=202610', 'dates=202610&limit=500', 'dates=20261001-20261031', 'dates=20261001-20261031&limit=300', 'dates=20260801-20261231&limit=400', 'dates=20261220-20270131&limit=300']) {
  const r = await fetch(`${S}/esp.1/scoreboard?${q}`, { headers: { 'user-agent': 'betpro-avisos/1.0' } }), j = await r.json().catch(() => ({})), E = j.events || []; console.log(r.status, q, E.length, E[0]?.date, E.at(-1)?.date, JSON.stringify(E.find((e) => e.competitions[0].details?.some((d) => d.yellowCard))?.competitions[0].details?.find((d) => d.yellowCard))?.slice(0, 700));
}
