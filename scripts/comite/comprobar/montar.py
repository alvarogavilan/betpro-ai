"""Mete la pestaña «Comprobar» y sus datos en la app. Uso: python3 montar.py comprobar.json"""
import json,re,sys,pathlib
A=pathlib.Path(__file__).parent; P=A.parent/'app'/'plan_app.html'; t=P.read_text(encoding='utf-8'); d=json.load(open(sys.argv[1]))
def meter(t,marca,cuerpo,antes):
    a,b=f'<!--{marca}-->',f'<!--/{marca}-->'; blo=a+cuerpo+b
    if a in t: i,j=t.index(a),t.index(b)+len(b); return t[:i]+blo+t[j:]
    assert t.count(antes)==1,(marca,t.count(antes)); return t.replace(antes,blo+'\n'+antes)
t=meter(t,'comp-tab','<button role="tab" id="t-comp-ap" aria-controls="comp-ap" aria-selected="false">📷 Comprobar</button>','<button role="tab" id="t-mis" aria-controls="mis" aria-selected="false">')
t=meter(t,'comp-css','<style>\n'+(A/'pestana.css').read_text()+'</style>','<div role="tabpanel" id="hoy" aria-labelledby="t-hoy">')
t=meter(t,'comp-panel','\n'+(A/'pestana.html').read_text(),'<div role="tabpanel" id="mias" aria-labelledby="t-mias" hidden></div>')
datos=json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
t=meter(t,'comp-js','\n<script id="comp-data" type="application/json">'+datos+'</script>\n<script>\n'+(A/'pestana.js').read_text()+'</script>\n','</body></html>')
P.write_text(t,encoding='utf-8'); print('app',len(t)//1000,'KB')
