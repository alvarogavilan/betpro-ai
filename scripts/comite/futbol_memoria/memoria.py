"""Memoria por categoría (ver PROTOCOLO.md). Uso: python3 -I memoria.py <dir trabajo>. Guarda M.pkl (memorias) y salida/variantes.csv"""
import sys,os,json,re,unicodedata
import numpy as np,pandas as pd
W=sys.argv[1]; A=os.path.dirname(os.path.abspath(__file__)); K=20
G=pd.read_pickle(W+'/G.pkl').sort_values(['fecha','div','h']).reset_index(drop=True); dia=(G.fecha-pd.Timestamp('2000-01-01')).dt.days.values; n=len(G)
m=G.gh-G.ga; Z=pd.DataFrame({'gol':G.gh+G.ga-G.lam,'ah':(m+G.ln).clip(-3,3),'H':(m>0)-G.pH,'D':(m==0)-G.pD,'A':(m<0)-G.pA}); MET=list(Z)
def memo(key,vm,Zv=None,d=None):  # memoria con días anteriores: devuelve (n×5 medias encogidas, n×5 n efectivos)
    Zv=Z.values if Zv is None else Zv; d=dia if d is None else d; key=pd.Series(key).reset_index(drop=True); c=key.factorize()[0]; N=len(c); o=np.lexsort((np.arange(N),d,c)); c2,d2,z=c[o],d[o].astype(float),Zv[o]
    ok=~np.isnan(z); w=np.exp2((d2-0)/vm) if vm<1e8 else np.ones(N); cs=np.vstack([np.zeros(5),np.cumsum(np.where(ok,z,0)*w[:,None],0)]); cn=np.vstack([np.zeros(5),np.cumsum(ok*w[:,None],0)])
    g0=np.r_[True,c2[1:]!=c2[:-1]]; d0=g0|np.r_[True,d2[1:]!=d2[:-1]]; ig=np.maximum.accumulate(np.where(g0,np.arange(N),0)); idd=np.maximum.accumulate(np.where(d0,np.arange(N),0))
    S=(cs[idd]-cs[ig])/w[:,None]; Q=(cn[idd]-cn[ig])/w[:,None]; r=np.full((N,5),np.nan); q=np.zeros((N,5)); bad=c2<0; S[bad]=np.nan; Q[bad]=0; r[o]=S/(Q+K); q[o]=Q
    return r,q
j=lambda *c:pd.Series(['|'.join(map(str,x)) for x in zip(*c)],G.index)
G['mes']=G.fecha.dt.month; G['ds']=G.fecha.dt.dayofweek; G['hh']=pd.to_numeric(G.hora.astype(str).str[:2],errors='coerce')
eq=lambda c:G['div']+'|'+G[c]
PA=dict(E0='EN',E1='EN',E2='EN',E3='EN',EC='EN',SC0='SC',SC1='SC',SC2='SC',SC3='SC',D1='D',D2='D',F1='F',F2='F',I1='I',I2='I',SP1='SP',SP2='SP'); pais=G['div'].map(PA).fillna(G['div']); team=lambda c:pais+'|'+G[c]
lim=lambda s:unicodedata.normalize('NFKD',re.sub(r'\s+',' ',str(s)).strip().lower()).encode('ascii','ignore').decode()
rf=G.tref.where(~pais.isin(['EN','SC']),G.ref); rf=(pais+'|'+rf.map(lim,na_action='ignore')).where(rf.notna()); G['rf']=rf
# contexto conocido antes: jornada, ascendido, parón, distancia, estadio compartido, partidos del entrenador en el club
L=pd.concat([pd.DataFrame({'i':G.index,'t':team('h'),'div':G['div'],'temp':G.temp,'c':G.eh,'s':1}),pd.DataFrame({'i':G.index,'t':team('a'),'div':G['div'],'temp':G.temp,'c':G.ea,'s':0})]).sort_values(['i','s']).reset_index(drop=True)
L['jor']=L.groupby(['div','temp','t']).cumcount()+1; J=L[L.s==1].set_index('i').jor; tot=L.groupby(['div','temp','t']).size().groupby(['div','temp']).max(); ult=G.groupby('div').temp.last()
tt={k:(tot[(k[0],sorted(G.temp[G['div']==k[0]].unique())[-2])] if k[1]==ult[k[0]] else v) for k,v in tot.items()}; mx=pd.Series([tt[k] for k in zip(G['div'],G.temp)],G.index)
tr=pd.cut(J,[0,5,10,20,30,60],labels=['1-5','6-10','11-20','21-30','31+']).astype(str); tr[(mx-J<5)]='ult5'
RK=dict(E0=0,E1=1,E2=2,E3=3,EC=4,SC0=0,SC1=1,SC2=2,SC3=3); RK.update({x+'1':0 for x in('D','F','I','SP')}); RK.update({x+'2':1 for x in('D','F','I','SP')})
eqs={k:set(v) for k,v in L.groupby(['div','temp']).t}; ts={d:sorted(g.unique()) for d,g in G.groupby('div').temp}
def asc(d,t,e):
    i=ts[d].index(t)
    if i==0: return None
    p=ts[d][i-1]
    if e in eqs[(d,p)]: return 'sigue'
    for d2 in ts:
        if PA.get(d2,d2)==PA.get(d,d) and RK.get(d2,0)<RK.get(d,0) and e in eqs.get((d2,p),()): return 'baja'
    return 'sube'
