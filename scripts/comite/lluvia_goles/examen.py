"""Examen de la lluvia prevista (PROTOCOLO.md). Uso: examen.py <futbol_tiempo.csv.gz> <fd_europa.parquet> <gfs.jsonl>"""
import sys,os,io,json,contextlib
AQ=os.path.dirname(os.path.abspath(__file__)); sg=open(AQ+'/../viento_futbol_betfair/goles.py').read().replace("os.path.dirname(os.path.abspath(__file__))+'/estudio.py'","AQ+'/../viento_futbol_betfair/estudio.py'")
s0=open(AQ+'/../viento_futbol_betfair/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()):
    exec(s0[:s0.index("print(len(T)")].replace("T=T.merge(F","T['i']=T.index; T=T.merge(F",1)); exec(sg[sg.index("from math import exp"):sg.index("for n,m in(('viento 0-10'")])
P=pd.DataFrame([x for l in open(sys.argv[3]) for x in json.loads(l)['o']]).set_index('i'); T=T.join(P[['ll','mx']],on='i'); T=T[T.ll.notna()].copy(); T['f']=np.where(T.fecha<'2023-07-01','EL','CI')
c=T.groupby(['div','f']).apply(lambda d:d.g.sum()/d.l0.sum()); T['l0']*=[c[(a,b)] for a,b in zip(T['div'],T.f)]
z=lambda v:v.mean()/(v.std()/len(v)**.5) if len(v)>9 else np.nan
def gol(q): return f"goles {100*(q.g.sum()/q.l0.sum()-1):+5.1f}% z {(q.g-q.l0).sum()/((q.g-q.l0)**2).sum()**.5:+.2f}" if len(q) else 'goles -'
def ap(q,col,com=0):
    q=q[q[col]>1.01]; x=np.where(q.y==0,(q[col]-1)*(1-com),-1.); return x
def fila(n,q):
    t=f'{n:30s} n {len(q):5d} {gol(q)}'
    for nm,col,com in(('B365','B365C>2.5',0),('Pinn','PC>2.5',0),('previa B365','B365>2.5',0),('Betfair 5%','BFEC>2.5',.05)):
        x=ap(q,col,com)
        if len(x)>9: t+=f' | {nm} n {len(x)} {100*x.mean():+.1f}% z {z(x):+.2f}'
    print(t+f' | acierta {(q.y==0).mean():.1%}')
print('partidos',len(T),T.f.value_counts().to_dict(),'días',T.fecha.dt.date.nunique()); r=T[T.lluvia.notna()]; print('correlación prevista-medida',round(r.ll.corr(r.lluvia,method='spearman'),2)); print(pd.crosstab(pd.cut(r.ll,[-1,0,.5,1,2,3,5,99]),pd.cut(r.lluvia,[-1,0,1,2,5,99])).to_string())
B=[]
for f in('EL','CI'):
    print(f'\n{f}'); D=T[T.f==f]; fila('seco (<0,1)',D[D.ll<.1])
    for u in(1,2,3,4,5):
        q=D[D.ll>=u]; fila(f'prevista ≥{u} mm',q)
        if f=='EL': x=ap(q,'B365C>2.5'); B.append((x.sum() if len(x)>=60 else -9e9,u))
    if f=='EL': U=max(B)[1]; print('ELEGIDO: ≥',U,'mm')
D=T[T.f=='CI']; q=D[D.ll>=U]; a,b=ap(q,'B365C>2.5'),ap(q,'BFEC>2.5',.05); e=T[(T.f=='EL')&(T.ll>=U)]; gg=lambda q:q.g.sum()>q.l0.sum()
ok=gg(e) and gg(q) and a.mean()>0 and (z(a)>1.65 or z(b)>1.65); print('\nCIEGO con el umbral elegido →','APRUEBA' if ok else 'NO APRUEBA')
print('\nPARTE VIRGEN (sin dato de estación)'); V=T[T.lluvia.isna()]
for u in(1,2,3,5): fila(f'  ≥{u} mm todo',V[V.ll>=u])
print('\nSECUNDARIO'); fila('máximo de la zona ≥5',T[T.mx>=5]); fila('≥2 prevista y ≥2 medida',T[(T.ll>=2)&(T.lluvia>=2)]); fila('<0,5 prevista y ≥3 medida',T[(T.ll<.5)&(T.lluvia>=3)]); fila('≥2 prevista y <0,5 medida',T[(T.ll>=2)&(T.lluvia<.5)]); fila('≥2 con ≥12 °C',T[(T.ll>=2)&(T.temp>=12)]); fila('medida ≥5 (la pista)',T[T.lluvia>=5])
q=T[T.ll>=U]; print('por temporada:',' · '.join(f"{k}: n {len(v)} {100*(v.g.sum()/v.l0.sum()-1):+.0f}%" for k,v in q.groupby(np.where(q.fecha.dt.month>=7,q.fecha.dt.year,q.fecha.dt.year-1)))); print('al mes:',round(len(q)/65,1))
