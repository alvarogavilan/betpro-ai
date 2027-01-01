import numpy as np,pandas as pd
from scipy.stats import skellam,spearmanr
m=pd.read_pickle('/home/user/ag_datos/esoccer/m.pkl').sort_values(['date','id'])
a=pd.DataFrame(dict(src='esportsbattle',dur=8,h=m.player1_nick.str.lower(),a=m.player2_nick.str.lower(),t=pd.to_datetime(m.date,utc=True).astype('int64')//10**(9 if str(pd.to_datetime(m.date,utc=True).dtype).startswith('datetime64[ns') else 6 if 'us' in str(pd.to_datetime(m.date,utc=True).dtype) else 0),GH=m.ft_p1,GA=m.ft_p2,RH=m.ht_p1+m.ht_p2,ori=0))
d=pd.read_pickle('/home/user/ag_datos/esoccer/d2.pkl');b=d[d.GH.notna()][['src','dur','h','a','t','GH','GA','RH','L','mf']].assign(ori=1)
x=pd.concat([a,b]).dropna(subset=['GH','GA']).sort_values('t').reset_index(drop=True);x['dia']=pd.to_datetime(x.t,unit='s').dt.date.astype(str)
print(x.dia.iloc[0],x[x.ori==0].dia.max(),x[x.ori==1].dia.min())
W=1/60;A,Df,gg={},{},{};n=len(x);L=np.zeros((n,2));N=np.zeros(n);F=x[['GH','GA']].values.astype(float)
for i,(s,du,h,aa) in enumerate(zip(x.src,x.dur,x.h,x.a)):
    k=(s,du);g=gg.get(k,2.9);h=(k,h);aa=(k,aa);a1,d1,n1=A.get(h,(1,1,0));a2,d2,n2=A.get(aa,(1,1,0));L[i]=g*a1*d2,g*a2*d1;N[i]=min(n1,n2);u,v=F[i]
    w1,w2=max(W,1/(n1+10)),max(W,1/(n2+10));A[h]=(a1+w1*(u/(g*d2)-a1),d1+w1*(v/(g*a2)-d1),n1+1);A[aa]=(a2+w2*(v/(g*d1)-a2),d2+w2*(u/(g*a1)-d2),n2+1);gg[k]=g+(.5*(u+v)-g)/500
x['l1'],x['l2'],x['N']=L[:,0],L[:,1],N;x['E']=(x.GH==x.GA).astype(float);x['p']=skellam.pmf(0,x.l1,x.l2);x['tot']=x.GH+x.GA;x['mu']=x.l1+x.l2
x.to_pickle('/home/user/ag_datos/ola5/esoccer/datos/x.pkl')
def indice(q,c=30):
    base=q.E.sum()/q.p.sum();t=pd.concat([q[['h','E','p']].set_axis(['k','E','p'],axis=1),q[['a','E','p']].set_axis(['k','E','p'],axis=1)]).groupby('k')[['E','p']].sum();return ((t.E+c*base)/(t.p+c)).where(t.p>=10).dropna(),base
def informe(q,ix,cortes,tag):
    q=q.assign(i=(q.h.map(ix)+q.a.map(ix))/2).dropna(subset=['i']);q['g']=np.digitize(q.i,cortes)
    print('\n'+tag,'n',len(q),'cortes',np.round(cortes,3));r=q.groupby('g').agg(n=('E','size'),real=('E','mean'),poisson=('p','mean'),goles=('tot','mean'),previsto=('mu','mean'));r['exceso']=r.real/r.poisson;r['cuota_min_5%']=1.05/r.real;print(r.round(3).to_string())
    hi,lo=q.g==2,q.g==0;v=(q.E-q.p);df=v[hi].mean()-v[lo].mean();inf=np.where(hi,(v-v[hi].mean())/hi.sum(),np.where(lo,-(v-v[lo].mean())/lo.sum(),0));se=np.sqrt((pd.Series(inf,index=q.dia).groupby(level=0).sum()**2).sum());print('alto-bajo %+.3f z %.2f'%(df,df/se));return q
e=x[(x.src=='esportsbattle')&(x.dur==8)];tr=e[(e.ori==0)&(e.dia>='2025-07-15')&(e.N>=30)];ix,bs=indice(tr)
ref=e[(e.ori==0)&(e.dia>='2026-01-01')&(e.N>=30)];ri=((ref.h.map(ix)+ref.a.map(ix))/2).dropna();c=ri.quantile([1/3,2/3]).values
q=informe(e[e.ori==1],ix,c,'EXAMEN A Battle 8 min diciembre, índice hasta julio')
q=q.assign(s=pd.cut(pd.to_datetime(q.dia).dt.day,[0,16,23,31]));print(q.groupby(['s','g'],observed=True).apply(lambda z:round(z.E.sum()/z.p.sum(),2)).unstack().to_string())
j=pd.concat([e[e.ori==1][['h','E','p']].set_axis(['k','E','p'],axis=1),e[e.ori==1][['a','E','p']].set_axis(['k','E','p'],axis=1)]).groupby('k').agg(n=('E','size'),E=('E','sum'),p=('p','sum')).query('n>=80').join(ix.rename('ix'),how='inner');print('jugadores en común',len(j),spearmanr(j.ix,j.E/j.p))
for s in ('valhalla','valkyrie','esportsbattle'):
    w=x[(x.src==s)&(x.dur==8)&(x.ori==1)];t=w[w.dia<'2026-12-20'];i2,b2=indice(t,15);ri=((t.h.map(i2)+t.a.map(i2))/2).dropna();informe(w[w.dia>='2026-12-20'],i2,ri.quantile([1/3,2/3]).values,'EXAMEN B '+s)
print('\nEXAMEN C: 0-0 al descanso, diciembre')
z=x[(x.ori==1)&(x.RH==0)].copy();z['p2']=skellam.pmf(0,z.l1/2,z.l2/2);print(z.groupby(['src','dur']).agg(n=('E','size'),real=('E','mean'),poisson=('p2','mean'),goles2=('tot','mean'),prev=('mu',lambda v:v.mean()/2)).round(3).to_string())
