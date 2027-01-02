import numpy as np,pandas as pd,sys
from scipy.stats import norm
from scipy.optimize import minimize
CIEGO=sys.argv[1:]  # variantes autorizadas a abrir
N=pd.read_pickle('N.pkl'); J=pd.read_pickle('jug.pkl'); W=pd.read_pickle('/home/user/ag_datos/basket/base.pkl')['wnba']
N['mar']=N.ph-N.pa; N['i']=range(len(N))
ep=np.where(N.temp<=2015,0,np.where(N.temp<=2020,1,2)); EN=ep==0
def res(x,q): return np.where(np.isnan(x),np.nan,np.where(x>0,q-1,np.where(x<0,-1,0.)))
sp,to=N.sp.values,N.to.values
H=res(N.mar.values+sp,N.qh.values); A=res(-N.mar.values-sp,N.qa.values); O=res(N.pts.values-to,N.qo.values); U=res(to-N.pts.values,N.qu.values)
MH=res(np.where(N.mlh.notna(),N.mar,np.nan),N.mlh.values); MA=res(np.where(N.mla.notna(),-N.mar,np.nan),N.mla.values)
V={}
def lado(c_h,c_a,h=H,a=A): return np.where(c_h&~c_a,h,np.where(c_a&~c_h,a,np.nan))
def si(c,y): return np.where(c,y,np.nan)
def prev(s,k): return s.shift(1).rolling(k,min_periods=50).mean()
favh,fava=sp<0,sp>0; ab=np.abs(sp)
# --- A
rt=to-prev(N.to,300).values; lo,hi=np.nanpercentile(rt[EN],[100/3,200/3])
P=(1/N.mlh/(1/N.mlh+1/N.mla)).values; coh=np.abs(P-norm.cdf(-sp/12.5))<=.08
DOG=si(coh,lado(fava,favh,MH,MA)); FAV=si(coh,lado(favh,fava,MH,MA)); g6=ab>=6
V['A1 no fav ganador, h>=6, total alto']=si(g6&(rt>=hi),DOG); V['A2 fav ganador, h>=6, total bajo']=si(g6&(rt<=lo),FAV)
V['A3 no fav ganador, h>=6, total bajo']=si(g6&(rt<=lo),DOG); V['A4 fav ganador, h>=6, total alto']=si(g6&(rt>=hi),FAV)
ok=EN&~np.isnan(sp)&~np.isnan(to); win=(N.mar>0).values
f=lambda t,s=sp,T=to: norm.cdf(t[0]-s/(t[1]*np.sqrt(T/200)))
t=minimize(lambda t:-np.mean(np.log(np.clip(np.where(win[ok],f(t)[ok],1-f(t)[ok]),1e-6,1))),[0,12.],method='Nelder-Mead').x; print('modelo físico a,s',t.round(3))
p=f(t); eh=p*N.mlh.values-1; ea=(1-p)*N.mla.values-1; ed=np.where(fava,eh,ea); ef=np.where(favh,eh,ea)
V['A5 no fav ganador, modelo >0']=si(ed>0,DOG); V['A6 fav ganador, modelo >0']=si(ef>0,FAV)
V['A7 modelo >=3%']=si(coh&(ab>0),lado(eh>=.03,ea>=.03,MH,MA))
d=pd.Series(np.where(coh,P-norm.cdf(-sp/12.5),np.nan)); d=(d-prev(d,300)).values
V['A8 hcap del lado del ganador']=lado(d>=.02,d<=-.02); V['A9 al contrario']=lado(d<=-.02,d>=.02)
# --- equipo-partido
T=J.groupby(['id','te'])[['fgm','fga','tm','ta','fm','fa','orb','drb','to_','pts']].sum().reset_index()
top=J.sort_values('mi',ascending=False).groupby(['id','te']).head(5).groupby(['id','te']).mi.mean().rename('top5').reset_index(); T=T.merge(top,on=['id','te'])
b=N[['id','i','fecha','temp','tipo','h','a','ph','pa']]
L=pd.concat([b.assign(te=b.h.astype(str),ri=b.a.astype(str),pf=b.ph,pc=b.pa,loc=1),b.assign(te=b.a.astype(str),ri=b.h.astype(str),pf=b.pa,pc=b.ph,loc=0)])[['id','i','fecha','temp','tipo','te','ri','pf','pc','loc']]
L=L.merge(T,on=['id','te'],how='left').merge(T.rename(columns={'te':'ri',**{c:'r_'+c for c in T.columns if c not in('id','te')}}),on=['id','ri'],how='left').sort_values(['te','fecha','i']).reset_index(drop=True)
lg=L.groupby('temp')[['tm','ta','fm','fa']].sum(); p3=(lg.tm/lg.ta).shift(1).bfill(); pf=(lg.fm/lg.fa).shift(1).bfill()
def prep(L,p3,pf):
    L['p3']=L.temp.map(p3); L['pf1']=L.temp.map(pf); g=L.groupby(['te','temp'])
    cm=g.tm.cumsum()-L.tm; ca=g.ta.cumsum()-L.ta; own=(cm+300*L.p3)/(ca+300)
    L['s3']=3*(L.tm-L.ta*own); L['r3']=3*(L.r_tm-L.r_ta*L.p3); L['neta']=L.s3-L.r3-(L.r_fm-L.r_fa*L.pf1); L['punt']=L.s3+L.r3
    L['neta10']=g.neta.transform(lambda s:s.shift(1).rolling(10,min_periods=8).mean()); L['punt5']=g.punt.transform(lambda s:s.shift(1).rolling(5,min_periods=5).mean())
    return L
