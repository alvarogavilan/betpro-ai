import sys; from base import *
import warnings; warnings.filterwarnings('ignore')
AB='abrir' in sys.argv
D=pd.read_parquet('nba_h1.parquet'); D=D[D.ses.between(2012,2026)].sort_values(['f','id']); D['min']=D['min'].fillna(0)
j=D[D['min']>0].copy(); g=j.groupby(['ses','j']); j['np']=g.cumcount(); j['mm']=(g['min'].cumsum()-j['min'])/j.np.clip(lower=1); j['mp']=(g.pts.cumsum()-j.pts)/j.np.clip(lower=1)
j[['m1','ult','m2','p1','f1']]=j[['m1','ult','m2','p1','f1']].fillna(0); j['fuera']=24-j.ult
j.to_pickle('nba_j.pkl')
# calibrado de N1 solo contra si vuelve
c=j[j.tit&(j.np>=5)&(j.f1<=2)&(j.m1>0)]
for mm in (28,32):
    for fu in (3,6,7.5,9,10.5,12,15): x=c[(c.mm>=mm)&(c.fuera>=fu)]; print('media ≥',mm,'fuera ≥',fu,'n',len(x),'por partido',round(len(x)/c.id.nunique(),3),'no vuelve %.2f'%(x.m2<=.5).mean(),'min 2.ª %.1f'%x.m2.mean(),'(normal %.1f)'%c[c.mm>=mm].m2.mean())
def rasgos(j):
    R=[]
    for (i,l),x in j.groupby(['id','loc']):
        t=x[x.tit&(x.np>=5)]; b=x[~x.tit&(x.np>=5)]; les=t[(t.f1<=2)&(t.mm>=28)&(t.m1>0)]
        s=x[x.np>=5].sort_values('mp').tail(1)
        R.append((i,l,int((les.fuera>=9).sum()),int(((les.fuera>=9)&(les.mm>=32)).sum()),int((les.fuera>=12).sum()),(t.m1-t.mm/2).sum() if len(t)>=4 else np.nan,(b.p1-b.mp/2).sum() if len(t)>=4 else np.nan,(s.p1-s.mp/2).iloc[0] if len(s) else np.nan))
    r=pd.DataFrame(R,columns=['id','l','n9','n9b','n12','dm','bb','es']).set_index(['id','l']).unstack(); r.columns=[a+('h' if b==1 else 'a') for a,b in r.columns]; return r.reset_index()
if __name__=='__main__':
    r=rasgos(j); r.to_pickle('nba_r.pkl'); U=pd.read_pickle('/home/user/ag_datos/basket_vivo/un.pkl'); U['id']=U.id.astype(int); U=U[U.temp>=2011].drop_duplicates('id')
    d=U[['id','fecha','temp','l2','s2','v1','vf','v2','h1','hf','h2','nj']].merge(r,on='id'); print('partidos',len(d),d.groupby('temp').size().to_dict())
    c=pd.read_pickle('/home/user/ag_datos/basket_vivo/un.pkl'); print('columnas v1/h1: ',d[['v1','h1']].mean().tolist())
    hh=d.hf-d.h1; aa=d.vf-d.v1; zs=hh-aa+d.s2; zt=hh+aa-d.l2; print('control z hcp',zs.mean().round(2),zs.std().round(1),'total',zt.mean().round(2),zt.std().round(1))
    f=np.where(d.temp<=2015,1,np.where(d.temp<=2018,2,3)); dia=d.fecha; yr=d.temp.values; T=lambda m,z:np.where(m,paga(z),np.nan); E=f==1
    def lado(ch,ca): return np.where(ch&~ca,-1,np.where(ca&~ch,1,0))   # contra el afectado
    for n,c in (('N1a titular ≥28 min, fuera ≥9 min → contra','n9'),('N1b titular ≥32 min → contra','n9b'),('N1d fuera ≥12 min → contra','n12')):
        s=lado(d[c+'h']>0,d[c+'a']>0); reg(n,T(s!=0,zs*s),f,dia,abrir=AB,anyo=yr)
        if c=='n9': reg('N1c lesión probable → Menos',T(s!=0,-zt),f,dia,abrir=AB,anyo=yr)
    for nom,c,sg in (('N2 titulares usados menos → a favor','dm',-1),('N3 banquillo caliente → contra','bb',-1),('N4 estrella fría → a favor','es',-1)):
        x=d[c+'h']-d[c+'a']
        for p in (.1,.05):
            lo,hi=x[E].quantile(p),x[E].quantile(1-p); s=np.where(x>=hi,sg,np.where(x<=lo,-sg,0)); reg(f'{nom} {int(p*100)} %',T(s!=0,zs*s),f,dia,abrir=AB,anyo=yr)
    x=d.dmh+d.dma; reg('N2 titulares de los dos muy usados → Menos 10 %',T(x>=x[E].quantile(.9),-zt),f,dia,abrir=AB,anyo=yr); reg('N2 titulares poco usados → Más 10 %',T(x<=x[E].quantile(.1),zt),f,dia,abrir=AB,anyo=yr); fin()
