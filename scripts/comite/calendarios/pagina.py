import json
R = json.load(open("calendarios.json", encoding="utf-8"))
base = open("../../metodo_goles/calendario_ficticias.html", encoding="utf-8").read()
css = base[:base.index('<div class="w">')].replace("<title>Ficticias gol 1ª parte</title>", "<title>Calendarios del comité</title>")
css = css.replace("</style>", """.tabla{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;overflow-x:auto}
.tabla table{border-collapse:collapse;width:100%;font-size:.85rem;font-variant-numeric:tabular-nums}
.tabla th,.tabla td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:right}.tabla th:first-child,.tabla td:first-child{text-align:left}
.tabla th{font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:var(--mut)}
.ver{border-left:4px solid var(--acc)}
.c i{font-size:.55rem}
</style>""")
NOTA = {
 "Recomendada (lo más sólido)": "Lo que el comité recomienda: NBA (1-2 por jornada, a la apertura), empates y hándicap asiático de fútbol con valor frente a Betfair/Pinnacle, y NHL «más goles» a la apertura. Un partido, una apuesta.",
 "Máximos días verdes con ventaja": "La mezcla con más días verdes sin renunciar a la ventaja: NBA con una sola apuesta por jornada (una apuesta gana o pierde entera, sin días «a medias»), empates con valor y NHL.",
 "Solo NBA (1 diaria)": "La mejor apuesta de cada jornada de NBA (total o hándicap a la apertura). Es la estrategia con más días verdes: 54 %.",
 "Solo NBA (2 diarias)": "Las 2 mejores de cada jornada. Más volumen y más ventaja total, pero menos días verdes: con 2 apuestas a 1,91 un 1-1 deja el día en −9 €.",
 "Solo empates con valor": "Empate cuando Bet365, justo antes del partido, paga más que el precio justo de Betfair/Pinnacle.",
 "Todo junto (incluye tenis y esports)": "Añade tenis y esports, que aún no están demostrados (solo para seguir en papel).",
 "Picks gratis sin API (empates a la apertura)": "Lo que ya funciona solo y gratis: empate en Bet365 con la cuota del martes/viernes cuando el modelo prevé que el precio justo de cierre lo hará valer. Prueba a ciegas ago-2024 a nov-2026 (tiene más meses que el resto). Lo esperable usa la mitad de la ventaja medida contra el cierre, por prudencia.",
 "Empates 2019-2026 (histórico largo)": "Los empates con valor en 7 temporadas (la parte anterior a julio de 2025 no es a ciegas). Sirve para ver la realidad a largo plazo: muchos meses rojos y baches largos.",
}
filas = "".join(f"<tr><td>{k}</td><td>{r['apuestas']:,}</td><td>{r['pct_verde']} %</td><td>{r['meses_verdes']}/{r['meses']}</td><td class='{'pos' if r['real']>=0 else 'neg'}'>{r['real']:+,} €</td><td class='{'pos' if r['esperado']>=0 else 'neg'}'>{r['esperado']:+,} €</td><td class='neg'>−{r['peor_bache']:,} €</td></tr>".replace(",", ".") for k, r in R.items())
body = """<div class="w">
<div style="display:grid;gap:8px">
<h1>Calendarios del comité · 100 € por apuesta</h1>
<p>Prueba a ciegas del 1-jul-2025 al 30-nov-2026 con cuotas reales: cada estrategia se eligió solo con datos anteriores. En cada día se ve lo que pasó de verdad. Debajo de cada mes, lo que pasó y lo que era <b>esperable</b> según la ventaja real estimada por el matemático del comité (quitando la suerte).</p>
</div>
<div class="nota ver"><h2>Lo que hay que saber antes de mirar los verdes</h2><p>Lo que pasó fue mejor que lo esperable: hubo suerte a favor. A la larga cuenta la columna «esperable». Y a 100 € por apuesta, los baches de 2.300-3.600 € son normales: para aguantarlos sin arruinarse hace falta una banca de unos 20.000 €. Con 400 € de banca, lo prudente es 1-2 € por apuesta (los mismos calendarios, divididos entre 50-100).</p></div>
<div class="tabla"><table><thead><tr><th>Cartera</th><th>Apuestas</th><th>Días verdes</th><th>Meses verdes</th><th>Pasó (100 €)</th><th>Esperable</th><th>Peor bache</th></tr></thead><tbody>""" + filas + """</tbody></table></div>
<div class="tabs" id="tabs" role="group" aria-label="Cartera"></div>
<div class="nota" id="nota"></div>
<div class="kpis" id="kpis"></div>
<div class="ley"><span><em style="background:var(--win)"></em>día ≥ +100 €</span><span><em style="background:var(--win2)"></em>día ganado</span><span><em style="background:var(--loss2)"></em>día perdido</span><span><em style="background:var(--loss)"></em>día ≤ −100 €</span><span><em style="background:var(--zero)"></em>sin apuestas</span></div>
<div class="meses" id="meses"></div>
</div>
<script>
const D=""" + json.dumps(R, ensure_ascii=False, separators=(",", ":")) + """;
const NOTA=""" + json.dumps(NOTA, ensure_ascii=False) + """;
const K=Object.keys(D);
const eur=x=>(x>0?"+":"")+x.toLocaleString("es-ES")+" €";
const MES=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
let sel=0;try{sel=+localStorage.getItem("vcal")||0}catch(e){}
function tabs(){const t=document.getElementById("tabs");t.innerHTML="";K.forEach((k,i)=>{const b=document.createElement("button");b.textContent=k;b.setAttribute("aria-pressed",i===sel);b.onclick=()=>{sel=i;try{localStorage.setItem("vcal",i)}catch(e){}tabs();pinta()};t.appendChild(b)})}
function pinta(){
 const k=K[sel],R=D[k];
 const dep=Object.entries(R.por_estrategia).map(([n,x])=>`${n}: ${x.n} ap, ${eur(x.real)} (ventaja real estimada ${x.edge} %)`).join(" · ");
 document.getElementById("nota").innerHTML=`<h2>${k}</h2><p>${NOTA[k]||""}</p><p class="sub">${dep}</p>`;
 const kp=[["Pasó de verdad",`<b class="${R.real>=0?"pos":"neg"}">${eur(R.real)}</b>`],["Esperable a la larga",`<b class="${R.esperado>=0?"pos":"neg"}">${eur(R.esperado)}</b>`],["Al mes (pasó / esperable)",`<b>${eur(R.real_mes)} <small class="sub">/ ${eur(R.esperado_mes)}</small></b>`],["Apuestas",`<b>${R.apuestas.toLocaleString("es-ES")} <small class="sub">cuota ${R.cuota}</small></b>`],["Días verdes",`<b>${R.pct_verde} % <small class="sub">${R.verdes} de ${R.dias}</small></b>`],["Meses verdes",`<b>${R.meses_verdes} <small class="sub">de ${R.meses}</small></b>`],["Peor bache",`<b class="neg">−${R.peor_bache.toLocaleString("es-ES")} €</b>`],["Peor racha roja",`<b>${R.peor_racha_roja} <small class="sub">días con apuesta</small></b>`]];
 document.getElementById("kpis").innerHTML=kp.map(([a,b])=>`<div class="k"><span>${a}</span>${b}</div>`).join("");
 const meses=Object.keys(R.meses_eur).sort().reverse();
 document.getElementById("meses").innerHTML=meses.map(m=>{
  const [Y,M]=m.split("-").map(Number);const n=new Date(Y,M,0).getDate();const off=(new Date(Y,M-1,1).getDay()+6)%7;
  let c=["L","M","X","J","V","S","D"].map(z=>`<div class="dw">${z}</div>`).join("")+'<div class="c vac"></div>'.repeat(off);
  let ver=0,roj=0;
  for(let d=1;d<=n;d++){const key=`${m}-${String(d).padStart(2,"0")}`;const o=R.d[key];
   if(!o){c+=`<div class="c" title="${d}: sin apuestas">${d}</div>`;continue}
   const b=o[2];const cl=b>0?"v":b<0?"r":"";if(b>0)ver++;if(b<0)roj++;
   c+=`<div class="c ${cl} ${Math.abs(b)>=100?"f":""}" title="${d} ${MES[M-1]}: ${o[0]} apuestas, ${o[1]} acertadas, ${eur(b)}">${d}<i>${b>0?"+":""}${b}</i></div>`}
  const [t,e,na]=R.meses_eur[m];
  return `<div class="mes"><div class="mh"><h3>${MES[M-1]} ${Y}</h3><small class="${t>=0?"pos":"neg"}">${eur(t)}</small></div><div class="g">${c}</div><div class="sub">${na} apuestas · ${ver} días verdes · ${roj} rojos · esperable ${eur(e)}</div></div>`}).join("");
}
tabs();pinta();
</script>
"""
open("calendarios.html", "w", encoding="utf-8").write(css + body)
