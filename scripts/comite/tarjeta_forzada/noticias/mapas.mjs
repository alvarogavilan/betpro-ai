// Sonda 2: mapas de sitio (sitemaps) que cada diario publica en su robots.txt, para saber si hay histórico de titulares. Uso: node mapas.mjs <salida.json>
import { writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { permitido, UA } from './red.mjs';
export async function xml(u){ const p=await permitido(u); if(!p.ok) return {estado:'robots',txt:''}; const r=await fetch(u,{headers:{'user-agent':UA},signal:AbortSignal.timeout(40000)}); let b=Buffer.from(await r.arrayBuffer()); if(b[0]===0x1f&&b[1]===0x8b) b=gunzipSync(b); return {estado:r.status,txt:b.toString('utf8')}; }
const loc=t=>[...t.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/g)].map(m=>m[1].replace(/&amp;/g,'&'));
const W=process.argv[3]&&process.argv[3]!=='0'?process.argv[3].split('_'):['www.marca.com','as.com','www.mundodeportivo.com','www.estadiodeportivo.com','okdiario.com','www.esdiario.com','www.futbolfantasy.com','www.comuniate.com','www.jornadaperfecta.com','www.gazzetta.it','www.corrieredellosport.it','www.tuttosport.com','www.sosfanta.com','www.calciomercato.com','www.tuttomercatoweb.com','www.sportface.it','www.fantacalcio.it','www.kicker.de','www.ligainsider.de','www.t-online.de','www.record.pt','www.abola.pt','rr.pt','www.lance.com.br','ge.globo.com','www.gazetaesportiva.com','www.skysports.com','www.standard.co.uk','www.planetfootball.com','www.sportsmole.co.uk','www.footmercato.net','rmcsport.bfmtv.com','www.vi.nl','www.voetbalzone.nl','lapaginamillonaria.com','www.ole.com.ar','www.goal.com'];
const S=[];
for(const w of W){ const r={w,mapas:[]}; try{
  const t=(await xml(`https://${w}/robots.txt`)); r.robots=t.estado; const L=[...t.txt.matchAll(/^\s*sitemap:\s*(\S+)/gmi)].map(m=>m[1]).slice(0,25); r.lista=L;
  for(const u of L.slice(0,4)){ const m={u}; try{ const x=await xml(u); m.estado=x.estado; const l=loc(x.txt); m.indice=/<sitemapindex/i.test(x.txt); m.n=l.length; m.primeros=l.slice(0,3); m.ultimos=l.slice(-3);
     if(m.indice&&l.length){ m.dentro=[]; for(const v of [l[0],l[Math.floor(l.length/2)]]){ const y=await xml(v); const k=loc(y.txt); m.dentro.push({v,estado:y.estado,n:k.length,a:k.slice(0,2),z:k.slice(-2)}); } } }catch(e){ m.error=String(e.cause?.code||e.message).slice(0,80); } r.mapas.push(m); }
 }catch(e){ r.error=String(e.cause?.code||e.message).slice(0,80); } S.push(r); console.log(JSON.stringify(r)); }
writeFileSync(process.argv[2],JSON.stringify(S,null,1));
