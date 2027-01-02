"""M3: «total a la apertura» congelada (1/01/2027) en football-data con Bet365 previa y de cierre."""
import sys,json; sys.path[:0]=['/home/user/betpro-ai/scripts/comite/ola4/futbol']
from comun import *
from v_ap2 import fuerzas,ev_t,ev_h,inv_t,inv_h
J=json.load(open('/home/user/betpro-ai/scripts/comite/ola4/futbol/congelado_apertura.json'))
T=pd.read_pickle('/home/user/ag_datos/futbol-tiempo/partidos.pkl'); T=T[T['B365C>2.5'].notna()].copy(); n=lambda c:pd.to_numeric(T[c],errors='coerce')
z=pd.DataFrame({'f':pd.to_datetime(T.Date,format='mixed',dayfirst=True).dt.normalize(),'div':T['div'].astype(str),'h':T.local,'a':T.visit,'g':n('gl')+n('gv'),'m':n('gl')-n('gv'),'qo0':n('B365>2.5'),'qu0':n('B365<2.5'),'qoc':n('B365C>2.5'),'quc':n('B365C<2.5'),'sp0':n('AHh'),'qh0':n('B365AHH'),'qa0':n('B365AHA'),'spc':n('AHCh'),'qhc':n('B365CAHH'),'qac':n('B365CAHA')}).dropna(subset=['g']).sort_values('f',kind='stable').reset_index(drop=True); z['to0']=2.5
print(len(z),z.f.min().date(),z.f.max().date(),z['div'].nunique(),'divisiones | margen previo',(1/z.qo0+1/z.qu0-1).mean().round(4),'correlación con el cierre',round(z.qo0.corr(z.qoc),3),'igual al cierre',(z.qo0==z.qoc).mean().round(3))
for s in('0','c'):
    po,_=potencia(z['qo'+s],z['qu'+s]); ph,_=potencia(z['qh'+s],z['qa'+s]); z['lam'+s]=inv_t(np.full(len(z),2.5),po); z['S'+s]=inv_h(z['sp'+s].values,ph,z['lam'+s].values)
z['lam'],z['S']=z.lamc,z.Sc; z['ps'],z['pl'],u,_=fuerzas(z,J['velocidad'],1.); z['uhg'],z['uag']=u[:,1],u[:,3]
MP=dict(E0='eng.1',E1='eng.2',E2='eng.3',E3='eng.4',EC='eng.5',SC0='sco.1',SC1='sco.2',SC2='sco.3',SC3='sco.4',D1='ger.1',D2='ger.2',I1='ita.1',I2='ita.2',SP1='esp.1',SP2='esp.2',F1='fra.1',F2='fra.2',N1='ned.1',B1='bel.1',P1='por.1',T1='tur.1',G1='gre.1')
L=J['media_liga']; z['ml']=z['div'].map(lambda d:L.get(MP.get(d,''),np.nan)).fillna(J['media_resto']); z['dl'],z['ds']=z.pl-z.lam0,z.ps-z.S0
C=['dl','ds','lam0','S0','ml','uhg','uag']; X=z[C].astype(float); ok=X.notna().all(axis=1); p=pd.Series(J['coef']['cte']+X.fillna(0).values@np.array([J['coef'][c] for c in C]),z.index).where(ok)
mv=(z.lam-z.lam0).clip(-1,1); k=ok&mv.notna(); print('previsión del movimiento: R',np.corrcoef(p[k],mv[k])[0,1].round(3),'media prevista',p[k].mean().round(3),'real',mv[k].mean().round(3))
eo,eu=ev_t(z.to0.values,(z.lam0+p).values,z.qo0.values,z.qu0.values); co,cu=ev_t(z.to0.values,z.lam.values,z.qo0.values,z.qu0.values); ro,rl=ah(z.g,-z.to0,z.qo0),ah(-z.g,z.to0,z.qu0); z.assign(eo=eo,eu=eu,co=co,cu=cu,ro=ro,rl=rl,p=p).to_pickle('../m3.pkl')
fm=lambda e:f'n {e[0]} {100*e[1]:+.1f}% z {e[2]:+.2f}'
def sal(k,c,t):
    r=pd.concat([pd.DataFrame({'f':z.f,'r':a,'cl':b,'l':s})[k&(e>=c)] for a,e,b,s in((ro,eo,co,'Más'),(rl,eu,cu,'Menos'))]); w=r.cl.notna()
    print(t,'≥',c,fm(est(r.f,r.r)),'| contra el cierre',fm(est(r.f[w],r.cl[w])),'|',{s:fm(est(x.f,x.r)) for s,x in r.groupby('l')}); return r
A=(z.f<'2023-10-01')&ok; B=(z.f>='2023-10-01')&ok
print('base: Más',fm(est(z.f[A],ro[A])),'Menos',fm(est(z.f[A],rl[A])))
R=sal(A,.02,'EXAMEN jul-2019 a sep-2023'); print('  por año',{y:fm(est(x.f,x.r)) for y,x in R.groupby(R.f.dt.year)}); sal(A,0,'informativo'); sal(B,.02,'informativo oct-2023 a hoy')
