"""Reglas B-G y H1-H4. Uso: bcdef.py [--ciego regla]. Cierra el ciego salvo que pase ENTRENO y ELEGIR."""
import sys,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/'; O=D+'ola3_estudios_mundo/'
def est(u,d):
    m=u.notna(); u=u[m]; n=len(u)
    if n<2: return n,np.nan,0.
    r=u.mean(); se=np.sqrt(((u-r).groupby(d[m]).sum()**2).sum())/n; return n,100*r,(r/se if se else 0.)
NV=[0,[]]
def regla(nm,m,u,d,f,extra=None):
    e=[est(u[m&(f==k)],d[m&(f==k)]) for k in(1,2,3)]; ok=all(n>=30 and z>1 and r>0 for n,r,z in e[:2]); NV[0]+=1
    if ok: NV[1].append(nm)
    s=f'{nm:58s}'+' | '.join(f'n {n:5d} {r:+6.1f}% z {z:+.2f}' for n,r,z in e[:2])+' | '+(f'CIEGO n {e[2][0]} {e[2][1]:+.1f}% z {e[2][2]:+.2f}' if ok else 'ciego cerrado')
    if extra is not None: s+=f' | dato {extra[m&(f<3)].mean():+.3f}'
    print(s)
    if ok: print('     por año:',' '.join(f'{k}:{100*v.mean():+.0f}({len(v)})' for k,v in u[m].dropna().groupby(pd.to_datetime(d[m]).dt.year)))
def ah(dif,ln,o):  # dif = goles del lado − rival; ln = línea de ese lado
    v=np.zeros(len(dif)); 
    for q in(-.25,.25):
        q4=np.where(np.round(ln*4)%2!=0,q,0.); x=dif+ln+q4; v+=np.where(x>0,o-1,np.where(x<0,-1,0))/2
    return pd.Series(np.where(np.isnan(o)|np.isnan(ln),np.nan,v),index=dif.index)
