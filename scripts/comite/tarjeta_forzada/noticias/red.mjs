// Red educada: mira robots.txt, no reintenta 403/429, identificación genérica.
export const UA='Mozilla/5.0 (compatible; lector-rss/1.0)';
const R=new Map();
export async function baja(u,ms=25000){ const r=await fetch(u,{headers:{'user-agent':UA,accept:'*/*'},signal:AbortSignal.timeout(ms),redirect:'follow'}); const b=Buffer.from(await r.arrayBuffer()); const ct=r.headers.get('content-type')||''; const cs=(ct.match(/charset=([\w-]+)/i)||b.subarray(0,200).toString('latin1').match(/encoding=["']([\w-]+)/i)||[])[1]||'utf-8'; let txt; try{ txt=new TextDecoder(cs).decode(b); }catch{ txt=b.toString('utf8'); } return {estado:r.status,ct,txt}; }
// Reglas del grupo «*» de un robots.txt para una ruta: gana la regla más larga; a igualdad, permitir.
export function reglas(txt,ruta){
  let en=false,previo=false; const L=[];
  for(const l0 of txt.split(/\r?\n/)){ const m=l0.replace(/#.*/,'').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/); if(!m) continue; const k=m[1].toLowerCase(),v=m[2];
    if(k==='user-agent'){ if(!previo) en=false; if(v==='*') en=true; previo=true; } else { previo=false; if(en&&(k==='allow'||k==='disallow')&&v) L.push([k,v]); } }
  let b=['allow','']; for(const [k,v] of L){ const re=new RegExp('^'+v.replace(/[.+?^{}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\\?\$$/,'$')); if(re.test(ruta)&&(v.length>b[1].length||(v.length===b[1].length&&k==='allow'))) b=[k,v]; }
  return {ok:b[0]==='allow',txt:b[1]?`${b[0]}: ${b[1]}`:'sin regla'};
}
export async function permitido(u){ const U=new URL(u); if(!R.has(U.origin)) R.set(U.origin,await baja(U.origin+'/robots.txt',15000).then(x=>x.estado===200&&!/<html/i.test(x.txt.slice(0,500))?x.txt:x.estado>=500||x.estado===429?'User-agent: *\nDisallow: /':'').catch(()=>'User-agent: *\nDisallow: /')); return reglas(R.get(U.origin),U.pathname+U.search); }
