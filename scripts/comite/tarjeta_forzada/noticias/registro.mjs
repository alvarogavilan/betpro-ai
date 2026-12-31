// Registro diario a futuro: guarda los titulares sobre tarjetas y las listas públicas de apercibidos, con la hora en que se vieron. Uso: node registro.mjs <salida.json>
import { writeFileSync } from 'node:fs';
import { FUENTES, LISTAS, PAGINAS, lee, trae, visible, etiqueta } from './noticias.mjs';
const S={visto:new Date().toISOString(),fallos:[],totales:{},titulares:[],listas:[]};
for(const [l,L] of Object.entries(FUENTES)) for(const [f,u] of L){ const r=await trae(u); if(r.error){ S.fallos.push([f,r.error]); continue; } const X=lee(r.txt).filter(x=>!x.fecha||Date.now()-Date.parse(x.fecha)<4*864e5); S.totales[f]=X.length; for(const x of X){ const a=etiqueta(x.titular,l),b=etiqueta(x.resumen||'',l); if(a.tarjetas||b.tarjetas) S.titulares.push({idioma:l,fuente:f,...x,etiqueta:a.etiqueta}); } }
for(const [l,L] of [...Object.entries(LISTAS),...Object.entries(PAGINAS)]) for(const [f,u] of L){ const r=await trae(u); if(r.error){ S.fallos.push([f,r.error]); continue; } S.listas.push({idioma:l,fuente:f,enlace:u,texto:visible(r.txt).slice(0,60000)}); }
console.log(JSON.stringify({totales:S.totales,fallos:S.fallos,titulares:S.titulares.length,listas:S.listas.map(x=>[x.fuente,x.texto.length])})); writeFileSync(process.argv[2],JSON.stringify(S));
