# hechos con marcador, SOLO hasta el 11/12 (el CIEGO sigue sin abrir)
import sys; sys.path.insert(0,'/home/user/ag_datos/ola5/ebasket/prog')
from madden_base import *
L=[r for r in base() if r['t']<c(12,12) and len(r['hq'])>=4]; e=np.array([r['t']>=c(11,11) for r in L]); H=np.array([r['hq'][:4] for r in L],float); A=np.array([r['aq'][:4] for r in L],float); M=H-A; T=(H+A); y=np.array([r['ga'] for r in L]); print(len(L),'ENTRENO',(~e).sum(),'total medio %.1f'%T.sum(1).mean(),'prórroga %.3f'%np.mean([len(r['hq'])>4 for r in L]))
for k,n in((1,'Q1'),(2,'descanso'),(3,'Q3')):
    d=M[:,:k].sum(1)
    for lo,hi in((1,3),(4,7),(8,14),(15,99)):
        m=(abs(d)>=lo)&(abs(d)<=hi); w=np.where(d>0,y,1-y); 
        if m.sum()>=40: p=w[m].mean(); s=(p*(1-p)/m.sum())**.5; print(n,f'por {lo}-{hi}: gana {100*w[m&~e].mean():.1f}% ({(m&~e).sum()}) / {100*w[m&e].mean():.1f}% ({(m&e).sum()}) · cuota mín. {1/p:.2f} (prudente {1/(p-1.64*s):.2f})')
mu=T.sum(1)[~e].mean()
for k,n in((1,'Q1'),(2,'descanso')):
    ya=T[:,:k].sum(1); re=T.sum(1)-ya; fr=(T[:,k:].sum(1))[~e].mean(); 
    for lb,m in(('0 puntos' if k==1 else '≤ 7',ya<=(0 if k==1 else 7)),('≥ 7' if k==1 else '≥ 20',ya>=(7 if k==1 else 20))): print(n,lb,'resto medio',re[m&~e].mean().round(1),re[m&e].mean().round(1),'media general',re[~e].mean().round(1),re[e].mean().round(1),'n',(m&~e).sum(),(m&e).sum())
def rep(nm,v,s=0,mn=40):
    g=collections.defaultdict(lambda:([],[]))
    for i,r in enumerate(L):
        g[r['a']][int(e[i])].append(v[i]); g[r['b']][int(e[i])].append(-v[i] if s else v[i])
    Q=np.array([(np.mean(a),np.mean(b),np.std(a)/len(a)**.5) for a,b in g.values() if min(len(a),len(b))>=mn]); print(f'{nm:34s} jugadores {len(Q)} corr {np.corrcoef(Q[:,0],Q[:,1])[0,1]:+.2f} dispersión/azar {Q[:,0].std()/Q[:,2].mean():.2f}')
rep('total de puntos',T.sum(1)); rep('final a ≤ 3',abs(M.sum(1))<=3); rep('final a ≤ 7',abs(M.sum(1))<=7); rep('prórroga',np.array([len(r['hq'])>4 for r in L])*1.); rep('último cuarto: diferencia',M[:,3]-M.sum(1)/4,1); rep('remonta al descanso',np.where(M[:,:2].sum(1)!=0,(np.sign(M[:,:2].sum(1))!=np.where(y==1,1,-1))*1.,.0))
