"""Lanzador titular de penaltis → Marca, con DraftKings. Uso: python3 -I lanzador.py <dir tarj_mercado> <dk.gz> <sus.gz> <dir tm>"""
import sys,gzip,json,glob,unicodedata,numpy as np,pandas as pd
from collections import defaultdict,Counter
A,DK,SU,TM=sys.argv[1:5]; J=lambda f:[json.loads(l) for l in gzip.open(f,'rt')]
def corre(S,D):
    pen=defaultdict(list); gol=Counter(); npg=Counter(); R=[]
    for d in sorted(S.values(),key=lambda d:d['f']):
        eq={x[0]:x[3] for x in d['j']}; go={x[0]:(x[12] or 0) for x in d['j']}; su={x[7]:x[0] for x in d['j'] if x[4]==0 and x[7]}; o={}; oa={}
        for p in D.get(d['ev'],{}).get('ps') or []:
            if p['k']=='Anytime Goalscorer' and p.get('a'):
                if (p.get('current') or {}).get('over'): o[p['a']]=p['current']['over']
                if (p.get('open') or {}).get('over'): oa[p['a']]=p['open']['over']
        T={c:Counter(v[-5:]).most_common(1)[0] for c,v in pen.items() if v}
        for x in d['j']:
            if x[4]==1 and x[0] in o: t=T.get(x[3]); R.append((d['ev'],pd.Timestamp(d['f']),d['l'],x[0],x[1],x[5],o[x[0]],oa.get(x[0],np.nan),int(go[x[0]]>0),bool(t and t[0]==x[0] and t[1]>=2),len(o),int(go[x[0]]>0 or go.get(su.get(x[0]),0)>0),gol[x[0]],npg[x[0]],o[x[0]]==min(o[y[0]] for y in d['j'] if y[4]==1 and y[0] in o and y[3]==x[3])))
        for x in d['j']: gol[x[0]]+=go[x[0]]; npg[x[0]]+=go[x[0]]
        for m,k,js in d.get('g') or []:
            if 'penalty' in k and js: npg[js[0]]-=1
            if 'penalty' in k and js and js[0] in eq: pen[eq[js[0]]].append(js[0])
    R=pd.DataFrame(R,columns='ev f l a nom pos o oa y tl no ys gol npg pri'.split()); return R[R.o.between(1.05,60)].reset_index(drop=True)
def ver(n,R,m,c='o'):
    R=R[R[c].between(1.05,60)]; b=pd.cut(R[c],[1,1.7,2.2,2.8,3.5,4.5,6,8,12,20,61]); ey=R.y.groupby(b,observed=True).transform('mean'); p=pd.Series(np.where(R.y==1,R[c]-1,-1.),R.index); m=m.reindex(R.index); x=R[m]; e=ey[m]; q=p[m]
    if len(x)<5: print(n,'n',len(x)); return
    print(f'{n:44} n {len(x):5} marca {x.y.mean():.3f} (misma cuota {e.mean():.3f}, cociente {x.y.sum()/e.sum():.2f}, z {(x.y-e).sum()/np.sqrt((e*(1-e)).sum()):+.2f}) cuota mediana {x[c].median():.2f} ROI {100*q.mean():+.1f} % z {q.mean()/q.std()*len(x)**.5:+.2f} · 50 €: {50*q.sum():+.0f} € · 3 % peor {100*(q.mean()-.03*(x.y*x[c]).mean()):+.1f} %')
S1={d['ev']:d for f in glob.glob(A+'/hist_*.gz') for d in J(f)}; D1={d['ev']:d for f in glob.glob(A+'/dk_*.gz') for d in J(f)}; R1=corre(S1,D1)
print('CONFIRMACIÓN mar-jul 2026: titulares con cuota',len(R1),R1.f.min(),R1.f.max(),dict(R1.l.value_counts().head(8))); ver('todos',R1,R1.o>0); ver('lanzador titular (última cuota)',R1,R1.tl); ver('lanzador titular (apertura)',R1,R1.tl,'oa')
S2={d['ev']:d for d in J(SU)}; D2={d['ev']:d for d in J(DK)}; R2=corre(S2,D2); print('\nDESCUBRIMIENTO ago-dic 2026 (ya visto):',len(R2)); ver('lanzador titular (última cuota)',R2,R2.tl); ver('lanzador titular (apertura)',R2,R2.tl,'oa')
for a,b in((1,2.2),(2.2,3.5),(3.5,60)): ver(f'  cuota {a}-{b} descubrimiento',R2,R2.tl&R2.o.between(a,b,inclusive='left')); ver(f'  cuota {a}-{b} confirmación',R1,R1.tl&R1.o.between(a,b,inclusive='left'))
RR=pd.concat([R1,R2],ignore_index=True); print('\nLAS DOS JUNTAS (2026)'); ver('lanzador titular',RR,RR.tl); G5=('eng.1','esp.1','ita.1','ger.1','fra.1'); ver('  cinco grandes',RR,RR.tl&RR.l.isin(G5)); ver('  resto',RR,RR.tl&~RR.l.isin(G5))
x=RR[RR.tl]; q=np.where(x.y==1,x.o-1,-1.); print(x.assign(q=q,mes=x.f.dt.strftime('%Y-%m')).groupby('mes').q.agg(['size','sum','mean']).round(2).T.to_string())
# controles descriptivos: ¿es el penalti o es que es la estrella?
D9=~RR.tl; ver('control: el de menor cuota de su equipo, no lanzador',RR,D9&RR.pri); ver('control: ≥ 4 goles sin penalti, no lanzador',RR,D9&(RR.npg>=4)); ver('lanzador que además es el de menor cuota',RR,RR.tl&RR.pri); ver('lanzador que NO es el de menor cuota',RR,RR.tl&~RR.pri); ver('lanzador con ≤ 2 goles de jugada',RR,RR.tl&(RR.npg<=2)); ver('lanzador con ≥ 3 goles de jugada',RR,RR.tl&(RR.npg>=3))
r=RR[RR.tl]; q=np.where(r.ys==1,r.o-1,-1.); print(f"con Sustituto+ (cuenta el gol de su sustituto), a cuota DraftKings: marca {r.ys.mean():.3f} ROI {100*q.mean():+.1f} % z {q.mean()/q.std()*len(q)**.5:+.2f} · 50 €: {50*q.sum():+.0f} € · con la cuota un 5 % peor {100*((q+1).mean()*.95-1):+.1f} %")
print('acierto por meses y nº de partidos distintos',r.ev.nunique(),'jugadores',r.a.nunique()); t=r.assign(q=np.where(r.y==1,r.o-1,-1.)).groupby('a').q.sum().sort_values(); print('sin los 3 mejores jugadores: ROI %+.1f %%'%(100*(t.iloc[:-3].sum()/(len(r)-r.a.isin(t.index[-3:]).sum()))))
