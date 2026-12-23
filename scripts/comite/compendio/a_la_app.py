"""Pasa salida_5.json a la app (sección «Todo junto en 2027»). La columna «Hoy» lleva las cifras exactas del viento NFL. Uso: python3 a_la_app.py"""
import json,os
A=os.path.dirname(os.path.abspath(__file__)); D=json.load(open(A+'/salida_5.json')); X={1:18,9:55,10:59,11:59,12:58}; d={'s':{},'p':D['pistas']}
for k in('1000','3000','5000','10000'):
    f=.5 if k=='1000' else 1; m=[list(D[k]['mes'][str(i)]) for i in range(1,13)]
    for i,x in enumerate(m): x[0]=round(X.get(i+1,0)*f)
    m[0][1]=m[0][0]; d['s'][k]=dict(m=m,a=D[k]['anual'],v=D[k]['verde'],lo=D[k]['p10'],hi=D[k]['p90'],d=round(249*f))
p=A+'/../app/plan_app.html'; s=open(p).read(); a=s.index("var D = ",s.index("// Compendio (scripts/comite"))+8; n=json.JSONDecoder().raw_decode(s[a:])[1]; open(p,'w').write(s[:a]+json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+s[a+n:])
