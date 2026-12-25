"""Segundo examen a ciegas con pesos.json fijo. Uso: python3 -W ignore examen2.py <dk.jsonl.gz> <hist.jsonl.gz>"""
import os,sys
D=os.path.dirname(os.path.abspath(__file__)); src=open(D+'/modelo.py').read(); exec(src.split("for (mk,cual),d in R.groupby")[0].replace("if len(sys.argv)>3: R=R[R.mk.isin(sys.argv[3].split(','))]",""))
W=json.load(open(D+'/pesos.json')); R=R[(R.cual=='current')&R.mk.isin(W)]; print('partidos',R.ev.nunique(),R.f.min(),R.f.max(),R.l.value_counts().to_dict())
w=np.array([W[m] for m in R.mk]); s=w[:,0]+w[:,1]*lg(1/R.o)+w[:,2]*lg(R.pA)+w[:,3]*R.resto+w[:,4]*(R.t==1)+w[:,5]*R.nh.clip(upper=8)/8; R['pf']=1/(1+np.exp(-s)); R['v']=R.pf*R.o; R['mes']=R.f.str[:7]
r=lambda d,y:roi(d,y)[0] if len(d) else 'n 0'
q=R[(R.mk=='fueras de juego')&(R.v>=1.05)]; print('PRINCIPAL fueras de juego ≥1,05: con Sustituto+',r(q,'A'),'| sin',r(q,'solo'),'| cuota media',round(q.o.mean(),2),'acierta',round(q.A.mean(),3),'previsto',round(q.pf.mean(),3))
for m,d in q.groupby('mes'): print('   ',m,r(d,'A'))
for lo,hi in((1,3),(3,6),(6,16)): d=q[(q.o>=lo)&(q.o<hi)]; print('    cuota',lo,hi,r(d,'A'),'| sin',r(d,'solo'))
print('secundario'); 
for mk,d in R.groupby('mk'):
    c=' '.join(f'{a:.0%}→{b:.0%}' for a,b in d.groupby(pd.qcut(d.pf,5,duplicates='drop'),observed=True).agg(a=('pf','mean'),b=('A','mean')).values); print(mk,'todas',r(d,'A'),'| ≥1,00',r(d[d.v>=1],'A'),'| ≥1,05',r(d[d.v>=1.05],'A'),'| calibración',c)
