// Panel web del radar: tres pestañas (Live goles, Arbitraje, Registro). Sin JavaScript externo.
import { html } from './telegram.mjs';

const pct = (x) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(1)} %`);

function summaryBox(title, s) {
  return `<div class="box"><h3>${title}</h3><p class="big">${pct(s.pct)}</p>
  <p>${s.ganadas}/${s.n} acertadas · ${s.pendientes} pendientes</p>
  <p class="${s.beneficio >= 0 ? 'good' : 'bad'}">Beneficio: ${s.beneficio.toFixed(2)} €</p></div>`;
}

export function renderDashboard({ live, ledger, config }) {
  const g = live.goles.map((c) => `<tr class="${c.nivel === 'AVISO' ? 'hot' : ''}"><td>${html(c.partido)}<br><small>${html(c.liga)}</small></td>
    <td>${html(c.mercado)}</td><td>${Math.round(c.minuto)}'</td><td>${c.goles}</td><td>@${c.cuota.toFixed(2)}</td>
    <td>${pct(c.prob)}</td><td>${c.nivel || ''}</td></tr>`).join('') || '<tr><td colspan="7">Sin partidos con datos ahora mismo.</td></tr>';
  const a = live.arbitrajes.map((x) => `<tr><td>${html(x.partido)}<br><small>${html(x.liga)}</small></td><td>${html(x.mercado)}</td>
    <td>${html(x.type)}</td><td>${x.legs.map((l) => `${html(l.nombre)} @${l.price.toFixed(2)}: ${l.stake.toFixed(2)} €`).join('<br>')}</td>
    <td class="good">${x.profit.toFixed(2)} € (${(x.pct * 100).toFixed(2)} %)</td></tr>`).join('') || '<tr><td colspan="5">Ningún arbitraje ahora mismo.</td></tr>';
  const reg = ledger.rows.slice(-80).reverse().map((r) => `<tr><td>${html(r.fecha_hora.slice(5, 16).replace('T', ' '))}</td><td>${html(r.tipo)}</td>
    <td>${html(r.partido)}</td><td>${html(r.mercado)}</td><td>${html(r.cuota)}</td><td>${html(r.prob_modelo)}</td>
    <td class="${r.resultado === 'ganada' ? 'good' : r.resultado === 'perdida' ? 'bad' : ''}">${html(r.resultado)}</td><td>${html(r.beneficio)}</td></tr>`).join('');
  const tok = config.dashboardToken ? `?t=${encodeURIComponent(config.dashboardToken)}` : '';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="60"><title>Radar BetPro</title><style>
:root{--bg:#eef2f1;--panel:#fff;--ink:#12201c;--muted:#5b6b66;--line:#d3ddda;--acc:#0f6b55;--good:#137a3f;--bad:#b42318;--hot:#fff4d6}
@media (prefers-color-scheme:dark){:root{--bg:#0e1513;--panel:#16201d;--ink:#e4eeea;--muted:#93a59f;--line:#2a3833;--acc:#3fbf98;--good:#4ccb7f;--bad:#ff7b6e;--hot:#3a3216}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.4 system-ui,sans-serif;padding:16px}
h1{margin:0 0 4px;font-size:1.5rem}.muted{color:var(--muted);font-size:.85rem}
.tabs{display:flex;gap:6px;margin:14px 0}.tabs a{padding:9px 14px;border-radius:8px;background:var(--panel);color:var(--ink);text-decoration:none;border:1px solid var(--line);font-weight:600}
.tabs a:target,.tabs a:hover{border-color:var(--acc)}section[hidden]{display:none}.tabs a.on{border-color:var(--acc);color:var(--acc)}
.box{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 14px;flex:1;min-width:150px}.big{font-size:1.8rem;margin:4px 0;font-variant-numeric:tabular-nums}
.row{display:flex;gap:10px;flex-wrap:wrap}.scroll{overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:10px;margin-top:10px}
table{border-collapse:collapse;width:100%;font-size:.88rem}td,th{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{color:var(--muted);font-size:.72rem;text-transform:uppercase}.good{color:var(--good)}.bad{color:var(--bad)}tr.hot{background:var(--hot)}small{color:var(--muted)}
</style></head><body>
<h1>Radar BetPro</h1>
<p class="muted">Último ciclo: ${html(live.lastCycle || 'aún no')} · ${live.events} partidos con mercados de gol · ${live.markets} mercados leídos
${live.lastError ? `<br><b class="bad">Error: ${html(live.lastError)}</b>` : ''}<br>Biblioteca: ${live.bibliotecaLigas} ligas · Estadísticas en directo (opción B): ${live.opcionB ? 'activadas' : 'desactivadas'}</p>
<div class="row">${summaryBox('⚽ Live goles (avisos)', ledger.summary('GOLES'))}${summaryBox('🧪 Sombra (solo registro)', ledger.summary('SOMBRA'))}${live.opcionB ? summaryBox('🔥 Ritmo (sin Betfair)', ledger.summary('RITMO')) : ''}</div>
<nav class="tabs"><a href="${tok}#goles">⚽ Live goles</a><a href="${tok}#arbitraje">💱 Arbitraje</a><a href="${tok}#registro">📒 Registro</a></nav>
<section id="goles"><p class="muted">Avisa si la cuota está entre ${config.goles.minOdds} y ${config.goles.maxOdds} y la probabilidad es al menos ${pct(config.goles.minProb)}. Las filas en amarillo son avisos.</p>
<div class="scroll"><table><tr><th>Partido</th><th>Mercado</th><th>Min</th><th>Goles</th><th>Betfair</th><th>Prob.</th><th></th></tr>${g}</table></div></section>
<section id="arbitraje"><p class="muted">Arbitraje puro dentro de Betfair, con comisión del ${(config.betfair.commission * 100).toFixed(1)} % descontada. Importe de referencia: ${config.arbitraje.stakeTotal} €.</p>
<div class="scroll"><table><tr><th>Partido</th><th>Mercado</th><th>Tipo</th><th>Apuestas</th><th>Beneficio</th></tr>${a}</table></div></section>
<section id="registro"><p class="muted">Últimas 80 filas. <a href="/registro.csv${tok}">Descargar todo (CSV)</a></p>
<div class="scroll"><table><tr><th>Fecha</th><th>Tipo</th><th>Partido</th><th>Mercado</th><th>Cuota</th><th>Prob.</th><th>Resultado</th><th>€</th></tr>${reg}</table></div></section>
<script>
function show(){var h=(location.hash||'#goles').slice(1);['goles','arbitraje','registro'].forEach(function(id){document.getElementById(id).hidden=id!==h});
document.querySelectorAll('.tabs a').forEach(function(a){a.classList.toggle('on',a.getAttribute('href').endsWith('#'+h))})}
addEventListener('hashchange',show);show();
</script></body></html>`;
}