ca={}; f=lambda c:pd.Series([ca.setdefault((d,t,e),asc(d,t,e)) for d,t,e in zip(G['div'],G.temp,team(c))],G.index); aH,aA=f('h'),f('a')
fd=G.groupby('div').fecha.unique(); par={}
for d,v in fd.items():
    v=np.sort(v); u=v[0]
    for a,b in zip(np.r_[v[:1],v[:-1]],v):
        if (b-a)/np.timedelta64(1,'D')>=12: u=b
        par[(d,pd.Timestamp(b))]=(b-u)/np.timedelta64(1,'D')<=4
paron=pd.Series([par[(d,t)] for d,t in zip(G['div'],G.fecha)],G.index)
CO={'E':'England','S':'Scotland'}; pn=dict(EN='England',SC='Scotland',D='Germany',F='France',I='Italy',SP='Spain',B1='Belgium',N1='Netherlands',P1='Portugal',G1='Greece',T1='Turkey',X_ARG='Argentina',X_AUT='Austria',X_BRA='Brazil',X_CHN='China',X_DNK='Denmark',X_FIN='Finland',X_IRL='Ireland',X_JPN='Japan',X_MEX='Mexico',X_NOR='Norway',X_POL='Poland',X_ROU='Romania',X_RUS='Russia',X_SWE='Sweden',X_SWZ='Switzerland',X_USA='United States')
S=json.load(open(A+'/../futbol_tiempo/sedes.json')); S={(k.split('||')[0],k.split('||')[1]):v for k,v in S.items()}; pp=pais.map(pn)
co=lambda c:np.array([S.get((p,e),(np.nan,np.nan,0))[:2] for p,e in zip(pp,G[c])],float); a,b=np.radians(co('h')),np.radians(co('a')); km=pd.Series(12742*np.arcsin(np.sqrt(np.clip(np.sin((a[:,0]-b[:,0])/2)**2+np.cos(a[:,0])*np.cos(b[:,0])*np.sin((a[:,1]-b[:,1])/2)**2,0,1))),G.index); print('con distancia',km.notna().mean().round(3))
G['km']=km; dk=pd.cut(km,[-1,50,300,1000,2e4],labels=['derbi','50-300','300-1000','1000+']).astype(object)
es=(pais+'|'+G.est.map(lim,na_action='ignore')).where(G.est.notna()); ne=pd.concat([es,G.temp,G.h],axis=1,keys=list('eth')).groupby(['e','t']).h.nunique(); comp=pd.Series([ne.get((e,t),0)>=2 for e,t in zip(es,G.temp)],G.index)
L['nc']=L.groupby(['c','t']).cumcount(); nuevoH,nuevoA=(L[L.s==s].set_index('i').nc<=10 for s in(1,0)); L['oc']=L.groupby('c').cumcount()
entre=G.ds.isin([1,2,3])
sn=lambda k,cond:k.where(cond.astype(bool)&k.notna())
C={'01 estadio (equipo en casa)':team('h'),'02 visitante':team('a'),'03 pareja en esa casa':j(team('h'),G.a),'04 pareja en cualquier campo':pais+'|'+pd.Series([min(x,y)+'|'+max(x,y) for x,y in zip(G.h,G.a)]),'05 árbitro':rf,'06 árbitro liga pequeña':sn(rf,~G['div'].isin(['E0','SP1','D1','I1','F1','E1'])),'07 árbitro x local':(rf+'|'+G.h),
'13 estadio por nombre':es,'14 estadio compartido':sn(es,comp),'15 local x mes':j(team('h'),G.mes),'16 local entre semana':sn(team('h'),entre),'17 liga x hora':(G['div']+'|'+G.hh.astype(str)).where(G.hh.notna()),'18 liga x día':j(G['div'],G.ds),'19 liga x mes':j(G['div'],G.mes),'20 liga x tramo':j(G['div'],tr),'21 liga tras parón':sn(G['div'],paron),
'22a liga ascendido en casa':sn(G['div'],(aH=='sube')&(aA!='sube')),'22b liga ascendido fuera':sn(G['div'],(aA=='sube')&(aH!='sube')),'23 liga x distancia':(G['div']+'|'+dk.astype(str)).where(km.notna()),'24 visitante viaje largo':sn(team('a'),km>800)}
Mm={}
for nom,k in C.items():
    for vm in(730,1e9): Mm[(nom,vm)]=memo(k,vm)
