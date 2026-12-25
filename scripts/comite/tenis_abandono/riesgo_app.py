"""Riesgo de retirada por jugador para la calculadora de la app (modelo de retiradas.py; rasgos del día en su media). Inyecta <script id="ten-data"> en plan_app.html.
Uso: python3 -W ignore riesgo_app.py <biblioteca_datos/tenis> <plan_app.html>"""
import sys,os,json,re
AQ=os.path.dirname(os.path.abspath(__file__)); APP=sys.argv[2]; s=open(AQ+'/retiradas.py').read(); sys.argv=['x',sys.argv[1],'','']; exec(s[:s.index("print('peso de cada")])
main=main.sort_values('f'); u=main[main.f>='2025-01-01']; R={}
for p in('w','l'):
    nm=u['winner_name' if p=='w' else 'loser_name']
    for i,(a,t) in enumerate(zip(nm,u.f)):
        if a not in R or t>=R[a][0]: R[a]=(t,u.index[i],p)
Z=X(main.loc[[v[1] for v in R.values()]].assign(p=[v[2] for v in R.values()])); fijo=[NOM.index(x) for x in('se retiró ≤30 d','31-90 d','91-240 d','parado >60 d','parado >150 d','juegos 7 d','juegos 21 d','5 sets','tasa del rival','ronda')]
Zn=(Z-mu)/sd; Zn[:,fijo]=0; r=mod.predict_proba(Zn)[:,1]
L=sorted([[a,round(1000*x),int(m)] for a,x,m in zip(R,r,Z[:,NOM.index('WTA')])],key=lambda x:x[0]); print(len(L),'jugadores · hasta',main.f.max().date(),'· media',round(1000*r.mean())/10,'%'); print('más riesgo:',sorted(L,key=lambda x:-x[1])[:15]); print('menos:',sorted(L,key=lambda x:x[1])[:8])
t=open(APP).read(); t=re.sub(r'<script type="application/json" id="ten-data">.*?</script>\n','',t,flags=re.S); tag='<script type="application/json" id="merc-data">'; assert t.count(tag)==1
t=t.replace(tag,'<script type="application/json" id="ten-data">'+json.dumps(L,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+'</script>\n'+tag); open(APP,'w').write(t)
