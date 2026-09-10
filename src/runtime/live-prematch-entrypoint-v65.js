import runtime,{pickHistory as legacyPickHistory} from './live-prematch-entrypoint-v64.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const HTML_HEADERS={'content-type':'text/html; charset=utf-8','cache-control':'no-store'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const text=v=>String(v??'').trim();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const esc=v=>text(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function unitFor(row={}){
  const outcome=text(row.outcome).toUpperCase(),odds=num(row.odds);
  if(outcome==='WON'&&odds!==null)return odds-1;
  if(outcome==='LOST')return -1;
  if(outcome==='PUSH'||outcome==='VOID')return 0;
  return null;
}
function performance(history={}){
  const published=(history.records||[]).filter(r=>Array.isArray(r?.delivery?.telegram)&&r.delivery.telegram.length||r?.delivery?.x);
  const settled=published.filter(r=>['WON','LOST','PUSH','VOID'].includes(text(r.outcome).toUpperCase()));
  const units=settled.reduce((sum,row)=>sum+(unitFor(row)??0),0);
  const decided=settled.filter(r=>['WON','LOST'].includes(text(r.outcome).toUpperCase()));
  const won=decided.filter(r=>text(r.outcome).toUpperCase()==='WON').length;
  return {published:published.length,settled:settled.length,won,lost:decided.length-won,push:settled.filter(r=>text(r.outcome).toUpperCase()==='PUSH').length,void:settled.filter(r=>text(r.outcome).toUpperCase()==='VOID').length,pending:published.length-settled.length,units:Number(units.toFixed(3)),hitRate:decided.length?Number((won/decided.length*100).toFixed(1)):null,roi:settled.length?Number((units/settled.length*100).toFixed(1)):null};
}
async function report(env,limit=200){
  const history=await legacyPickHistory(env,Math.max(1,Math.min(200,Number(limit)||200)));
  if(!history?.ok)return history;
  const summary=performance(history);
  const records=(history.records||[]).map(r=>({...r,units:unitFor(r)}));
  return {...history,summary,records};
}
function htmlPage(data={}){
  const s=data.summary||{},rows=(data.records||[]).filter(r=>r?.delivery?.telegram?.length||r?.delivery?.x).map(r=>`<tr><td>${esc(r.live?'LIVE':'PRE')}</td><td>${esc(`${r.homeTeam||''} - ${r.awayTeam||''}`)}</td><td>${esc(`${r.market||''} ${r.selection||''} ${r.line??''}`)}</td><td>${esc(r.odds??'')}</td><td>${esc(r.outcome||'PENDIENTE')}</td><td>${r.units===null?'—':Number(r.units).toFixed(2)}</td></tr>`).join('');
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>BetPro AI · Histórico</title><style>body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;background:#0b1020;color:#eef2ff;margin:0;padding:18px}.wrap{max-width:1100px;margin:auto}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.card{background:#151c31;border:1px solid #26304d;border-radius:14px;padding:14px}.n{font-size:28px;font-weight:800}.pos{color:#52d273}.neg{color:#ff6b6b}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:14px}th,td{padding:8px;border-bottom:1px solid #26304d;text-align:left;vertical-align:top;word-break:break-word}h1{font-size:24px}</style><div class="wrap"><h1>BetPro AI · Histórico real de picks publicados</h1><div class="grid"><div class="card"><div>Publicados</div><div class="n">${s.published??0}</div></div><div class="card"><div>Liquidados</div><div class="n">${s.settled??0}</div></div><div class="card"><div>Ganados / Perdidos</div><div class="n">${s.won??0} / ${s.lost??0}</div></div><div class="card"><div>Unidades netas</div><div class="n ${(s.units??0)>=0?'pos':'neg'}">${(s.units??0)>=0?'+':''}${s.units??0} u</div></div><div class="card"><div>Acierto</div><div class="n">${s.hitRate===null?'—':s.hitRate+'%'}</div></div><div class="card"><div>ROI 1u plana</div><div class="n">${s.roi===null?'—':s.roi+'%'}</div></div></div><table><thead><tr><th>Tipo</th><th>Partido</th><th>Pick</th><th>Cuota</th><th>Resultado</th><th>Uds.</th></tr></thead><tbody>${rows||'<tr><td colspan="6">No hay picks publicados en los registros visibles.</td></tr>'}</tbody></table></div>`;
}

export default{
  async fetch(request,env,ctx){
    const url=new URL(request.url),path=url.pathname;
    if(path==='/health/pick-history'||path==='/api/picks/history'){return json(await report(env,url.searchParams.get('limit')||200));}
    if(path==='/picks/history'){const data=await report(env,200);return new Response(htmlPage(data),{status:data?.ok?200:503,headers:HTML_HEADERS});}
    return runtime.fetch(request,env,ctx);
  },
  scheduled(controller,env,ctx){return runtime.scheduled(controller,env,ctx);}
};
export{report,performance,unitFor,htmlPage};