for vm in(60,180): Mm[('25 liga reciente',vm)]=memo(G['div'],vm)
# entrenadores: formato largo, desde el lado propio
Zl=np.vstack([Z.values,Z[['gol','ah','A','D','H']].values*np.array([1,-1,1,1,1])]); ky=pd.concat([G.eh,G.ea],ignore_index=True); dl=np.r_[dia,dia]
for vm in(730,1e9):
    r,q=memo(ky,vm,Zl,dl); h=(r[:n],q[:n]); av=(r[n:][:,[0,1,4,3,2]]*np.array([1,-1,1,1,1]),q[n:])
    Mm[('08 entrenador local',vm)]=h; Mm[('09 entrenador visitante',vm)]=av; Mm[('12 suma entrenadores',vm)]=(h[0]+av[0],np.minimum(h[1],av[1]))
    for nom,x,nu in(('10 entrenador local nuevo',h,nuevoH),('11 entrenador visitante nuevo',av,nuevoA)): z=x[0].copy(); z[~nu.sort_index().values]=np.nan; Mm[(nom,vm)]=(z,x[1])
    e,v=Mm[('01 estadio (equipo en casa)',vm)],Mm[('02 visitante',vm)]; Mm[('26 estadio + visitante',vm)]=(e[0]+v[0],np.minimum(e[1],v[1]))
# pagos
g=G.gh+G.ga
def pagah(x,q):
    u=lambda v:np.where(v>1e-9,q-1,np.where(v<-1e-9,-1.,0)); fr=np.abs(np.round(x*4))%2==1; return np.where(np.isnan(x)|np.isnan(q),np.nan,np.where(fr,.5*u(x-.25)+.5*u(x+.25),u(x)))
gana=lambda c,q:np.where(q.isna(),np.nan,np.where(c,q-1,-1.))
def todos(p,ln):  # p: prefijo casa
    d={'Más':gana(g>2.5,G[p+'O']),'Menos':gana(g<2.5,G[p+'U']),'AH local':pagah((m+ln).values,G[p+'L'].values),'AH visitante':pagah(-(m+ln).values,G[p+'V'].values)}
    for s,c in(('H',m>0),('D',m==0),('A',m<0)): q=G['o'+s].fillna(G['s'+s]) if p=='o' else G[p+s]; d[{'H':'Local','D':'Empate','A':'Visitante'}[s]]=gana(c,q)
    return pd.DataFrame(d)