L=prep(L,p3,pf); g=L.groupby(['te','temp'])
L['w']=(L.pf>L.pc)*1.; nj=g.cumcount(); w=(g.w.cumsum()-L.w)/nj; F=g.pf.cumsum()-L.pf; C=g.pc.cumsum()-L.pc; L['pyt']=np.where(nj>=20,w-F**14/(F**14+C**14),np.nan)
L['dias']=g.fecha.diff().dt.days; L['top_1']=np.where(L.dias<=3,g.top5.shift(1),np.nan)
L['top_3']=np.where((L.fecha-g.fecha.shift(3)).dt.days<=6,(g.top5.shift(1)+g.top5.shift(2)+g.top5.shift(3))/3,np.nan)
L['neta1']=np.where(g.ri.shift(1)==L.ri,g.neta.shift(1),np.nan); L['punt1']=np.where(g.ri.shift(1)==L.ri,g.punt.shift(1),np.nan); L['topA']=g.top5.shift(1)
L['f3']=L.ta/L.fga; L['ro']=L.orb/(L.orb+L.r_drb); L['rc']=L.r_orb/(L.r_orb+L.drb); L['pp']=L.to_/(L.fga+.44*L.fa+L.to_); L['pz']=L.r_to_/(L.r_fga+.44*L.r_fa+L.r_to_)
for c in('f3','ro','rc','pp','pz'): L['m_'+c]=g[c].transform(lambda s:s.shift(1).expanding(10).mean())
# traspasos
q=J[J.mi>=10].merge(b[['id','fecha','temp']],on='id').sort_values(['j','fecha']); qg=q.groupby(['j','temp'])
cam=(qg.te.shift(1)!=q.te)&qg.te.shift(1).notna(); q['fc']=q.fecha.where(cam); q['fc']=qg.fc.ffill() if False else q.groupby(['j','temp']).fc.ffill()
q['nue']=(q.fecha-q.fc).dt.days<=21; nn=q.groupby(['id','te']).nue.sum().rename('nue').reset_index(); L=L.merge(nn,on=['id','te'],how='left'); L=L.sort_values(['te','fecha','i']); L['nue1']=L.groupby(['te','temp']).nue.shift(1)
L=L.sort_values(['i','loc'])
x=L.sort_values(['fecha','i']); med={}
for c in('f3',): 
    s=x['m_'+c]; r=[]
    r=s.shift(1).rolling(600,min_periods=200); x['alto']=s>=r.quantile(2/3); x['bajo']=s<=r.quantile(1/3)
