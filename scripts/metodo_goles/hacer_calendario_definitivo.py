"""Genera calendario_definitivo.html (calendario verde/rojo) a partir de resultados_definitivo.json."""
import json
R = json.load(open("resultados_definitivo.json", encoding="utf-8"))
AF = json.load(open("resultados_afinado.json", encoding="utf-8"))
SIT = json.load(open("../busqueda/resultados_situaciones.json", encoding="utf-8"))["general"]
def celda(m, g):
    x = SIT.get(f"{m}|{g}")
    if not x or x["n"] < 300: return "<td>—</td>"
    return f'<td>{x["pct"]:.0f} %<br><small class="sub">≥ {x["cuota_justa"]*1.05:.2f}</small></td>'
filas_sit = "".join(f"<tr><td>min {m}</td>" + "".join(celda(m, g) for g in range(4)) + "</tr>" for m in (10, 12, 14, 16, 18, 20, 22, 25, 28, 30, 33, 35))
def _c(x): return "pos" if (x or 0) >= 0 else "neg"
filas_af = "".join(f'<tr><td>{f["nombre"]}</td><td>{f["h2"]["apuestas"]}</td><td>{f["h2"]["acierto"]} %</td><td class="{_c(f["h2"]["roi"])}">{f["h2"]["roi"]:+} %</td><td>{f["t"]["apuestas"]}</td><td>{f["t"]["acierto"]} %</td><td class="{_c(f["t"]["roi"])}">{f["t"]["roi"]:+} %</td></tr>' for f in AF["filas"])
base = open("calendario_ficticias.html", encoding="utf-8").read()
css = base[:base.index('<div class="w">')].replace("<title>Ficticias gol 1ª parte</title>", "<title>Ficticias gol 1ª parte</title>")
css = css.replace("</style>", """.tabla{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;overflow-x:auto}
.tabla table{border-collapse:collapse;width:100%;font-size:.85rem;font-variant-numeric:tabular-nums}
.tabla th,.tabla td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:right}.tabla th:first-child,.tabla td:first-child{text-align:left}
.tabla th{font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:var(--mut)}
.ver{border-left:4px solid var(--loss)}
</style>""")
S = int(R["apuesta"])
D = {k: R[k] for k in ("prudente", "liga")}
for k in D: D[k]["stake"] = S
SEL = json.load(open("../busqueda/resultados_selectivo.json", encoding="utf-8"))["empate|0.0|4"]
dd = SEL["d"]; t = SEL["total"]; am = {}
for k, v in dd.items(): am[k[:7]] = am.get(k[:7], 0) + v[0]
D["empate"] = dict(t, stake=100, d=dd, apuestasMes=am, anio2026=dict(beneficio=SEL["a2026"]["beneficio"], apuestas=SEL["a2026"]["apuestas"]), ligas={})
body = f"""<div class="w">
<div style="display:grid;gap:8px">
<h1>Apuestas ficticias · calendario</h1>
<p>Prueba definitiva de la regla de los avisos, a ciegas, del 1 de julio de 2025 al 30 de noviembre de 2026, con las 244 ligas de la biblioteca. Cada partido se juzga solo con lo que se sabía antes de jugarse. Regla: 0-0 en el minuto 12, probabilidad del método ≥ 66 % y liga apta (≥ 74 % de partidos con gol antes del descanso). Se espera a que la cuota llegue a 1.50 y se apuesta solo si sigue 0-0. {S} € por apuesta, cobrando 1.50 exactos.</p>
</div>
<div class="nota ver"><h2>Veredicto</h2><p id="veredicto"></p></div>
<div class="tabs" id="tabs" role="group" aria-label="Supuesto de cuota"></div>
<div class="nota" id="nota"></div>
<div class="kpis" id="kpis"></div>
<div class="curva"><div class="mh"><h2>Beneficio acumulado</h2><small class="sub" id="fin"></small></div><div id="svg"></div></div>
<div class="ley"><span><em style="background:var(--win)"></em>día muy bueno</span><span><em style="background:var(--win2)"></em>día ganado</span><span><em style="background:var(--loss2)"></em>día perdido</span><span><em style="background:var(--loss)"></em>día muy malo</span><span><em style="background:var(--zero)"></em>sin apuestas</span></div>
<div class="meses" id="meses"></div>
<div class="tabla"><div class="mh"><h2>En directo: ¿habrá otro gol antes del descanso?</h2></div><p class="sub" style="margin:6px 0 10px">207.000 partidos de 244 ligas. Arriba, cuántas veces hubo otro gol antes del descanso; abajo, la cuota mínima para entrar (5 % por encima de la justa). Si Bet365 paga menos, no hay valor. Ejemplo: 2 goles en el minuto 14 → 62 % → solo si paga 1.68 o más.</p><table><thead><tr><th>Minuto</th><th>0 goles</th><th>1 gol</th><th>2 goles</th><th>3 goles</th></tr></thead><tbody>{filas_sit}</tbody></table><p class="sub" style="margin-top:10px">Un 2-1 temprano sube la probabilidad de otro gol solo unos 5 puntos, y la cuota de antes del partido ya lo tenía casi todo en cuenta. Donde más se nota es con 2 goles hacia el minuto 20-25: 2,5-3,6 puntos más de lo que decía esa cuota.</p></div>
<div class="tabla"><div class="mh"><h2>Búsqueda exhaustiva: qué funciona y qué no</h2></div><p class="sub" style="margin:6px 0 10px">55.968 partidos de 22 ligas europeas (2019-2026) con las cuotas reales de Bet365. Todo se elige con datos anteriores y se comprueba a ciegas en 2026. Rentab. = ganancia por cada 100 € apostados.</p><table><thead><tr><th>Idea</th><th>Apuestas</th><th>Rentab. total</th><th>2026</th><th>¿Sirve?</th></tr></thead><tbody>
<tr><td>Gol 1ª parte, entrar a 1.50 (regla de los avisos)</td><td>2.837</td><td class="neg">−0,3 %</td><td class="neg">−1,5 %</td><td>No: empata con la casa</td></tr>
<tr><td>Gol 1ª parte solo cuando el método ve más que Bet365</td><td>3.329</td><td class="neg">−10,8 %</td><td class="neg">−10,9 %</td><td>No: cuando discrepan acierta Bet365</td></tr>
<tr><td>Modelo de inteligencia artificial (1X2 y más/menos 2.5)</td><td>&lt; 400 por mercado</td><td>—</td><td>entre −12 % y +8 %</td><td>No: no predice mejor que Bet365</td></tr>
<tr><td>Valor de Bet365 frente a Pinnacle/Betfair con cuotas de inicio de semana</td><td>2.830</td><td class="neg">−0,2 %</td><td>—</td><td>No</td></tr>
<tr><td>Estadísticas en directo (remates, a puerta, xG, córners, pases al área) en el 0-0 del minuto 12-25 · 1.219 partidos jugada a jugada (StatsBomb)</td><td>3.118 situaciones</td><td>—</td><td>—</td><td>No: con ellas se predice algo peor que solo con la cuota de Bet365</td></tr>
<tr><td>Estado de forma a fondo (temporada actual, jornada, últimos 3/5/10, rachas, casa/fuera, puntos, descanso) · gol en la 1ª parte</td><td>10.326 partidos a ciegas</td><td>—</td><td>—</td><td>No: Bet365 ya lo tiene en la cuota</td></tr>
<tr><td>Empate con valor + la forma lo apoya (filtro)</td><td>220</td><td>—</td><td class="pos">+6,3 % (frente a +3,7 % sin filtro)</td><td>Sí, como filtro del empate</td></tr>
<tr><td>Empate con valor fuera de Europa (Argentina, Brasil, México, EE. UU., China, Rumanía, Austria, Polonia…)</td><td>167</td><td class="pos">+16,5 %</td><td>—</td><td>Prometedor, aún pocas apuestas</td></tr>
<tr><td>¿Hay años buenos y malos que se puedan prever? (8 años, 38 ligas)</td><td>4.086</td><td>—</td><td>—</td><td>No: la diferencia entre años es la que da el azar (38 %)</td></tr>
<tr><td>1X2 con valor (local o visitante ≥ 2 %, empate ≥ 0 %), una por partido, 38 ligas</td><td>4.686</td><td class="pos">+3,4 %</td><td class="pos">+7,1 % (desde 2025)</td><td>Sí: más apuestas al día</td></tr>
<tr><td><b>Empate cuando Bet365 paga más que lo justo de Pinnacle/Betfair justo antes del partido</b></td><td>3.465</td><td class="pos">+6,2 %</td><td class="pos">+9,7 %</td><td><b>Sí: 6 de 8 temporadas en verde</b></td></tr>
</tbody></table><p class="sub" style="margin-top:10px">El único filón que aguanta todas las pruebas es el del empate. Bet365 tarda en ajustar el precio del empate en la última hora antes del partido. Con cuotas de horas antes ya no funciona, así que hay que comparar las dos casas cerca del inicio.</p></div>
<div class="tabla"><div class="mh"><h2>Afinado con cuotas reales de Bet365</h2></div><p class="sub" style="margin:6px 0 10px">{AF["cruzados"]:,} partidos de la prueba cruzados con la cuota real de Bet365 antes del partido (22 ligas europeas). Con ella se calcula la cuota en directo minuto a minuto y se entra al llegar a 1.50. Columna «Rentab.» = ganancia por cada 100 € apostados. Los filtros se eligen con jul-dic 2025 y se comprueban a ciegas en 2026.</p><table><thead><tr><th>Filtro</th><th>Ap. 2025</th><th>Acierto</th><th>Rentab.</th><th>Ap. 2026</th><th>Acierto</th><th>Rentab.</th></tr></thead><tbody>{filas_af}</tbody></table><p class="sub" style="margin-top:10px">Cuanto más «ve» el método por encima de Bet365, peor le va: cuando discrepan, acierta Bet365. Las únicas filas en verde tienen menos de 30 apuestas y cambian de signo de un periodo a otro, así que son suerte, no un filón.</p></div>

<div class="tabla"><div class="mh"><h2>Ligas con más apuestas</h2><small class="sub">mismo supuesto de cuota</small></div><div id="ligas"></div></div>
</div>
<script>
const S={S};
const D={json.dumps(D, ensure_ascii=False, separators=(',', ':'))};
const V=[
 {{k:"empate",n:"🎯 Empate con valor (el filón)",t:"Solo cuando Bet365, justo antes del partido, paga el empate más que el precio justo de Pinnacle o Betfair. Máximo 4 al día, las de más ventaja. 100 € por apuesta. Agosto 2019 – noviembre 2026, 22 ligas europeas, cuotas reales de Bet365."}},
 {{k:"prudente",n:"Gol 1ª parte · supuesto prudente",t:"La casa sabe casi tanto como el método: su probabilidad es la nuestra menos 3 puntos. Así la cuota llega a 1.50 hacia el minuto 16 de media. Entre el minuto 12 y ese momento, unos cuantos partidos marcan y no se llega a apostar."}},
 {{k:"liga",n:"Gol 1ª parte · si la casa solo mirara la liga",t:"La casa pone la cuota solo con la media de la liga, sin mirar a los equipos. Es el supuesto más favorable al método y aun así no sale positivo."}}];
const eur=x=>(x>0?"+":"")+x.toLocaleString("es-ES")+" €";
const MES=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const P=D.prudente;
const E=D.empate;
document.getElementById("veredicto").innerHTML=`<b>Empate con valor:</b> ${{eur(E.beneficio)}} en ${{E.apuestas.toLocaleString("es-ES")}} apuestas de 100 € (${{E.roi>0?"+":""}}${{E.roi}} %), máximo 4 al día; en 2026, ${{eur(E.anio2026.beneficio)}}. Es lo único que gana de forma estable.<br><b>Gol en la 1ª parte entrando a 1.50:</b> acierta el ${{P.acierto}} % y hace falta el 66,7 %: ${{eur(P.beneficio)}} en ${{P.apuestas.toLocaleString("es-ES")}} apuestas de ${{P.stake}} €. Ni cogiendo solo las 2-4 más claras del día sale positivo en 2026.`;
let sel=0;try{{sel=+localStorage.getItem("vdef")||0}}catch(e){{}}
function tabs(){{const t=document.getElementById("tabs");t.innerHTML="";V.forEach((v,i)=>{{const b=document.createElement("button");b.textContent=v.n;b.setAttribute("aria-pressed",i===sel);b.onclick=()=>{{sel=i;try{{localStorage.setItem("vdef",i)}}catch(e){{}}tabs();pinta()}};t.appendChild(b)}})}}
function pinta(){{
 const v=V[sel],R=D[v.k];
 document.getElementById("nota").innerHTML=`<h2>${{v.n}}</h2><p>${{v.t}}</p>`;
 const a=R.anio2026;
 const k=[["Beneficio total",`<b class="${{R.beneficio>=0?"pos":"neg"}}">${{eur(R.beneficio)}}</b>`],["Rentabilidad",`<b class="${{R.roi>=0?"pos":"neg"}}">${{R.roi>0?"+":""}}${{R.roi}} %</b>`],["Año 2026",`<b class="${{a.beneficio>=0?"pos":"neg"}}">${{eur(a.beneficio)}}</b>`],["Apuestas",`<b>${{R.apuestas.toLocaleString("es-ES")}} <small class="sub">${{R.stake}} € c/u</small></b>`],["Acierto",`<b>${{R.acierto}} %</b>`]];
 if(R.minutoMedio)k.push(["Minuto de entrada",`<b>${{R.minutoMedio}}</b>`],["Vigilados sin apostar",`<b>${{R.golAntes}} <small class="sub">gol antes de 1.50</small></b>`]);
 k.push(["Días verdes",`<b>${{R.diasPositivos}} <small class="sub">de ${{R.dias}}</small></b>`],["Meses verdes",`<b>${{R.mesesPositivos}} <small class="sub">de ${{R.mesesTotales}}</small></b>`]);
 document.getElementById("kpis").innerHTML=k.map(([a,b])=>`<div class="k"><span>${{a}}</span>${{b}}</div>`).join("");
 const dias=Object.keys(R.d).sort();let ac=0;const pts=dias.map(d=>ac+=R.d[d][2]);
 const W=1000,H=220,PL=48,mn=Math.min(0,...pts),mx=Math.max(0,...pts);
 const x=i=>PL+i*(W-PL-10)/Math.max(1,pts.length-1),y=val=>10+(H-30)*(mx-val)/((mx-mn)||1);
 const line=pts.map((p,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(p).toFixed(1)).join("");
 const col=ac>=0?"var(--win)":"var(--loss)";
 let ticks="";const rg=(mx-mn)||1,paso=Math.pow(10,Math.floor(Math.log10(rg)));const st=rg/paso>5?paso*2:rg/paso<2?paso/2:paso;
 for(let t=Math.ceil(mn/st)*st;t<=mx;t+=st){{ticks+=`<line x1="${{PL}}" x2="${{W-10}}" y1="${{y(t)}}" y2="${{y(t)}}" stroke="var(--line)"/><text x="${{PL-6}}" y="${{y(t)+4}}" text-anchor="end" font-size="12" fill="var(--mut)">${{Math.round(t).toLocaleString("es-ES")}}</text>`}}
 let ml="",prev="";dias.forEach((d,i)=>{{const m=d.slice(0,7);if(m!==prev){{prev=m;ml+=`<text x="${{x(i)}}" y="${{H-4}}" font-size="11" fill="var(--mut)">${{MES[+d.slice(5,7)-1].slice(0,3)}}</text>`}}}});
 document.getElementById("svg").innerHTML=`<svg viewBox="0 0 ${{W}} ${{H}}" role="img" aria-label="Beneficio acumulado">${{ticks}}<line x1="${{PL}}" x2="${{W-10}}" y1="${{y(0)}}" y2="${{y(0)}}" stroke="var(--mut)" stroke-dasharray="4 4"/><path d="${{line}} L${{x(pts.length-1)}} ${{y(0)}} L${{x(0)}} ${{y(0)}}Z" fill="${{col}}" fill-opacity=".12"/><path d="${{line}}" fill="none" stroke="${{col}}" stroke-width="2.2"/><circle cx="${{x(pts.length-1)}}" cy="${{y(ac)}}" r="4.5" fill="${{col}}"/>${{ml}}</svg>`;
 document.getElementById("fin").textContent="Final: "+eur(ac);
 const meses=Object.keys(R.meses).sort().reverse();
 document.getElementById("meses").innerHTML=meses.map(m=>{{
  const [Y,M]=m.split("-").map(Number);const n=new Date(Y,M,0).getDate();const off=(new Date(Y,M-1,1).getDay()+6)%7;
  let c=["L","M","X","J","V","S","D"].map(z=>`<div class="dw">${{z}}</div>`).join("")+'<div class="c vac"></div>'.repeat(off);
  let ver=0,roj=0;
  for(let d=1;d<=n;d++){{const key=`${{m}}-${{String(d).padStart(2,"0")}}`;const o=R.d[key];
   if(!o){{c+=`<div class="c" title="${{d}}: sin apuestas">${{d}}</div>`;continue}}
   const b=o[2];const cl=b>0?"v":b<0?"r":"";if(b>0)ver++;if(b<0)roj++;
   c+=`<div class="c ${{cl}} ${{Math.abs(b)>=R.stake?"f":""}}" title="${{d}} ${{MES[M-1]}}: ${{o[0]}} apuestas, ${{o[1]}} aciertos, ${{eur(b)}}">${{d}}<i>${{b>0?"+":""}}${{b}}</i></div>`}}
  const t=R.meses[m];
  return `<div class="mes"><div class="mh"><h3>${{MES[M-1]}} ${{Y}}</h3><small class="${{t>=0?"pos":"neg"}}">${{eur(t)}}</small></div><div class="g">${{c}}</div><div class="sub">${{R.apuestasMes[m]}} apuestas · ${{ver}} días verdes · ${{roj}} rojos</div></div>`}}).join("");
 const L=Object.entries(R.ligas).slice(0,15); document.getElementById("ligas").parentElement.hidden=!L.length;
 document.getElementById("ligas").innerHTML=`<table><thead><tr><th>Liga</th><th>Apuestas</th><th>Beneficio</th></tr></thead><tbody>${{L.map(([n,[a,b]])=>`<tr><td>${{n}}</td><td>${{a}}</td><td class="${{b>=0?"pos":"neg"}}">${{eur(b)}}</td></tr>`).join("")}}</tbody></table>`;
}}
tabs();pinta();
</script>
"""
open("calendario_definitivo.html", "w", encoding="utf-8").write(css + body)
