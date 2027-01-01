import sys,re,html; sys.path.insert(0,'/home/user/ag_datos/ola4/estudios/progs')
from comun import *
def num(s):
    s=s.strip().replace('½','.5').lower()
    try: return float(s)
    except ValueError: return 0. if s in('pk',) else np.nan
def sbr(f,y):
    h=open(D+'sbr/html/sbr_html/'+f+'.html').read(); R=[[html.unescape(re.sub(r'<[^>]+>','',c)).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>',t,re.S)] for t in re.findall(r'<tr[^>]*>(.*?)</tr>',h,re.S)]
    c=R[0]; X=pd.DataFrame([r for r in R[1:] if len(r)==len(c)],columns=range(len(c))); return c,X
B=pd.read_pickle(D+'mapa/base.pkl'); O=[]
def fecha(s,y0): s=int(s); m,d=s//100,s%100; return pd.Timestamp(y0 if m>=7 else y0+1,m,d)
for f,y0,dep,ini in(('nba-odds-2011-12',2011,'nba','2011-12-25'),('nhl-odds-2012-13',2012,'nhl','2013-01-19')):
    c,X=sbr(f,y0); iF=c.index('Final'); n=0
    for i in range(0,len(X)-1,2):
        v,h=X.iloc[i],X.iloc[i+1]; dt=fecha(v[0],y0); tot=num(v[iF])+num(h[iF])
        if dep=='nba': k=[num(v[c.index('Close')]),num(h[c.index('Close')])]; to=max(k); qo=qu=1.909
        else: to=num(v[11]); a,b=num(v[12]),num(h[12]); dec=lambda m:1+m/100 if m>0 else 1+100/abs(m) if m else np.nan; qo,qu=dec(a),dec(b)
        O.append((f,dep,dt,tot,to,qo,qu,0))
    print(f,c)
O=pd.DataFrame(O,columns=['ev','dep','t','tot','to','qo','qu','ep']); O=O[[t<=pd.Timestamp({'nba':'2011-12-25','nhl':'2013-01-19'}[d])+pd.Timedelta(days=20) for t,d in zip(O.t,O.dep)]]
for l,a,ep in(('nfl','2011-09-08',0),('nfl','2020-09-10',1),('nba','2020-12-22',1),('nhl','2021-01-13',1),('mlb','2020-07-23',1),('mlb','2022-04-07',2),('nhl','2026-09-29',2)):
    i=pd.Timestamp(a,tz='UTC')+pd.Timedelta(hours=10); x=B[(B.liga==l)&(B.t>=i)&(B.t<i+pd.Timedelta(days=21))&(B.tipo!=1)]; O=pd.concat([O,pd.DataFrame(dict(ev=l+a[:4],dep=l,t=(x.t-pd.Timedelta(hours=8)).dt.tz_localize(None).dt.normalize(),tot=x.ph+x.pa,to=x.to,qo=x.qo.fillna(1.909),qu=x.qu.fillna(1.909),ep=ep))])
O['d']=O.t.astype(str)+O.dep; O=O[O.to.between(3,300)]; print(O.groupby('ev').agg(n=('to','size'),to=('to','mean'),q=('qu','mean'),dia=('d','nunique')))
m=O.tot-O.to; me=O.dep.isin(['nba','mlb']); mas,men=liq(m,O.qo),liq(-m,O.qu)
prueba('8a Menos NBA/MLB, Más NFL/NHL',O.assign(r=np.where(me,men,mas)),0); prueba('8b al revés',O.assign(r=np.where(me,mas,men)),0)
print('\n--- DIAGNÓSTICO (después de abrir; no cambia el veredicto) ---')
O['r']=np.where(me,men,mas)
for e,g in O.groupby('ev'): n,a,z=est(g.r,g.d); print(f'{e:<18} n {n} {a:+.1%} z {z:+.2f} | tanteo − línea {(g.tot-g.to).mean():+.2f}')
print('todo junto',est(O.r,O.d)); g=O.groupby('d').r.sum().sort_values(); q=O[~O.d.isin(g.index[-5:])]; print('sin 5 mejores días',est(q.r,q.d)); q=O[O.ep==2]; gg=q.groupby('d').r.sum().sort_values(); q=q[~q.d.isin(gg.index[-5:])]; print('ciego sin 5 mejores días',est(q.r,q.d))
h=np.where(O.to%1==0,.5,.5); mm=np.where(me,-1,1)*m-.5; qq=np.where(me,O.qu,O.qo); print('media línea peor',est(liq(mm,qq),O.d))
for d in ('nba','mlb','nfl','nhl'): q=O[O.dep==d]; print(d,est(q.r,q.d))
print('CONTROL: primeros 21 días de temporadas normales (mismo lado)')
N={'nba':['2013-10-29','2014-10-28','2015-10-27','2016-10-25','2017-10-17','2018-10-16','2019-10-22','2021-10-19','2022-10-18','2023-10-24','2024-10-22','2025-10-21','2026-10-20'],'mlb':['2017-04-02','2018-03-29','2019-03-28','2021-04-01','2023-03-30','2024-03-28','2025-03-27','2026-03-25'],'nfl':[f'{y}-09-04' for y in range(2006,2027) if y not in(2011,2020)],'nhl':['2019-10-02','2021-10-12','2022-10-11','2023-10-10','2024-10-08','2025-10-07']}
C=[]
for l,F in N.items():
    for a in F:
        i=pd.Timestamp(a,tz='UTC')+pd.Timedelta(hours=10); dd=24 if l=='nfl' else 21; x=B[(B.liga==l)&(B.t>=i)&(B.t<i+pd.Timedelta(days=dd))&(B.tipo!=1)&B.to.between(3,300)]; s=-1 if l in('nba','mlb') else 1
        C.append(pd.DataFrame(dict(dep=l,ev=a[:4],d=(x.t-pd.Timedelta(hours=8)).dt.date.astype(str)+l,dif=x.ph+x.pa-x.to,r=liq(s*(x.ph+x.pa-x.to),(x.qu if s<0 else x.qo).fillna(1.909)))))
C=pd.concat(C)
for l,g in C.groupby('dep'): print(l,est(g.r,g.d),'tanteo − línea',round(g.dif.mean(),2))
print('todas las normales',est(C.r,C.d)); y=C.groupby(['dep','ev']).r.agg(['size','mean']).round(3); print(y.T.to_string())
