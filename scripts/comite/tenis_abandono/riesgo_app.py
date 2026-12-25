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
# ligas menores (Challenger, WTA 125, ITF, previas): modelo propio, jugadores con ≥5 partidos desde 2025
lv=M.tourney_level.astype(str); men=M[~M.index.isin(main.index)]; tr=lados(men[(men.f>='2012-01-01')&(men.f<'2019-01-01')]).sample(200000,random_state=1); XT2=X(tr); mu2,sd2=XT2.mean(0),XT2.std(0)+1e-9; mod2=LogisticRegression(C=.3,max_iter=500).fit((XT2-mu2)/sd2,tr.y)
um=M[M.f>='2025-01-01'].sort_values('f'); R2={}; nv=defaultdict(int)
for i,w,l,t in zip(um.index,um.winner_name,um.loser_name,um.f):
    for a,q in((w,'w'),(l,'l')): R2[a]=(t,i,q); nv[a]+=1
R2={a:v for a,v in R2.items() if nv[a]>=5 and a not in R}; Z2=X(M.loc[[v[1] for v in R2.values()]].assign(p=[v[2] for v in R2.values()])); Zm=(Z2-mu2)/sd2; Zm[:,fijo]=0; r2=mod2.predict_proba(Zm)[:,1]
L=[[a,round(1000*x),int(m)] for a,x,m in zip(R2,r2,Z2[:,NOM.index('WTA')])]; print('de ligas menores:',len(L),'· media',round(1000*r2.mean())/10,'%')
L=sorted(L+[[a,round(1000*x),int(m)] for a,x,m in zip(R,r,Z[:,NOM.index('WTA')])],key=lambda x:x[0]); print(len(L),'jugadores · hasta',main.f.max().date(),'· media',round(1000*r.mean())/10,'%'); print('más riesgo:',sorted(L,key=lambda x:-x[1])[:15]); print('menos:',sorted(L,key=lambda x:x[1])[:8])
t=open(APP).read(); t=re.sub(r'<script type="application/json" id="ten-data">.*?</script>\n','',t,flags=re.S); tag='<script type="application/json" id="merc-data">'; assert t.count(tag)==1
t=t.replace(tag,'<script type="application/json" id="ten-data">'+json.dumps(L,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+'</script>\n'+tag); open(APP,'w').write(t)
