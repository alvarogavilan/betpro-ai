"""Pago anticipado SIN cubrir. Escrito antes de mirar resultados (23/12/2026).
 Idea: cubrir cuesta comisión + horquilla y retiene ~485 € por cada 100 €. Si la cuota de Bet365 ya está cerca de la justa, la oferta sola la hace ganadora sin cubrir (a cambio de mucha más variación).
 Probabilidad justa p: 1X2 de Pinnacle (hasta may-2024) o de Betfair (desde jul-2024) sin margen (método de potencia), a la MISMA hora que la cuota de Bet365. EV = O·(p + pm) − 1, pm = modelo partido a partido.
 Se cobra O si gana o si va 2 arriba y no gana. ENTRENO 2012-may 2019, ELEGIR ago-2019 a may-2024, EXAMEN jul-2024 en adelante. Cuota temprana en todos; al cierre se da aparte (desde 2019).
 Rejilla: EV mínimo {1,2,3,5,8 %} × cuota máxima {3,5,12}. Se elige la de más €/mes en ELEGIR entre las que dan ROI > 0 con z > 1,65 en ENTRENO y en ELEGIR. Aprueba si el EXAMEN da ROI > 0 con z > 1,65.
 Aviso: el modelo pm (5 coeficientes) se ajustó con partidos hasta may-2024; el EXAMEN no lo ha visto. Uso: python3 sin_cubrir.py <pp.pkl> [salida.pkl]"""
import sys,os,json,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/partido_a_partido.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); exec(s[s.index('import sys'):s.index('F=pd.read_parquet(')])
C=json.load(open(sys.argv[1]+'.json')); P=pd.read_pickle(sys.argv[1]); P=P[P.fecha>='2012-07-01'].reset_index(drop=True)
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy(); F['idx']=np.arange(len(F)); F=F.set_index('idx')
g=lambda c:F[c].reindex(P.partido).astype(float).values if c in F else np.full(len(P),np.nan); loc=(P.lado=='local').values
def uno(pre,suf): h,d,a=g(pre+suf+'H'),g(pre+suf+'D'),g(pre+suf+'A'); return np.where(loc,h,a),d,np.where(loc,a,h)
def potencia(*o):
    q=1/np.array(o); lo,hi=np.full(q.shape[1],.5),np.full(q.shape[1],2.)
    for _ in range(45): m=(lo+hi)/2; b=(q**m).sum(0)>1; lo=np.where(b,m,lo); hi=np.where(b,hi,m)
    return q**((lo+hi)/2)
def pmod(o,ov,un):
    b,x,v=o; t=1/b+1/x+1/v; pw,pl,po=1/b/t,1/v/t,(1/ov)/(1/ov+1/un); ok=np.isfinite(pw)&np.isfinite(po)&(b>1.01); A3=np.full((len(b),3),np.nan); A3[ok]=reparte(pw[ok],po[ok],pl[ok]); an=A3[:,2]; lg=np.log(an/(1-an))
    return 1/(1+np.exp(-(C['b0']+((np.c_[lg,lg**2,loc,np.log(A3[:,0]+A3[:,1]),np.log(pw/(1-pw))]-C['mu'])/C['sd'])@np.array(C['b']))))
def pr(*c):
    v=np.full(len(P),np.nan)
    for x in c: v=np.where(np.isfinite(v),v,g(x))
    return v
ex=(P.fecha>='2024-06-05').values; per=np.where(P.fecha<'2019-07-01','ENTRENO',np.where(~ex,'ELEGIR','EXAMEN')); R={}
for nm,suf,ov,un in(('temprana','',('B365>2.5','Avg>2.5','BbAv>2.5'),('B365<2.5','Avg<2.5','BbAv<2.5')),('cierre','C',('B365C>2.5','AvgC>2.5'),('B365C<2.5','AvgC<2.5'))):
    b=uno('B365',suf); ps,bf=potencia(*uno('PS',suf)),potencia(*uno('BFE',suf)); val=lambda q,o:np.where(np.isfinite(np.array(o)).all(0)&(np.array(o)>1).all(0),q[0],np.nan)
    p=np.where(ex,val(bf,uno('BFE',suf)),val(ps,uno('PS',suf))); p2=np.where(ex,val(ps,uno('PS',suf)),np.nan); pm=pmod(b,pr(*ov),pr(*un))
    d=P[['partido','fecha','Div','lado','gana','y']].assign(per=per,O=b[0],p=p,p2=p2,pm=pm); d['ev']=d.O*(d.p+d.pm)-1; d['ev0']=d.O*d.p-1; d['cobra']=(d.gana|(d.y==1)).astype(int); d['pn']=d.cobra*d.O-1; d['pn0']=d.gana*d.O-1; R[nm]=d[np.isfinite(d.ev)&(d.O>1.05)]
if len(sys.argv)>2: pd.to_pickle(R,sys.argv[2])
def ln(t,z):
    n=len(z)
    if n<30: print(f'  {t:34} n {n}'); return
    ms=(z.fecha.max()-z.fecha.min()).days/30.4; m=z.groupby(z.fecha.dt.to_period('M')).pn.sum(); print(f"  {t:34} n {n:6} ({n/ms:5.1f}/mes) cuota {z.O.mean():.2f} EV {100*z.ev.mean():+.1f}% real {100*z.pn.mean():+.2f}% z {z.pn.mean()/z.pn.std()*n**.5:+.2f} · sin oferta {100*z.pn0.mean():+.2f}% · €/mes a 100 €: EV {100*z.ev.sum()/ms:+.0f} real {100*z.pn.sum()/ms:+.0f} · meses verdes {100*(m>0).mean():.0f}% peor {100*m.min():+.0f} €")
T=R['temprana']; mejor=None
print('TODAS sin elegir:'); [ln(k,T[T.per==k]) for k in('ENTRENO','ELEGIR','EXAMEN')]
print('\nREJILLA (cuota temprana)')
for cm in(3,5,12):
    for e in(.01,.02,.03,.05,.08):
        z=T[(T.ev>=e)&(T.O<=cm)]; a,b=z[z.per=='ENTRENO'],z[z.per=='ELEGIR']; q=lambda v:v.pn.mean()/v.pn.std()*len(v)**.5; ln(f'EV≥{e:.0%} cuota≤{cm} ENTRENO',a); ln(f'EV≥{e:.0%} cuota≤{cm} ELEGIR',b)
        if min(len(a),len(b))>=100 and q(a)>1.65 and q(b)>1.65 and (mejor is None or b.pn.sum()>mejor[0]): mejor=(b.pn.sum(),e,cm)
print('\nELEGIDA:',mejor)
if mejor:
    _,e,cm=mejor; z=T[(T.ev>=e)&(T.O<=cm)]; X=z[z.per=='EXAMEN']; ln('EXAMEN',X); c=R['cierre']; c=c[(c.ev>=e)&(c.O<=cm)]; ln('cierre 2019-may 2024',c[c.per=='ELEGIR']); ln('cierre EXAMEN',c[c.per=='EXAMEN'])
    print(z.groupby(z.fecha.dt.year).agg(n=('pn','size'),ev=('ev','mean'),real=('pn','mean'),sin=('pn0','mean')).mul([1,100,100,100]).round(1).T.to_string())
