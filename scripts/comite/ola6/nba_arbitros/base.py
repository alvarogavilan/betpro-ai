# Tabla de trabajo (NO calcula ganancias): base.pkl del 26/12 + orden de árbitros, parciales y líneas de la 2.ª mitad (SBR)
import gzip,json,glob,re,sys,numpy as np,pandas as pd
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/sobrerreaccion'); import datos as SB
S='/tmp/claude-0/s/121186258727/scratchpad/'
IGU={'JB DeRosa':'J.B. DeRosa','JD Ralls':'J.D. Ralls','JT Orr':'J.T. Orr','Steve Anderson':'Steven Anderson','Greg Danridge':'Greg Dandridge','Sir Allen Connor':'Sir Allen Conner','John Gobel':'John Goble'}
D=pd.read_pickle('/home/user/ag_datos/basket/base.pkl')['nba']; D=D[D.tipo!=1].copy(); R=[]
for f in sorted(glob.glob(S+'nba/base/espn/nbaest__espn_nba_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); e=r['eq']
        if 'home' not in e: continue
        o=sorted([(x.get('ord') or 9,' '.join(x['n'].split())) for x in r.get('ofic') or [] if x.get('n')]); n=[]
        for _,x in o:
            x=IGU.get(x,x)
            if x not in n: n.append(x)
        g=lambda s:[SB.num(x) for x in (e[s].get('lin') or [])]
        h,a=g('home'),g('away'); ok=len(h)>=4 and len(a)>=4
        R.append(dict(id=r['id'],refs=n[:3],jefe=bool(o) and o[0][0]==1,h1=sum(h[:2]) if ok else np.nan,a1=sum(a[:2]) if ok else np.nan))
R=pd.DataFrame(R).drop_duplicates('id'); D=D.drop(columns='refs').merge(R,on='id',how='left')
Q=[]   # línea 2H de SBR
for f in sorted(glob.glob(S+'vp/sbr/sbr_html/nba-odds-*.html')):
    y,_=SB._temp_de(f); x=SB._tabla_html(f); x['fe']=SB.fechas(x.Date,y,_)
    for a,b in SB.pares(x):
        u,v=SB.num(a['2H']),SB.num(b['2H']); pv,pl=SB.num(a.Final),SB.num(b.Final)
        if u!=u or v!=v or pv!=pv or pl!=pl or pd.isna(a.fe): continue
        to,sp=(u,-v) if u>v else (v,u)          # visitante con el total → el local es el favorito
        if 80<=to<=140 and abs(sp)<=20: Q.append(dict(k=f'{a.fe:%Y%m%d}_{int(pl)}_{int(pv)}',to2=to,sp2=sp))
Q=pd.DataFrame(Q).drop_duplicates('k',keep=False); D=D.merge(Q,on='k',how='left')
D=D.sort_values(['fecha','t']).reset_index(drop=True); D.to_pickle('D.pkl')
print(len(D),'línea 2H',D.to2.notna().groupby(D.temp).sum().to_dict())
d=D[D.to2.notna()]; p2=d.pts-d.h1-d.a1; print('2H real−línea media/desv',(p2-d.to2).agg(['mean','std']).round(2).to_dict(),'hcap 2H',((d.ph-d.h1)-(d.pa-d.a1)+d.sp2).agg(['mean','std']).round(2).to_dict(),'corr signo',np.corrcoef(d.sp2,(d.ph-d.h1)-(d.pa-d.a1))[0,1].round(3))
# ¿el 1.º de la lista es el jefe?: partidos previos medios de cada puesto
H={}; c=[]
for rr in D.refs:
    if isinstance(rr,list) and len(rr)==3: c.append([H.get(x,0) for x in rr])
    for x in rr if isinstance(rr,list) else []: H[x]=H.get(x,0)+1
c=np.array(c); print('veteranía media por puesto, por tercios de la historia',[c[i:i+len(c)//3].mean(0).round() .tolist() for i in (0,len(c)//3,2*len(c)//3)]); print('árbitros',len(H),'≥60:',sum(v>=60 for v in H.values()))