L=L.merge(x[['i','loc','alto','bajo']],on=['i','loc'])
h_=L[L['loc']==1].set_index('i').reindex(range(len(N))); a_=L[L['loc']==0].set_index('i').reindex(range(len(N)))
hv=lambda c:h_[c].values.astype(float); av=lambda c:a_[c].values.astype(float)
alt=(hv('alto')==1)&(av('alto')==1); baj=(hv('bajo')==1)&(av('bajo')==1)
V['A10 no fav ganador, h>=6, los dos triplistas']=si(g6&alt,DOG)
# --- B
m1=(N.h1-N.a1).values; h2=(N.ph-N.h1).values-(N.pa-N.a1).values; s2=N.sp2.values; t2=(N.pts-N.h1-N.a1).values; c9=np.full(len(N),1.909)
H2=res(h2+s2,c9); A2=res(-h2-s2,c9); O2=res(t2-N.to2.values,c9); U2=res(N.to2.values-t2,c9)
V['B1 2M pierde de 1-3']=lado((m1<0)&(m1>=-3),(m1>0)&(m1<=3),H2,A2); V['B2 2M pierde de 1']=lado(m1==-1,m1==1,H2,A2)
V['B3 2M local no fav gana >=3']=si((sp>0)&(m1>=3),H2); V['B4 2M visit no fav gana >=3']=si((sp<0)&(m1<=-3),A2)
fh,fa=(sp<=-7)&(m1>=15),(sp>=7)&(m1<=-15); V['B5 2M paliza del fav: no fav']=lado(fa,fh,H2,A2); V['B6 2M paliza del fav: fav']=lado(fh,fa,H2,A2)
q2=(N.hq2-N.aq2).values; V['B7 2M contra el que gana 2C>=10']=lado(q2<=-10,q2>=10,H2,A2); V['B8 2M con el que gana 2C>=10']=lado(q2>=10,q2<=-10,H2,A2)
dq=(N.hq2+N.aq2-N.hq1-N.aq1).values; l,u=np.nanpercentile(dq[EN],[10,90]); V['B9 2M 2C>>1C Mas']=si(dq>=u,O2); V['B10 2M 2C>>1C Menos']=si(dq>=u,U2); V['B11 2M 2C<<1C Mas']=si(dq<=l,O2); V['B12 2M 2C<<1C Menos']=si(dq<=l,U2)
# --- C
def ext(d,q,pos=True):  # contra el de d alto si pos (d=local-visitante)
    c=np.nanpercentile(np.abs(d[EN]),100-q); return lado(d<=-c,d>=c) if pos else lado(d>=c,d<=-c)