# ─── base 2005-26
E=pd.read_parquet('/home/user/betpro-ai/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); E['fecha']=pd.to_datetime(E.Date); E=E[E.fecha<'2012-07-01']
E=E.rename(columns=dict(Div='div',HomeTeam='local',AwayTeam='visit',FTHG='gl',FTAG='gv')); T=pd.read_pickle(D+'futbol-tiempo/T.pkl')
C=['div','fecha','local','visit','gl','gv','Referee','PSCH','PSCD','PSCA','B365CH','B365CD','B365CA','B365H','B365D','B365A','BbAvH','BbAvD','BbAvA','AvgCH','AvgCD','AvgCA','AvgH','AvgD','AvgA','BbAv>2.5','BbAv<2.5','B365C>2.5','B365C<2.5','PC>2.5','PC<2.5','AvgC>2.5','AvgC<2.5','BbAHh','BbAvAHH','BbAvAHA','AHCh','B365CAHH','B365CAHA','AvgCAHH','AvgCAHA','ini','lat','lon','techo','tipo']
G=pd.concat([E.reindex(columns=C),T[C]],ignore_index=True).sort_values('fecha',kind='stable').reset_index(drop=True); G=G[G.gl.notna()&G.gv.notna()].reset_index(drop=True)
for c in C[7:41]: G[c]=pd.to_numeric(G[c],errors='coerce').astype(float)
fi=lambda *c:G[list(c)].bfill(axis=1).iloc[:,0]
G['qh'],G['qd'],G['qa']=[fi('B365C'+k,'B365'+k,'AvgC'+k,'Avg'+k,'PSC'+k,'BbAv'+k) for k in 'HDA']
p=1/G[['qh','qd','qa']]; G[['ph','pd_','pa']]=p.div(p.sum(axis=1,min_count=3),axis=0)
G['oO'],G['oU']=fi('B365C>2.5','AvgC>2.5','BbAv>2.5'),fi('B365C<2.5','AvgC<2.5','BbAv<2.5'); G['po']=(1/G.oO)/(1/G.oO+1/G.oU)
G['ln']=fi('AHCh','BbAHh'); G['oh'],G['oa']=fi('B365CAHH','AvgCAHH','BbAvAHH'),fi('B365CAHA','AvgCAHA','BbAvAHA')
dif=G.gl-G.gv; tot=G.gl+G.gv
G['uH'],G['uA']=ah(dif,G.ln,G.oh),ah(-dif,-G.ln,G.oa); G['u1']=np.where(dif>0,G.qh-1,-1); G['u2']=np.where(dif<0,G.qa-1,-1); G.loc[G.qh.isna(),['u1','u2']]=np.nan
G['uO']=np.where(tot>2.5,G.oO-1,-1); G['uU']=np.where(tot<2.5,G.oU-1,-1); G.loc[G.oO.isna()|G.oU.isna(),['uO','uU']]=np.nan
G['rh']=(dif>0)-G.ph; G['ro']=(tot>2.5)-G.po; G['rah']=dif+G.ln; d=G.fecha
f=pd.Series(np.where(d<'2014-07-01',1,np.where(d<'2020-07-01',2,3)),index=G.index)
print(len(G),'partidos; comprobación (todos): AH local/visit',*[f'{est(G[c],d)[1]:+.1f}' for c in('uH','uA','u1','u2','uO','uU')])
# ─── B: día no habitual
fr=pd.Series(np.nan,G.index); dw=d.dt.dayofweek
for dv,g in G.groupby('div'):
    x=pd.crosstab(g.fecha,g.fecha.dt.dayofweek).reindex(columns=range(7),fill_value=0); r=x.rolling('730D',closed='left').sum(); s=r.sum(axis=1); q=r.div(s,axis=0).where(s>=200)
    fr[g.index]=q.values[x.index.get_indexer(g.fecha),g.fecha.dt.dayofweek.values]
raro=fr<.10; dog=G.ph<G.pa
regla('B1 día raro, local débil → visitante AH',raro&dog,G.uA,d,f,G.rah); regla('B2 ídem → visitante ganador',raro&dog,G.u2,d,f,G.rh)
for a,b,t in(('2007-07-01','2017-07-01','muestra del estudio'),('2017-07-01','2020-07-01','después del estudio, sin ciego')):
    m=raro&dog&(d>=a)&(d<b); big=m&G['div'].isin(['D1','SP1','F1','E0']); print(f'     4 grandes, {t}: local real−previsto {100*G.rh[big].mean():+.1f} pts (n {big.sum()}, z {est(G.rh[big],d[big])[2]:+.2f}); todas {100*G.rh[m].mean():+.1f} (n {m.sum()}, z {est(G.rh[m],d[m])[2]:+.2f})')
m=raro&~dog&(f<3); print('     placebo local favorito: visitante AH',est(G.uA[m],d[m]))
# ─── C: nivel de la liga
zO=pd.Series(np.nan,G.index); zH=zO.copy()
for dv,g in G.groupby('div'):
    for o,res,pr in((zO,g.ro,g.po),(zH,g.rh,g.ph)):
        ok=res.notna(); x=res[ok].values; v=(pr[ok]*(1-pr[ok])).values; cs,cv=np.r_[0,x.cumsum()],np.r_[0,v.cumsum()]; ff=g.fecha[ok].values; i=np.searchsorted(ff,ff,side='left'); j=i-100; z=np.where(j>=0,(cs[i]-cs[np.maximum(j,0)])/np.sqrt(np.maximum(cv[i]-cv[np.maximum(j,0)],1e-9)),np.nan); o[g.index[ok]]=z
regla('C1 liga por encima de sus líneas → Más',zO>=1.5,G.uO,d,f,G.ro); regla('C2 liga por debajo → Menos',zO<=-1.5,G.uU,d,f,G.ro)
regla('C3 locales por encima → local AH',zH>=1.5,G.uH,d,f,G.rah); regla('C4 locales por debajo → visitante AH',zH<=-1.5,G.uA,d,f,G.rah)
# ─── D: suspensión de pagos
A='''Leeds 2007-05-04|Boston 2007-04-25|Rotherham 2006-05-13|Luton 2007-11-22|Bournemouth 2008-02-08|Rotherham 2008-03-18|Halifax 2008-03-26|Darlington 2009-02-25|Southampton 2009-04-02|Stockport 2009-04-30|Salisbury 2009-09-03|Crystal Palace 2010-01-26|Portsmouth 2010-02-26|Plymouth 2011-03-04|Darlington 2012-01-03|Portsmouth 2012-02-17|Port Vale 2012-03-09|Coventry 2013-03-21|Aldershot 2013-05-02|Bolton 2019-05-13|Bury 2019-07-18|Wigan 2020-07-01|Derby 2021-09-22|Sheffield Weds 2025-10-24|Gretna 2008-03-10|Livingston 2009-07-24|Dundee 2010-10-14|Rangers 2012-02-14|Dunfermline 2013-03-27|Hearts 2013-06-19|Dumbarton 2024-11-18|Inverness C 2024-10-22'''.split('|')
uk=G[G['div'].isin(['E0','E1','E2','E3','EC','SC0','SC1','SC2','SC3'])]; eq=set(uk.local); L=[]
for x in A:
    c,t0=x.rsplit(' ',1); t0=pd.Timestamp(t0); 
    if c not in eq: print('     sin nombre:',c,[e for e in eq if e[:4]==c[:4]]); continue
    for s,co,uF,uC,aF,aC in((1,'local','uH','uA','u1','u2'),(-1,'visit','uA','uH','u2','u1')):
        g=uk[uk[co]==c]; dd=(g.fecha-t0).dt.days
        for k,(a,b) in dict(regla=(1,90),antes=(-90,0),año=(91,365)).items():
            y=g[(dd>=a)&(dd<=b)]; L.append(pd.DataFrame(dict(k=k,c=x,d=y.fecha,favAH=y[uF],conAH=y[uC],fav=y[aF],con=y[aC],r=s*y.rah)))
L=pd.concat(L,ignore_index=True); ff=np.where(L.d<'2013-01-01',1,2)
for c,t in(('conAH','D1 contra el club AH'),('con','D2 contra el club, gana el rival'),('favAH','D3 a favor AH'),('fav','D4 a favor, gana')):
    NV[0]+=1; print(f'{t:40s}',' | '.join(f'{k}: n {e[0]} {e[1]:+.1f}% z {e[2]:+.2f}' for k,m in(('2005-12',(L.k=="regla")&(ff==1)),('2013-25',(L.k=="regla")&(ff==2)),('todo',L.k=="regla"),('placebo antes',L.k=="antes"),('placebo año',L.k=="año")) for e in [est(L[c][m],L.d[m])]))
# ─── E: árbitro debutante
def nr(s):
    w=str(s).replace('.',' ').replace(',',' ').split(); return (w[0][0]+' '+w[-1]).lower() if len(w)>1 and str(s)!='nan' else None
R=G[G['div'].isin(uk['div'].unique())&G.Referee.notna()].copy(); R['r']=R.Referee.map(nr); R=R[R.r.notna()]; R['k']=R.groupby(['div','r']).cumcount()+1; R['ini0']=R.groupby('div').fecha.transform('min')
k=R.k.reindex(G.index); ok=(R.fecha>=R.ini0+pd.Timedelta(days=730)).reindex(G.index,fill_value=False)
regla('E1 árbitro 1-5 partidos → local AH',ok&(k<=5),G.uH,d,f,G.rah); regla('E2 ídem → gana el local',ok&(k<=5),G.u1,d,f,G.rh)
m=ok&k.between(21,25)&(f<3); print('     placebo partidos 21-25: local AH',est(G.uH[m],d[m]))
# ─── F: sol bajo
S=G[G.ini.notna()&G.lat.notna()&(G.techo!=True)&G.oO.notna()]; t=pd.to_datetime(S.ini)
def sol(t,la,lo):
    n=(t-pd.Timestamp('2000-01-01 12:00')).dt.total_seconds()/86400; g=np.radians(357.528+.9856003*n); L0=280.46+.9856474*n; la_=np.radians(L0+1.915*np.sin(g)+.02*np.sin(2*g)); e=np.radians(23.439); ra=np.arctan2(np.cos(e)*np.sin(la_),np.cos(la_)); de=np.arcsin(np.sin(e)*np.sin(la_)); ha=np.radians((280.46062+360.98564737*n+lo)%360)-ra; la=np.radians(la); return np.degrees(np.arcsin(np.sin(la)*np.sin(de)+np.cos(la)*np.cos(de)*np.cos(ha)))
H=np.column_stack([sol(t+pd.Timedelta(minutes=a),S.lat.astype(float),S.lon.astype(float)) for a in range(0,110,10)]); bajo=pd.Series(((H>=3)&(H<=20)).sum(1)>=5,index=S.index).reindex(G.index,fill_value=False); alto=pd.Series((H>30).sum(1)>=5,index=S.index).reindex(G.index,fill_value=False)
f2=pd.Series(np.where(d<'2018-07-01',1,np.where(d<'2022-07-01',2,3)),index=G.index)
regla('F1 sol bajo → Más 2,5',bajo,G.uO,d,f2,G.ro); regla('F2 sol bajo → Menos 2,5',bajo,G.uU,d,f2,G.ro); m=alto&(f2<3); print('     placebo sol alto: Más',est(G.uO[m],d[m]),'Menos',est(G.uU[m],d[m]))
# ─── G y H con base.pkl
B=pd.read_pickle(D+'mapa/base.pkl'); B=B[B.ph.notna()&B.to.notna()&B.dep.isin(['soccer','hockey'])].copy(); B=B.reset_index(drop=True); dB=pd.Series((B.t-pd.Timedelta(hours=9)).dt.date.astype(str),index=B.index); g=B.ph+B.pa
def tt(sg,q):
    v=np.zeros(len(B)); x0=sg*(g-B.to)
    for k4 in(-.25,.25): x=x0+np.where(np.round(B.to*4)%2!=0,k4,0); v+=np.where(x>0,q-1,np.where(x<0,-1,0))/2
    return pd.Series(np.where(q.isna(),np.nan,v),index=B.index)
B['uO'],B['uU']=tt(1,B.qo),tt(-1,B.qu); ex=g-B.to
RM=[('2021-04-13','2021-05-12'),('2022-04-02','2022-05-01'),('2023-03-23','2023-04-20'),('2024-03-11','2024-04-09'),('2025-03-01','2025-03-29'),('2026-02-18','2026-03-19')]
m=B.liga.isin(['tur.1','ksa.1','egy.1','qat.1','uae.1','afc.champions','afc.cup'])&np.logical_or.reduce([(dB>=a)&(dB<=b) for a,b in RM]); fg=pd.Series(np.where(dB<'2023',1,np.where(dB<'2024-07-01',2,3)),index=B.index); print('Ramadán por liga',B[m].liga.value_counts().to_dict())
regla('G1 Ramadán → Menos',m,B.uU,dB,fg,ex); regla('G2 Ramadán → Más',m,B.uO,dB,fg,ex)
I=(B.to-B.sp.abs())/2; cop=B.liga.str.contains('fifa|uefa|cup|copa|pokal|coppa|open|coupe|trophy|afc|caf|concacaf|conmebol|friendly|eng.fa|camp'); fem=B.liga.str.contains(r'\.w\.|\.w$|nwsl|wchamp'); so=B.dep=='soccer'
def fas(m): r=B.t[m].rank(pct=True).reindex(B.index); return pd.Series(np.where(r<=.5,1,np.where(r<=.75,2,3)),index=B.index)
for nm,m in(('H1 femenino I≤0,25 → Más',so&fem),('H2 copas y selecciones I≤0,25 → Más',so&cop&~fem),('H3 ligas I≤0,25 → Más',so&~cop&~fem)): regla(nm,m&(I<=.25),B.uO,dB,fas(m&B.sp.notna()),ex)
hk=B.liga.isin(['nhl','mens-college-hockey'])&(dB>='2023'); regla('H4 hockey favorito ≤1,40 y total ≤5,5 → Más',hk&(B[['mh','ma']].min(axis=1)<=1.4)&(B.to<=5.5),B.uO,dB,fas(hk),ex)
print('Reglas',NV[0],'· pasan al ciego',NV[1]); G.to_pickle(O+'G.pkl')
