export function interactiveBibleConsoleResponse() {
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BetPro Bible</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:#0b1020;color:#eef2ff;margin:0;padding:24px}main{max-width:900px;margin:auto}.card{background:#151c32;border:1px solid #2a3558;border-radius:16px;padding:20px;margin-bottom:18px}input,textarea,button{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid #3a466d;padding:12px;font:inherit}input,textarea{background:#0e1528;color:#fff;margin:8px 0 12px}button{background:#eef2ff;color:#10162b;font-weight:700;cursor:pointer}pre{white-space:pre-wrap;word-break:break-word;background:#0e1528;border-radius:10px;padding:14px;min-height:120px}.muted{color:#a9b4d0;font-size:.92rem}</style>
</head>
<body><main>
<div class="card"><h1>Biblia interactiva BetPro</h1><p class="muted">Consulta protegida y de solo lectura. Las respuestas se generan únicamente desde secciones indexadas y muestran sus citas.</p>
<label>Token administrativo</label><input id="token" type="password" autocomplete="off">
<label>Pregunta</label><textarea id="query" rows="4" placeholder="¿Cuál es el orden obligatorio del flujo de picks?"></textarea>
<button id="ask">Consultar Biblia</button></div>
<div class="card"><h2>Respuesta</h2><pre id="result">Esperando consulta.</pre></div>
<script>
const result=document.getElementById('result');
document.getElementById('ask').addEventListener('click',async()=>{
  result.textContent='Consultando…';
  try{
    const response=await fetch('/api/admin/bible/query',{method:'POST',headers:{'content-type':'application/json','x-admin-token':document.getElementById('token').value},body:JSON.stringify({query:document.getElementById('query').value,limit:5})});
    const data=await response.json();
    result.textContent=JSON.stringify(data,null,2);
  }catch(error){result.textContent=String(error?.message||error);}
});
</script></main></body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });
}

export default { interactiveBibleConsoleResponse };
