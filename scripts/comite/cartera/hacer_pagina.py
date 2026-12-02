"""Página del calendario de la cartera multideporte (resultados.json de cartera.py)."""
import json
R = json.load(open("resultados.json", encoding="utf-8"))
base = open("../../metodo_goles/calendario_ficticias.html", encoding="utf-8").read()
css = base[:base.index('<div class="w">')].replace("<title>Ficticias gol 1ª parte</title>", "<title>Cartera multideporte</title>")
STAKE = 20
D = {}
for k, v in R.items():
    D[k] = dict(v, d={d: [x[0], 0, round(x[1] * STAKE)] for d, x in v["d"].items()}, meses={m: round(u * STAKE) for m, u in v["meses_u"].items()})
body = """<div class="w">
<div style="display:grid;gap:8px">
<h1>Cartera multideporte · calendario</h1>
<p>Todo lo que el comité ha encontrado que aguanta la prueba a ciegas, junto: fútbol, NBA, NHL y tenis. Periodo a ciegas del 1-jul-2025 al 30-nov-2026, con cuotas reales; cada estrategia se eligió con datos anteriores. Importes a 20 € por apuesta.</p>
</div>
<div class="tabs" id="tabs" role="group" aria-label="Cartera"></div>
<div class="nota" id="nota"></div>
<div class="kpis" id="kpis"></div>
<div class="ley"><span><em style="background:var(--win)"></em>día ≥ +20 €</span><span><em style="background:var(--win2)"></em>día ganado</span><span><em style="background:var(--loss2)"></em>día perdido</span><span><em style="background:var(--loss)"></em>día ≤ −20 €</span><span><em style="background:var(--zero)"></em>sin apuestas</span></div>
<div class="meses" id="meses"></div>
</div>
<script>
const D=""" + json.dumps(D, ensure_ascii=False, separators=(",", ":")) + """;
const V=[
 {k:"Núcleo (lo más sólido)",n:"Núcleo: lo más sólido",t:"Empate de fútbol cuando Bet365 paga más que lo justo (Betfair/Pinnacle) justo antes del partido · totales NBA a la apertura cuando el modelo prevé el movimiento · NHL: «más» goles a la apertura por forma. Menos días con apuesta, pero 12 de 15 meses en verde."},
 {k:"Amplia (más días)",n:"Amplia: más días con apuesta",t:"Añade 1X2 y hándicap asiático de fútbol con valor, el segundo modelo de NHL y el candidato de tenis (este último solo para seguir en papel). Más días con apuesta y más beneficio total, pero más meses en rojo."}];
const eur=x=>(x>0?"+":"")+x.toLocaleString("es-ES")+" €";
const MES=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
let sel=0;try{sel=+localStorage.getItem("vcart")||0}catch(e){}
function tabs(){const t=document.getElementById("tabs");t.innerHTML="";V.forEach((v,i)=>{const b=document.createElement("button");b.textContent=v.n;b.setAttribute("aria-pressed",i===sel);b.onclick=()=>{sel=i;try{localStorage.setItem("vcart",i)}catch(e){}tabs();pinta()};t.appendChild(b)})}
function pinta(){
 const v=V[sel],R=D[v.k];
 const dep=Object.entries(R.por_deporte).map(([k,x])=>`${k} ${x.n} (${x.roi>0?"+":""}${x.roi} %)`).join(" · ");
 document.getElementById("nota").innerHTML=`<h2>${v.n}</h2><p>${v.t}</p><p class="sub">${dep}</p>`;
 const ben=Math.round(R.unidades*20);
 const k=[["Beneficio (20 €/apuesta)",`<b class="${ben>=0?"pos":"neg"}">${eur(ben)}</b>`],["Rentabilidad",`<b class="pos">+${R.roi} %</b>`],["Apuestas",`<b>${R.apuestas.toLocaleString("es-ES")} <small class="sub">${R.apuestas_por_dia}/día</small></b>`],["Días verdes / rojos",`<b>${R.dias_verdes} / ${R.dias_rojos}</b>`],["Meses verdes",`<b>${R.meses_verdes} <small class="sub">de ${R.meses}</small></b>`],["Días sin apuesta",`<b>${R.vacios_por_mes} <small class="sub">al mes</small></b>`],["Peor bache",`<b class="neg">−${Math.round(R.drawdown_max_u*20).toLocaleString("es-ES")} €</b>`]];
 document.getElementById("kpis").innerHTML=k.map(([a,b])=>`<div class="k"><span>${a}</span>${b}</div>`).join("");
 const meses=Object.keys(R.meses).sort().reverse();
 document.getElementById("meses").innerHTML=meses.map(m=>{
  const [Y,M]=m.split("-").map(Number);const n=new Date(Y,M,0).getDate();const off=(new Date(Y,M-1,1).getDay()+6)%7;
  let c=["L","M","X","J","V","S","D"].map(z=>`<div class="dw">${z}</div>`).join("")+'<div class="c vac"></div>'.repeat(off);
  let ver=0,roj=0;
  for(let d=1;d<=n;d++){const key=`${m}-${String(d).padStart(2,"0")}`;const o=R.d[key];
   if(!o){c+=`<div class="c" title="${d}: sin apuestas">${d}</div>`;continue}
   const b=o[2];const cl=b>0?"v":b<0?"r":"";if(b>0)ver++;if(b<0)roj++;
   c+=`<div class="c ${cl} ${Math.abs(b)>=20?"f":""}" title="${d} ${MES[M-1]}: ${o[0]} apuestas, ${eur(b)}">${d}<i>${b>0?"+":""}${b}</i></div>`}
  const t=R.meses[m];
  return `<div class="mes"><div class="mh"><h3>${MES[M-1]} ${Y}</h3><small class="${t>=0?"pos":"neg"}">${eur(t)}</small></div><div class="g">${c}</div><div class="sub">${ver} días verdes · ${roj} rojos</div></div>`}).join("");
}
tabs();pinta();
</script>
"""
open("calendario_cartera.html", "w", encoding="utf-8").write(css + body)
