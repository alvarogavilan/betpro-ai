"""Pago anticipado mirando las cuotas en DOS momentos. Escrito antes de mirar resultados (23/12/2026).
 Temprana (football-data la recoge días antes: B365H, BFEH…) y cierre (B365CH, BFECH…). Misma regla congelada: modelo partido a partido entrenado hasta mayo de 2024, comisión 5 %, un salto peor,
 EV ≥ 1 % del importe, pérdida normal ≤ +1 %, cuota < 12. Se apuesta la PRIMERA vez que cumple (temprana; si no, cierre). Una por equipo y partido.
 Aprueba si la temprana sola da ROI > 0 con z > 1,65 y la unión gana más al mes que el cierre solo.
 Uso: python3 dos_momentos.py <dir pago_anticipado__espn_*> <pp.pkl de partido_a_partido.py>"""
import sys,os,json,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/partido_a_partido.py').read(); s=s.replace('os.path.abspath(__file__)',"AQ+'/x'"); exec(s[s.index('import sys'):s.index('F=pd.read_parquet(')])
RA=os.path.join(AQ,'..','..','..'); C=json.load(open(sys.argv[2]+'.json')); P=pd.read_pickle(sys.argv[2]); P=P[P.nue].copy()
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy(); F['idx']=np.arange(len(F)); F=F.set_index('idx')
g=lambda c:F[c].reindex(P.partido).astype(float).values; loc=(P.lado=='local').values
b,x,v=np.where(loc,g('B365H'),g('B365A')),g('B365D'),np.where(loc,g('B365A'),g('B365H')); P['Ot']=b; P['Lt']=np.where(loc,g('BFEH'),g('BFEA')); ov,un=g('B365>2.5'),g('B365<2.5'); ov=np.where(np.isfinite(ov),ov,g('Avg>2.5')); un=np.where(np.isfinite(un),un,g('Avg<2.5'))
t=1/b+1/x+1/v; pw,pl,po=1/b/t,1/v/t,(1/ov)/(1/ov+1/un); ok=np.isfinite(pw)&np.isfinite(po)&(b>1.01); A3=np.full((len(P),3),np.nan); A3[ok]=reparte(pw[ok],po[ok],pl[ok]); an=A3[:,2]; lg=np.log(an/(1-an))
X=(np.c_[lg,lg**2,loc,np.log(A3[:,0]+A3[:,1]),np.log(pw/(1-pw))]-C['mu'])/C['sd']; P['pt']=1/(1+np.exp(-(C['b0']+X@np.array(C['b']))))
tick=lambda l: np.select([l<2,l<3,l<4,l<6,l<10],[.01,.02,.05,.1,.2],.5); mes=(P.fecha.max()-P.fecha.min()).days/30.4
def regla(O,L,p,c,nt):
    L=L+nt*tick(L); k=O/(L-c); ql=-1+k*(1-c); ev=ql+p*O; return ql,ev,1+k*(L-1),(L>1.01)&(O<12)&(ev>=.01)&(ql<=.01)
def ln(t,z):
    n=len(z); m=z.groupby(z.fecha.dt.to_period('M')).pn.sum(); print(f"  {t:34} n {n:5} ({n/mes:5.1f}/mes) EV {100*z.ev.mean():+.2f}% real {100*z.pn.mean():+.2f}% z {z.pn.mean()/z.pn.std()*n**.5:+.2f} · salta {100*z.y.mean():.2f}% (esperado {100*z.p.mean():.2f}%) · €/mes a 100 €: EV {100*z.ev.sum()/mes:+.0f} real {100*z.pn.sum()/mes:+.0f} · dinero puesto {100*z.cap.mean():.0f} € · meses verdes {100*(m>0).mean():.0f}%")
TOP=['E0','E1','SP1','D1','I1','F1','P1','N1','SP2','D2','I2','F2','B1','T1','SC0','G1']; print('con cuota temprana en las dos casas',int((P.Lt>1.01).sum()),'de',len(P))
for liga in('todas','16 ligas'):
    for c,nt in((.05,1),(.05,0),(.02,1)):
        Q=P if liga=='todas' else P[P.Div.isin(TOP)]; R={}
        for nm,O,L,p in(('temprana',Q.Ot,Q.Lt,Q.pt),('cierre',Q.O,Q.L,Q.pm)):
            ql,ev,cap,m=regla(O,L,p,c,nt); z=Q.assign(ev=ev,p=p,cap=cap,pn=np.where(Q.y==1,ql+O,ql))[m]; R[nm]=z
        R['las dos (primera que cumple)']=pd.concat([R['temprana'],R['cierre'][~R['cierre'].index.isin(R['temprana'].index)]]); print(f'\n## {liga} · comisión {c:.0%}, {nt} salto peor · coinciden {R["cierre"].index.isin(R["temprana"].index).sum()}')
        for k,z in R.items(): ln(k,z)
        if liga=='todas' and (c,nt)==(.05,1):
            z=R['las dos (primera que cumple)']; print(z.groupby(z.fecha.dt.to_period('Q')).agg(n=('pn','size'),real=('pn','mean')).mul([1,100]).round(1).T.to_string()); z.to_pickle(sys.argv[2]+'.union')
            z=R['temprana']; print('  temprana por diferencia entre casas:'); q=pd.cut(z.ev,[0,.02,.04,.08,9]); print(z.groupby(q,observed=True).agg(n=('pn','size'),ev=('ev','mean'),real=('pn','mean')).mul([1,100,100]).round(1).T.to_string())
