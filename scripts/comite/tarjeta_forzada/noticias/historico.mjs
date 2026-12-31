// Histórico de titulares sobre tarjetas a partir de los mapas de sitio que los diarios declaran en robots.txt.
// Guarda solo dirección (el titular va dentro) y fecha de las que hablan de tarjetas o sanciones. Uso: node historico.mjs <salida.json> <es|it|pt|gb>
import { writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { permitido, UA } from './red.mjs';
const PAL=/apercib|amarill|tarjeta|sancion|ciclo|limpi[oa]|limpiar|forz[oa]|forzar|diffid|giall|ammoni|squalific|cartellin|amarel|carta[o~]|cartoes|castig|pendurad|suspens|suspend|yellow|booking|booked|one-match|card-/i;
const pausa=ms=>new Promise(s=>setTimeout(s,ms)); const fin=Date.now()+38*60e3;
async function trae(u){ const p=await permitido(u); if(!p.ok) throw Error('robots'); const r=await fetch(u,{headers:{'user-agent':UA},signal:AbortSignal.timeout(90000)}); if(r.status!==200) throw Object.assign(Error('http '+r.status),{alto:[403,429].includes(r.status)}); let b=Buffer.from(await r.arrayBuffer()); if(b[0]===0x1f&&b[1]===0x8b) b=gunzipSync(b); return b.toString('utf8'); }
const limpia=s=>s.replace(/<!\[CDATA\[|\]\]>/g,'').trim().replace(/&amp;/g,'&');
const urls=t=>[...t.matchAll(/<(?:url|sitemap)>([\s\S]*?)<\/(?:url|sitemap)>/g)].map(m=>({u:limpia(m[1].match(/<loc>([\s\S]*?)<\/loc>/)?.[1]||''),d:limpia((m[1].match(/<news:publication_date>([\s\S]*?)</)||m[1].match(/<lastmod>([\s\S]*?)</))?.[1]||'')}));
const F={
 es:[['estadiodeportivo','https://www.estadiodeportivo.com/sitemaps/noticias_sitemap.xml',/./],['futbolfantasy','https://www.futbolfantasy.com/sitemap.xml',/noticias-20(1[89]|2\d)/],['jornadaperfecta','https://www.jornadaperfecta.com/sitemap_index.xml',/post-sitemap/],['comuniate','https://www.comuniate.com/sitemap-index.xml',/notic|news/],['okdiario','https://okdiario.com/sitemaps/okd-sitemap-index.xml',/sitemap-(posts|\d|dates)|noticias|deportes/]],
 it:[['fantacalcio','https://www.fantacalcio.it/sitemap-index.xml',/./],['sosfanta','https://www.sosfanta.com/dynamic-sitemap/sitemap-aggregation-index.xml',/daily/]],
 pt:[['abola','https://www.abola.pt/sitemap-articles-index.xml',/articles-20(1[7-9]|2\d)/],['record','https://www.record.pt/sitemap',/yyyy/]],
 gb:[['sportsmole','https://www.sportsmole.co.uk/sitemap_index.xml',/articles-20/],['standard','https://www.standard.co.uk/sitemap.xml',/articles-20(1[7-9]|2\d)/]] }[process.argv[3]];
const S={fuentes:{},filas:[]};
for(const [n,ind,re] of F){ const e=S.fuentes[n]={mapas:0,total:0,sel:0}; try{ const t=await trae(ind); const L=urls(t).filter(x=>re.test(x.u)); e.indice=urls(t).length; e.lista=urls(t).slice(0,60).map(x=>x.u);
  for(const m of L){ if(Date.now()>fin){ e.cortado=m.u; break; } await pausa(250); let x; try{ x=urls(await trae(m.u)); }catch(z){ e.fallos=(e.fallos||0)+1; e.ultimo=z.message; if(z.alto||e.fallos>15) break; continue; }
    e.mapas++; e.total+=x.length; for(const y of x){ const s=decodeURIComponent(y.u.replace(/%(?![0-9a-f]{2})/gi,'%25')).replace(/^https?:\/\/[^/]+/,''); if(PAL.test(s)){ e.sel++; S.filas.push([n,y.u,y.d,m.u.match(/yyyy=(\d+)&mm=(\d+)&dd=(\d+)/)?.slice(1).join('-')||m.u.match(/(\d{4}\/\d\d\/\d\d)/)?.[1]?.replace(/\//g,'-')||'']); } } } }catch(z){ e.error=z.message; }
  console.log(n,JSON.stringify({...e,lista:e.lista?.length})); }
writeFileSync(process.argv[2],JSON.stringify(S));
