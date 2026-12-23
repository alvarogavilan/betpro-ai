"""Corrección: el histórico de Betfair (BFE*) es el precio A FAVOR; en contra cuesta más. Se deduce la horquilla del exceso de la suma 1/cuota del 1X2 (ex): prob. en contra = prob. a favor − k·ex/3.
 k = 2 → precio en contra completo (cogerlo ya) · k = 1 → a mitad de horquilla (pedir y esperar a que lo acepten) · nunca mejor que un salto (k=2) o que el precio a favor (k=1).
Uso: python3 coste_real.py <dir espn> <pp.pkl> <fotos.jsonl>"""
import sys,os; AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/dos_momentos.py').read(); s=s.replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); exec(s[:s.index("TOP=[")])
G=lambda *c: (sum(1/F[k].reindex(P.partido).astype(float) for k in c)-1).clip(lower=0).values
et,ec=G('BFEH','BFED','BFEA'),G('BFECH','BFECD','BFECA')
def L(l,ex,k): b=l+(tick(l) if k==2 else 0); return np.maximum(1/np.maximum(1/l-k*ex/3,1e-3),b)
def sel(O,l,p,c):
    ql,ev,cap,m=regla(O,l,p,c,0); return P.assign(ev=ev,p=p,cap=cap,pn=np.where(P.y==1,ql+O,ql),Oa=O)[m]
def dinero(U,K,tope=100):
    d=U.fecha.dt.dayofweek; U=U.assign(sem=(U.fecha-pd.to_timedelta((d-4)%7,unit='D')).dt.strftime('%G-%V')+np.where(d.isin([4,5,6,0]),'f','e'),ef=U.ev/U.cap); e=r=0
    for _,z in U.sort_values('ef',ascending=False).groupby('sem',sort=False):
        q=K
        for cap,ev,pn in zip(z.cap,z.ev,z.pn):
            st=min(tope,q/cap)
            if st<5: break
            q-=st*cap; e+=st*ev; r+=st*pn
    return e/mes,r/mes
for c in(.05,.02):
    for k,t in((2,'cogiendo el precio en contra'),(1,'pidiendo a mitad de horquilla')):
        a=sel(P.Ot,L(P.Lt,et,k),P.pt,c); b=sel(P.O,L(P.L,ec,k),P.pm,c); u=pd.concat([a,b[~b.index.isin(a.index)]]); print(f'\n## comisión {c:.0%}, {t}'); ln('cierre',b); ln('días antes',a); ln('las dos',u)
        print('   con saldo total de',' · '.join(f"{K} €: esperado {dinero(u,K)[0]:+.0f}, habría dado {dinero(u,K)[1]:+.0f} €/mes" for K in(1000,3000,5000)))
R=[json.loads(l) for l in open(sys.argv[3])]; R=[r for r in R if r.get('lay') and r['b365']<12 and (r.get('fd_edad_h') or 99)<24]; dias=len({r['t'][:10] for r in R}); T=pd.cut(P.O,[1,1.5,2,3,4,6,12]); T=P.groupby(T,observed=True).pm.mean()
for c in(.05,.02):
    ok={}; [ok.setdefault((r['div'],r['fecha'],r['local'],r['lado']),r) for r in R if (lambda q:q+T[r['b365']]*r['b365']>=.01 and q<=.01)(-1+r['b365']/(r['lay']-c)*(1-c))]
    print(f'\nPapel, precio en contra real (Smarkets) y cuota de Bet365 de <24 h, comisión {c:.0%}: {len(ok)} ocasiones distintas de {len({(r["div"],r["fecha"],r["local"],r["lado"]) for r in R})} en {dias} días con fotos → unas {30*len(ok)/dias:.0f} al mes')
