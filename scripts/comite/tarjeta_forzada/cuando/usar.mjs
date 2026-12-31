// Probabilidad de amarilla desde el minuto m hasta el final. Comprobar: node usar.mjs
import {readFileSync} from 'node:fs';
const M=JSON.parse(readFileSync(new URL('./modelo.json',import.meta.url)));
const sg=x=>1/(1+Math.exp(-x)),lg=p=>Math.log(p/(1-p));
export const tasa=(amarillas,minutos,pos)=>Math.log((amarillas+900*M.amarillas_por_minuto_posicion[pos])/(minutos+900)*90);
/** ¿Le falta una para la sanción? liga, amarillas que lleva en ella y jornada. */
export const aUna=(liga,lleva,jornada)=>!!M.umbrales[liga]?.includes(lleva+1)&&!(liga==='GB1'&&jornada>M.gb1_ultima_jornada);
function enMinuto(j,m){
  const b=M.base[m],v={...j.x,['p_'+j.pos]:1,ed:(j.edad-26)/5,ed2:((j.edad-26)/5)**2,adif:Math.abs(j.x.dif_el||0),jo:j.jornada/38,exc:j.lleva-.17*j.jornada};
  if(m){const g=Math.max(-3,Math.min(3,j.gd));if(g)v[(g<0?'m':'e')+Math.abs(g)]=1;v.por_gana=+(j.pos==='POR'&&g>0);v.niv_t=((j.x.ta||0)+(j.x.tr||0))/4-1}
  let x=b.cte;for(const k in b)if(k!=='cte')x+=b[k]*(v[k]||0);
  if(aUna(j.liga,j.lleva,j.jornada)){const t=+j.top,c=+(j.fa&&j.desp_gr),s=+j.sig_gr,f={una:1,una_top:t,sig_gr:s,sig_gr_top:s*t,sin_sig:+j.sin_sig,le_conv:c*(1-t),jug:c*t};for(const k in f)x+=M.conveniencia[m][k]*f[k]}
  return sg(x)}
/** Jugador en el campo y SIN tarjeta. minuto 0 = antes de empezar (titular); en directo, 60 a 85: entre dos minutos del modelo se interpola. */
export function probabilidad(j,minuto){
  if(!minuto)return enMinuto(j,0);if(minuto<60||minuto>85)return null;
  const a=Math.floor(minuto/5)*5,w=(minuto-a)/5;return w?sg(lg(enMinuto(j,a))*(1-w)+lg(enMinuto(j,a+5))*w):enMinuto(j,a)}
export const cuotaMinima=p=>1.05/p;
export const esJugada=j=>aUna(j.liga,j.lleva,j.jornada)&&j.top&&j.fa&&j.desp_gr;
if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].split('/').pop())){
  const E=JSON.parse(readFileSync(new URL('./ejemplo.json',import.meta.url)));let mal=0;
  for(const e of E)if(Math.abs(probabilidad(e,e.minuto)-e.p)>2e-5)mal++;
  const e=E.find(e=>e.minuto===70&&esJugada(e));console.log(`${E.length} casos, ${mal} no cuadran con Python`);
  console.log(`Ejemplo: ${e.liga}, ${e.pos}, lleva ${e.lleva}, jornada ${e.jornada}, marcador ${e.gd} → desde el 70: ${(probabilidad(e,70)*100).toFixed(1)} %, cuota mínima ${cuotaMinima(probabilidad(e,70)).toFixed(2)}; el mismo caso en el 72: ${(probabilidad(e,72)*100).toFixed(1)} %`)}
