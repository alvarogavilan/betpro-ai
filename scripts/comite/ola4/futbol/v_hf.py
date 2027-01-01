import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
import comun
comun.FASES.update(F6=('2022-07-01','2023-07-01'),F7=('2025-01-01','2026-01-01'))
A=pd.read_pickle(O+'ap.pkl');A['m']=A.ph-A.pa;A['g']=A.ph+A.pa
FU={'Bet 365','Betradar','bloomberg','numberfire','teamrankings','accuscore','numberFire','accuScore','TeamRankings','consensus','Consensus'}
B=A[~A.casa.isin(FU)&(A.f>='2019-07-01')&(A.f<'2024-07-01')].copy()
B.loc[(B.to<=.5)|(B.to>7),'to']=np.nan;B.loc[B.sp.abs()>4,'sp']=np.nan
B['pO'],B['pU']=potencia(B.qo,B.qu);B['pHh'],B['pHa']=potencia(B.qh,B.qa);B['p1'],B['px'],B['p2']=potencia(B.mh,B.mx,B.ma)
print('casas distintas por cuota idéntica (Caesars repetidas)')
B.loc[B.casa.str.startswith('Caesars'),'grupo']='Caesars';B['grupo']=B.grupo.fillna(B.casa);B=B.drop_duplicates(['liga','id','grupo'])
FDL='eng.1 eng.2 eng.3 eng.4 eng.5 sco.1 sco.2 ger.1 ger.2 ita.1 ita.2 esp.1 esp.2 fra.1 fra.2 ned.1 bel.1 por.1 tur.1 gre.1 arg.1 aut.1 bra.1 chn.1 den.1 irl.1 jpn.1 mex.1 nor.1 rus.1 swe.1 sui.1 usa.1'.split()
def justa(c,linea,mi):
    """mediana de las demás casas, misma línea"""
    k=['liga','id']+([linea] if linea else []);x=B[B[c].notna()];T={u:v for u,v in x.groupby(k).apply(lambda z:dict(zip(z.grupo,z[c]))).items()};return T
# contraste con football-data
n=pd.read_pickle(O+'n.pkl');import re
def nor(s):return re.sub('[^a-z]','',s.lower())
MAP=dict(zip('eng.1 eng.2 eng.3 eng.4 ger.1 ita.1 esp.1 fra.1 ned.1 bel.1 por.1 tur.1 gre.1'.split(),'E0 E1 E2 E3 D1 I1 SP1 F1 N1 B1 P1 T1 G1'.split()))
b=B[(B.casa=='Bet365')&B.liga.isin(MAP)].drop(columns=['h','a']);b['div']=b.liga.map(MAP)
e=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl');e=e[e.dep=='soccer'][['liga','id','hn']];e['id']=e.id.astype(str);b=b.merge(e,on=['liga','id'])
x=b.merge(n[['div','f','h','a','gh','ga','bH','bcH','bA','bcA','bO','bcO']],on=['div','f']);x=x[(x.ph==x.gh)&(x.pa==x.ga)];x=x[[nor(p)[:4]==nor(q)[:4] for p,q in zip(x.hn,x.h)]];x=x[x.f>='2019-07-01']
for c,t in(('bH','previa'),('bcH','cierre')):r=(x.mh/x[c]-1).abs();print(f'   Bet365 ESPN contra football-data {t}: n {r.notna().sum()} igual ±1% {(r<=.01).mean():.0%} ±3% {(r<=.03).mean():.0%} mediana {r.median():.3f}')
b25=x[x.to==2.5]
for c,t in(('bO','previa'),('bcO','cierre')):r=(b25.qo/b25[c]-1).abs();print(f'   Más 2,5 {t}: n {len(r)} ±3% {(r<=.03).mean():.0%}')
Gm=dict(mh=lambda d:d.m>0,mx=lambda d:d.m==0,ma=lambda d:d.m<0)
T={};
for c,l in(('p1',None),('px',None),('p2',None),('pO','to'),('pU','to'),('pHh','sp'),('pHa','sp')):T[c]=justa(c,l,0)
def apu(casa,mk):
    y=B[B.casa==casa];L=[]
    for q,p,l in dict(x=[('mh','p1',None),('mx','px',None),('ma','p2',None)],g=[('qo','pO','to'),('qu','pU','to')],h=[('qh','pHh','sp'),('qa','pHa','sp')])[mk]:
        z=y[y[p].notna()].copy();mi=4 if mk=='x' else 3
        o=[T[p].get((a,i) if l is None else (a,i,v),{}) for a,i,v in zip(z.liga,z.id,z[l] if l else z.id)]
        vv=[[w for g,w in d.items() if g not in(casa,'Bet365' if casa=='BetfairSportsbook' else casa)] for d in o]
        z['ju']=[np.median(v) if len(v)>=mi else np.nan for v in vv];z['q']=z[q];z['s']=q
        z['r']=np.where(Gm[q](z),z.q-1,-1.) if mk=='x' else {'qo':lambda:ah(z.g,-z.to,z.q),'qu':lambda:ah(-z.g,z.to,z.q),'qh':lambda:ah(z.m,z.sp,z.q),'qa':lambda:ah(-z.m,-z.sp,z.q)}[q]()
        L.append(z[['f','liga','id','h','q','s','ju','r']])
    z=pd.concat(L);z=z[z.ju.notna()&z.q.between(1.1,7)];z['ev']=z.q*z.ju-1;return z[z.ev<=.3]
