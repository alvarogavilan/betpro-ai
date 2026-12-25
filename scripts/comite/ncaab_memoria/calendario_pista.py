import sys,json,pandas as pd,numpy as np
S='/tmp/claude-0/s/121186258727/scratchpad'; sys.argv=['x','/home/user/datos_bh/ncaab.pkl']; exec(compile(open('/home/user/betpro-ai/scripts/comite/ncaab_memoria/memoria.py').read().split("if __name__")[0],'m','exec'))
D['p']=memo(s('sede').where(D.neu),730,10); P=D[(D.p<=-3.19)&(D.fecha>='2025-09-01')]; d=P.pts-P.to; sf=np.where(d<4,.55,np.where(d==4,0,-1.))
Y=pd.DataFrame(dict(f=P.fecha.dt.strftime('%Y-%m-%d').values,t='p',u=P.uM.values,s=sf,d=d.values)); X=pd.read_pickle(S+'/X.pkl'); print(Y.groupby(Y.f.str[:7]).agg(n=('u','size'),g=('u',lambda v:(v>0).sum()),e=('u','sum'),s=('s','sum')))
Y.to_pickle(S+'/Y.pkl'); Z=pd.concat([X,Y]); w={'v':100,'a':50,'p':50}
for c in('u','s'):
    for nom,z in(('viento+árbitros',Z[Z.t!='p']),('con la pista',Z)):
        e=(z[c]*z.t.map(w)); dd=e.groupby(z.f).sum(); me=e.groupby(z.f.str[:7]).sum(); print(c,nom,len(z),f'días verdes {100*(dd>0).mean():.0f}% de {len(dd)} total {e.sum():+.0f} meses verdes {(me>0).sum()}/{len(me)}')
