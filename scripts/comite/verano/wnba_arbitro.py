"""Estudio C: WNBA, árbitro con memoria propia. Uso: python3 wnba_arbitro.py <dir con nbaest__espn_wnba_*>"""
import sys,os,re,types,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
A=os.path.dirname(os.path.abspath(__file__)); P=os.path.join(A,'..','basket_pistas'); sys.path.insert(0,P); from motor import *
# carga() y linea() de basket_pistas/base.py sin ejecutar el resto
s=open(P+'/base.py').read(); s=s[:s.index('\n\nN = carga')].replace("import datos as SB","").replace("DN, DW, DS, OUT = sys.argv[1:5]","").replace("num = SB.num","num = lambda x: float(x) if x not in (None, '') and str(x).replace('.','',1).replace('-','',1).replace('+','',1).isdigit() else float('nan')")
B={'__file__':P+'/base.py'}; exec(compile(s,'base','exec'),B); W=B['carga'](sys.argv[1]+'/nbaest__espn_wnba_*.jsonl.gz',(2,3))
W.loc[~W.to.between(120,210),['to','sp']]=np.nan
for c in('qo','qu','qh','qa'): W[c]=W[c].where(W[c].between(1.7,2.2),1.909)
D=apuestas(W); D['f']=np.where(D.temp<=2021,1,np.where(D.temp<=2023,2,3)); D=D.reset_index(drop=True); D['nr']=D.refs.map(len); print('partidos',len(D),'con línea',D.to.notna().groupby(D.temp).sum().to_dict(),'con trío',(D.nr>=3).mean().round(3),'árbitros distintos',len({r for x in D.refs for r in x}))
H={}
def mem(val,vm,K):
    """suma de la memoria encogida de los tres; solo días anteriores"""
    H={}; o=np.full(len(D),np.nan); nn=np.zeros(len(D)); v=val.values
    for d,ix in D.groupby('dia').indices.items():
        for i in ix:
            r=D.refs[i][:3]
            if len(r)==3:
                x=0; k=0
                for a in r: S,M,q=H.get(a,(0,0,d)); w=.5**((d-q)/vm); x+=S*w/(M*w+K); k+=M<20
                o[i]=x; nn[i]=k
        for i in ix:
            if v[i]==v[i]:
                for a in D.refs[i][:3]: S,M,q=H.get(a,(0,0,d)); w=.5**((d-q)/vm); H[a]=(S*w+v[i],M*w+1,d)
    return o,nn
for K in(20,60):
    for vm in(1e9,730): p,nn=mem(D.z,vm,K); m=D.to.notna()&~np.isnan(p); print('corr memoria trío con residuo, fases 1 y 2',[round(np.corrcoef(p[m&(D.f==f)],D.z[m&(D.f==f)])[0,1],3) for f in(1,2)]); cola(f'trío puntos K{K} {"730 d" if vm<1e8 else "sin olvido"}',D,p,siempre=True)
for nom,c in(('tiros libres','fta'),('faltas','fou')):
    t=D[c+'_h']+D[c+'_a']; e=[]
    for a,b in(('h','h'),('a','a')): pass
    # lo que suelen provocar los dos equipos: media de los partidos anteriores de cada uno
    HH={}; ex=np.full(len(D),np.nan)
    for d,ix in D.groupby('dia').indices.items():
        for i in ix:
            x=[HH.get(D[k][i],(0,0)) for k in('h','a')]
            if min(q[1] for q in x)>=5: ex[i]=np.mean([q[0]/q[1] for q in x])
        for i in ix:
            if t[i]==t[i]:
                for k in('h','a'): S,M=HH.get(D[k][i],(0,0)); HH[D[k][i]]=(S*.97+t[i],M*.97+1)
    p,_=mem(t-ex,1e9,20); cola(f'trío {nom} K20',D,p,siempre=True)
p,nn=mem(D.z,1e9,20); s=(D.nr>=3)&(nn>=2); fila('trío con ≥2 nuevas (<20)',D,s,'uO',siempre=True); fila('trío con ≥2 nuevas (<20)',D,s,'uM',siempre=True); fin()