ALL={}
for casa in('Bet365','BetfairSportsbook'):
    for mk,t in(('x','1X2'),('g','goles'),('h','hándicap')):
        z=apu(casa,mk);ALL[(casa,mk)]=z;zz=z[z.f<'2023-07-01'];print(f'-- {casa} {t}: {len(z)} cuotas, EV medio {100*z.ev.mean():.1f}%, ROI a todo sin ciego {100*zz.r.mean():.1f}%')
        for u in(0,.03):
            for nom,k in(('ligas de football-data',z.liga.isin(FDL)),('resto del mundo',~z.liga.isin(FDL))):
                y=z[k&(z.ev>=u)];prueba(f'H {casa} {t} EV>={u} {nom}','F6',y.f,y.r,dict(liga=y.liga,h=y.h,s=y.s,q=y.q,ev=y.ev))
pd.to_pickle(ALL,O+'multi.pkl')
print('== F apertura');e=pd.read_pickle(O+'e2.pkl')
base=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl');base=base[(base.dep=='soccer')].copy();base['f']=pd.to_datetime(base.d);base['h'],base['a']=base.h.astype(str),base.a.astype(str)
e=e.merge(base[['liga','f','h','a','id']].rename(columns={'liga':'div'}),on=['div','f','h','a'],how='left').drop_duplicates(['div','id']);e['id']=e.id.astype(str)
P=A[A.casa.isin(['Bet365','ESPN BET','DraftKings'])&A.to0.notna()].copy();P['pr']=P.casa.map({'Bet365':0,'ESPN BET':1,'DraftKings':2});P=P.sort_values('pr').drop_duplicates(['liga','id'])
z=e.merge(P[['liga','id','casa','to0','qo0','qu0','sp0','qh0','qa0']],left_on=['div','id'],right_on=['liga','id']);z=z[z.f>='2023-10-01']
for a,b in(('qo0','qu0'),('qh0','qa0')):k=z[a].between(1.1,7)&z[b].between(1.1,7);z.loc[~k,[a,b]]=np.nan
z.loc[(z.to0>6)|(z.to0<1),'to0']=np.nan;z.loc[z.sp0.abs()>4,'sp0']=np.nan
pO,_=potencia(z.qo0,z.qu0);pH,_=potencia(z.qh0,z.qa0);z['lam0']=z.to0+(pO-.5)*3.5;z['S0']=sup(z.sp0,pH)
z['aO'],z['aU'],z['aH'],z['aA']=ah(z.g,-z.to0,z.qo0),ah(-z.g,z.to0,z.qu0),ah(z.m,z.sp0,z.qh0),ah(-z.m,-z.sp0,z.qa0)
for c,p in(('aO',pO),('aU',pO),('aH',pH),('aA',pH)):z.loc[~np.isfinite(p),c]=np.nan
zt=z[z.f<'2026-01-01'];print('   partidos',len(z),'control apertura sin ciego',[round(100*zt[c].mean(),1) for c in('aO','aU','aH','aA')],'corr apertura-cierre',zt[['lam0','lam']].corr().iloc[0,1].round(3),zt[['S0','S']].corr().iloc[0,1].round(3),'sd mov',(zt.lam-zt.lam0).std().round(3),(zt.S-zt.S0).std().round(3))
def Q(nom,k,c,q):k=k.fillna(False).values;prueba(nom,'F7',z.f[k],z[c][k],dict(liga=z['div'][k],h=z.h[k],q=z[q][k]))
DL,DS=z.lam0-z.pl,z.S0-z.ps
Q('F total apertura >= +0,3 -> Menos',DL>=.3,'aU','qu0');Q('F total apertura <= -0,3 -> Más',DL<=-.3,'aO','qo0');Q('F hándicap apertura >= +0,4 -> contra local',DS>=.4,'aA','qa0');Q('F hándicap apertura <= -0,4 -> contra visitante',DS<=-.4,'aH','qh0')
t=z.f<'2025-01-01'
for nom,y,D,y0,c1,c2,q1,q2 in(('total',z.lam-z.lam0,DL,z.lam0,'aO','aU','qo0','qu0'),('hándicap',z.S-z.S0,DS,z.S0,'aH','aA','qh0','qa0')):
    ml=z[t].groupby('div')[y0.name].mean();D2=y0-z['div'].map(ml).fillna(y0[t].mean());k=t&y.notna()&D.notna()&(y.abs()<2);X=np.c_[np.ones(len(z)),D.fillna(0),D2];w,*_=np.linalg.lstsq(X[k.values],y[k].values,rcond=None);pr=pd.Series(X@w,index=z.index).where(D.notna());print('   recta',nom,w.round(3),'R',np.corrcoef(pr[k],y[k])[0,1].round(3))
    up,dn=(pr>=.1),(pr<=-.1);kk=(up|dn).values;r=np.where(up,z[c1],z[c2])[kk];prueba(f'F movimiento previsto {nom} >= 0,10','F7',z.f[kk],r,dict(liga=z['div'][kk],h=z.h[kk],q=np.where(up,z[q1],z[q2])[kk]))
cierra('hf')