dn=hv('neta10')-av('neta10'); V['C1 contra suerte 10%']=ext(dn,10); V['C2 contra suerte 20%']=ext(dn,20)
sp5=hv('punt5')+av('punt5'); c=np.nanpercentile(sp5[EN],[10,20,80,90]); V['C3 puntos con suerte 10% Menos']=si(sp5>=c[3],U); V['C4 puntos con suerte 20% Menos']=si(sp5>=c[2],U); V['C5 sin suerte 10% Mas']=si(sp5<=c[0],O); V['C6 sin suerte 20% Mas']=si(sp5<=c[1],O)
dp=hv('pyt')-av('pyt'); V['C7 contra record afortunado 10%']=ext(dp,10); V['C8 contra record afortunado 20%']=ext(dp,20)
# --- D
a1,b1=hv('top_1'),av('top_1'); V['D1 contra cargado >=40']=lado((b1>=40)&(a1<37),(a1>=40)&(b1<37)); V['D2 contra cargado 3 partidos 10%']=ext(hv('top_3')-av('top_3'),10)
V['D3 los dos >=39 Menos']=si((a1>=39)&(b1>=39),U); V['D4 con descansado <=29']=lado((a1<=29)&(b1>=35),(b1<=29)&(a1>=35))
V['D5 cargado y jugo ayer']=lado((b1>=40)&(a1<37)&(av('dias')==1),(a1>=40)&(b1<37)&(hv('dias')==1))
n1,n2=hv('nue1')>=2,av('nue1')>=2; V['E1 contra traspasos']=lado(n2,n1); V['E2 traspasos Menos']=si(n1|n2,U); V['E3 traspasos Mas']=si(n1|n2,O)
V['F1 triplistas, h>=6 no fav']=si(g6&alt,lado(fava,favh)); V['F2 no triplistas, h>=6 fav']=si(g6&baj,lado(favh,fava))
ro=hv('m_ro')+av('m_rc')-av('m_ro')-hv('m_rc'); V['F3 rebote a favor']=ext(ro,10,False); V['F4 rebote en contra']=ext(ro,10)
pe=hv('m_pp')+av('m_pz')-av('m_pp')-hv('m_pz'); V['F5 menos perdidas a favor']=ext(pe,10); V['F6 menos perdidas en contra']=ext(pe,10,False)
po=(N.tipo==3).values; x1=np.where(po,hv('neta1')-av('neta1'),np.nan); c=np.nanpercentile(np.abs(x1[EN]),200/3); V['G1 serie contra afortunado']=lado(x1<=-c,x1>=c)
x2=np.where(po,hv('punt1'),np.nan); x2=np.where(po,(hv('punt1')+av('punt1'))/2,np.nan); c=np.nanpercentile(x2[EN],[100/3,200/3]); V['G2 serie puntos con suerte Menos']=si(x2>=c[1],U); V['G3 serie sin suerte Mas']=si(x2<=c[0],O)
V['G4 serie los dos >=41 Menos']=si(po&(hv('topA')>=41)&(av('topA')>=41)&~np.isnan(x1),U)
so=N.s_spo.values; sc=N.s_sp.values; V['I1 con el nuevo favorito']=lado((so>0)&(sc<0),(so<0)&(sc>0)); V['I2 contra el nuevo favorito']=lado((so<0)&(sc>0),(so>0)&(sc<0))
# --- J WNBA
W=W[W.tipo!=1].sort_values(['fecha','t']).reset_index(drop=True); W['i']=range(len(W))
ew=np.where(W.temp<=2021,0,np.where(W.temp<=2023,1,2)); Z=[]
for s,o,l in(('h','a',1),('a','h',0)): Z.append(pd.DataFrame(dict(i=W.i,fecha=W.fecha,temp=W.temp,te=W[s],tm=W['tm_'+s],ta=W['ta_'+s],r_tm=W['tm_'+o],r_ta=W['ta_'+o],r_fm=W['ftm_'+o],r_fa=W['fta_'+o],fm=W['ftm_'+s],fa=W['fta_'+s],loc=l)))
Z=pd.concat(Z).sort_values(['te','fecha','i']); lg=Z.groupby('temp')[['tm','ta','fm','fa']].sum(); Z=prep(Z,(lg.tm/lg.ta).shift(1).bfill(),(lg.fm/lg.fa).shift(1).bfill())
zh=Z[Z['loc']==1].set_index('i').reindex(range(len(W))); za=Z[Z['loc']==0].set_index('i').reindex(range(len(W))); e0=ew==0
wH=res((W.ph-W.pa+W.sp).values,W.qh.values); wA=res((W.pa-W.ph-W.sp).values,W.qa.values); wO=res((W.pts-W.to).values,W.qo.values); wU=res((W.to-W.pts).values,W.qu.values)
d=(zh.neta10-za.neta10).values; c=np.nanpercentile(np.abs(d[e0]),80); VW={'J1 WNBA contra suerte':lado(d<=-c,d>=c,wH,wA)}; d=(zh.punt5+za.punt5).values; c=np.nanpercentile(d[e0],[20,80]); VW['J2 WNBA con suerte Menos']=si(d>=c[1],wU); VW['J3 WNBA sin suerte Mas']=si(d<=c[0],wO)
def est(y,m,f):
    k=m&~np.isnan(y); n=k.sum()
    if n<5: return n,np.nan,np.nan
    r=y[k].mean(); s=pd.Series(y[k]-r).groupby(f[k]).sum(); return n,r*100,r*n/np.sqrt((s**2).sum())
if __name__=='__main__':
    print(len(V)+len(VW),'variantes'); pasan=[]
    for nom,y,e,f in [(k,v,ep,N.fecha.values) for k,v in V.items()]+[(k,v,ew,W.fecha.values) for k,v in VW.items()]:
        a,b=est(y,e==0,f),est(y,e==1,f); ps=all(x[0]>=100 and x[1]>0 and x[2]>=1 for x in(a,b)); pasan+=[nom]*ps
        s=f'{nom:45s} ENT n{a[0]:5d} {a[1]:+6.1f}% z{a[2]:+5.2f} | ELE n{b[0]:5d} {b[1]:+6.1f}% z{b[2]:+5.2f}'+('  PASA' if ps else '')
        if ps and 'ciego' in CIEGO: c=est(y,e==2,f); s+=f' | CIEGO n{c[0]:5d} {c[1]:+6.1f}% z{c[2]:+5.2f}'
        print(s)
    print('pasan',pasan)
