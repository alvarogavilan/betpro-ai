import sys,re,json,gzip,collections,numpy as np,pandas as pd; from datetime import datetime,timezone,timedelta; from zoneinfo import ZoneInfo
A='/home/user/ag_datos/asia/'; D=pd.read_pickle(A+'asia.pkl'); O=D[D.ab&D.Ta.notna()].copy(); z=lambda s:f'{s.mean():+.2f} z {s.mean()/s.std()*len(s)**.5:+.1f} n {len(s)}'
def aprende(M):
    b=np.polyfit(M.Ta,M.res,1)[0]; C={}
    for e,g in M.groupby('est'):
        if len(g)<150: continue
        X=np.c_[g.wu,g.wv]; C[e]=np.linalg.solve(X.T@X+np.eye(2)*3e4*len(g)/400,X.T@(g.res-b*g.Ta))
    return b,C
def prev(M,mod): b,C=mod; return np.array([b*r.Ta+(C[r.est][0]*r.wu+C[r.est][1]*r.wv if r.est in C else 0) for r in M.itertuples()])
m=aprende(O[O.y<=2020]); t=O[(O.y>=2021)&(O.y<=2025)]; p=prev(t,m); print('temperatura',round(m[0],3),'| corr 2021-25',np.corrcoef(p,t.res)[0,1].round(3),'pendiente',np.polyfit(p,t.res,1)[0].round(2)); ok=[]
for c in(.3,.4,.5,.6):
    a,b=t.res[p>=c],t.res[p<=-c]; q=all(len(s)>20 and s.mean()*g>=.6 and s.mean()*g/s.std()*len(s)**.5>=2 for s,g in((a,1),(b,-1))); ok+=[c]*q; print('corte',c,'alto',z(a),'| bajo',z(b),'CUMPLE' if q else '')
if ok and 'abrir' in sys.argv:
    c=ok[0]; m=aprende(O[O.y<=2025]); H=O[O.y==2026].copy(); H['P']=prev(H,m)
    src=open('/home/user/betpro-ai/scripts/comite/hockey_beisbol/asia.py').read(); CO=eval('dict('+re.search(r"CO = \{(.*?)\n      'kbo'",src,re.S).group(1).replace("'npb': ","npb=").rstrip(', \n')+')'); CO['kbo']=eval(re.search(r"'kbo': (dict\(.*?\))\}",src).group(1)); K=[]
    for lg,f in(('kbo','KXKBOTOTAL'),('npb','KXNPBTOTAL')):
        E=collections.defaultdict(list); co=CO[lg]; G=H[H.liga==lg]; ix=collections.defaultdict(list)
        for i,r in G.iterrows(): ix[(r.t.date(),frozenset((r['loc'],r.vis)))].append((i,r.t))
        for l in gzip.open(A+f'hockeybeis__kalshi_{f}.jsonl.gz','rt'): r=json.loads(l); E[r['event_ticker']].append(r)
        for ev,R in E.items():
            x=re.search(r'-(\d{2}[A-Z]{3}\d{2})(\d{4})?([A-Z]+?)(G?\d)?$',ev); eq=x[3]; par=[(eq[:i],eq[i:]) for i in range(2,len(eq)-1) if eq[:i] in co and eq[i:] in co]
            if not par or not x[2]: continue
            t_=datetime.strptime(x[1].title()+x[2],'%y%b%d%H%M').replace(tzinfo=ZoneInfo('America/New_York')); g=[a for a in ix.get((t_.astimezone(timezone(timedelta(hours=9))).date(),frozenset(co[y] for y in par[0])),[]) if abs((a[1]-t_).total_seconds())<5400]
            if len(g)!=1: continue
            i,ti=g[0]; t0=min(ti,t_).timestamp(); o=[]
            for r in R:
                v=[y for y in r['velas'] or [] if y[0]<=t0 and y[1] and y[2] and y[2]<1]
                if v: o.append((abs((v[-1][1]+v[-1][2])/2-.5),r['floor_strike'],v[-1][1],v[-1][2]))
            if not o: continue
            _,k,bid,ask=min(o); tot=H.at[i,'R']; fee=lambda q:q+.07*q*(1-q); K.append(dict(i=i,k=k,P=H.at[i,'P'],Ta=H.at[i,'Ta'],d=tot-k,t=ti,lg=lg,mid=(bid+ask)/2,mk=(tot>k)/fee(ask)-1,ek=(tot<k)/fee(1-bid)-1))
    K=pd.DataFrame(K); K['dia']=K.t.map(lambda t:str(t.date())); print('2026 abiertos con precio',len(K),'corte',c,'corr P con carreras−línea',np.corrcoef(K.P,K.d)[0,1].round(3),'pendiente',np.polyfit(K.P,K.d,1)[0].round(2))
    def r(x,s): 
        if len(x)<5: return f'n {len(x)}'
        g=pd.Series(np.where(x.d*s>0,.87,-1.),x.index); m_=g.mean(); e=(g-m_).groupby(x.dia).sum(); return f'n {len(x)} gana {100*(x.d*s>0).mean():.1f}% a 1,87 {100*m_:+.1f}% z {m_*len(x)/np.sqrt((e**2).sum()):.2f} | Kalshi {100*x["mk" if s>0 else "ek"].mean():+.1f}% | carreras−línea {x.d.mean():+.2f} | precio medio Más {x.mid.mean():.2f}'
    a,b=K[K.P>=c],K[K.P<=-c]; print('Más',r(a,1)); print('Menos',r(b,-1)); J=pd.concat([a.assign(d=a.d),b.assign(d=-b.d,mk=b.ek)]); print('JUNTAS',r(J,1)); print('control todo Más',r(K,1),'\ncontrol todo Menos',r(K,-1)); print({l:r(J[J.lg==l],1) for l in('kbo','npb')}); K.to_pickle(A+'k26.pkl')