U=todos('o',G.lnC); Ub=todos('e',G.lnC); Ub=Ub.where(Ub<=0,Ub*.98)
T=G.fecha; F1=np.select([T<'2012-07-01',T<'2019-07-01',T<'2022-07-01',T<'2024-07-01'],[-1,0,1,2],3); F2=np.select([T<'2012-07-01',T<'2018-07-01',T<'2022-07-01'],[0,1,2],3)
LA={'Más':(0,1),'Menos':(0,-1),'AH local':(1,1),'AH visitante':(1,-1),'Local':(2,1),'Empate':(3,1),'Visitante':(4,1)}
def inf(u): u=u[~np.isnan(u)]; return (len(u),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>20 else (len(u),0.,0.)
tx=lambda r:f'n {r[0]:5d} {r[1]:+6.1f}% z {r[2]:+.2f}'
if __name__=='__main__':
    pd.to_pickle({'Mm':Mm,'G':G,'Z':Z,'U':U,'Ub':Ub,'F1':F1,'F2':F2},W+'/M.pkl'); R=[]
    print('Control (apostar a todo): '); [print(f'  {s:13s}',*[tx(inf(U[s].values[(F1 if LA[s][0]<2 else F2)==f])) for f in(1,2)]) for s in U]
    print('\nDiagnóstico: correlación memoria-residuo (gol·ah·local·empate) por fase no ciega, con n≥8')
    for (nom,vm),(r,q) in Mm.items():
        t=[]
        for k in(0,1,3,2):
            FF=F1 if k<2 else F2
            for f in((0,1,2) if k<2 else (1,2)): x=(FF==f)&(q[:,k]>=8)&~np.isnan(r[:,k])&~np.isnan(Z.values[:,k]); c=np.corrcoef(r[x,k],Z.values[x,k])[0,1] if x.sum()>100 else np.nan; t.append(f'{c:+.3f}({c*x.sum()**.5:+.1f})' if c==c else '     —     ')
        print(f'  {nom:30s} vm {vm:<6.0f} gol',*t[:3],'| ah',*t[3:6],'| emp',*t[6:8],'| loc',*t[8:])
    print('\nVariantes que ganan con z>1 en ENTRENO y ELEGIR → CIEGO')
    for (nom,vm),(r,q) in Mm.items():
        for s,(k,sg) in LA.items():
            FF=F1 if k<2 else F2; x=np.where(q[:,k]>=8,r[:,k]*sg,np.nan); u=U[s].values
            for ct in(.9,.97):
                um={f:np.nanquantile(x[FF==f],ct) if (~np.isnan(x[FF==f])).sum()>300 else np.nan for f in(0,1,2)}
                if np.isnan(um[0]): um[0]=um[1]
                b={f:inf(u[(FF==f)&(x>=um[f-1])]) for f in(1,2)}; pasa=all(b[f][2]>1 and b[f][0]>=60 for f in(1,2)); d=dict(cat=nom,vm=vm,lado=s,corte=ct,n1=b[1][0],r1=b[1][1],z1=b[1][2],n2=b[2][0],r2=b[2][1],z2=b[2][2],pasa=pasa)
                if pasa:
                    w=(FF==3)&(x>=um[2]); c=inf(u[w]); e=inf(Ub[s].values[w]); tp=pd.Series(u[w]).groupby(G.fecha[w].dt.year.values).agg(['mean','count']); d.update(n3=c[0],r3=c[1],z3=c[2]); print(f'  {nom} vm {vm:.0f} {s} corte {ct}:',tx(b[1]),'|',tx(b[2]),'| CIEGO',tx(c),'| Betfair 2 %',tx(e),'|',' '.join(f'{y}:{100*a:+.0f}({int(c)})' for y,a,c in tp.itertuples()))
                R.append(d)
    R=pd.DataFrame(R); os.makedirs(A+'/salida',exist_ok=True); R.round(3).to_csv(A+'/salida/variantes.csv',index=False); e=R[(R.n1>=60)&(R.n2>=60)]; print('\nvariantes',len(R),'evaluables',len(e),'pasan',int(R.pasa.sum()),'esperadas por azar sin ventaja',round(len(e)*.159**2,1)); print('media ROI entreno',e.r1.mean().round(2),'elegir',e.r2.mean().round(2))
    print(e.assign(s=e[['z1','z2']].min(axis=1)).sort_values('s',ascending=False).head(25).to_string())
