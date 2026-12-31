"""P34 y P35 NCAAF bowls (cfb/base.pkl con conferencia ESPN)."""
import pandas as pd,numpy as np
b=pd.read_pickle('/home/user/ag_datos/cfb/base.pkl'); b=b[b.ph.notna()].sort_values('t')
def z(r,d=None): r=np.asarray(r,float); return f'n{len(r)} {r.mean()*100:+.1f}% z{r.mean()/(r.std(ddof=1)/np.sqrt(len(r))):+.1f}' if len(r)>2 else f'n{len(r)}'
PC={'1','4','5','8','9','2'} # ACC, Big 12, Big Ten, SEC, Pac-12, (2=ACC antiguo)
print(b.groupby('hconf').noml.agg(lambda x:x.mode()[0]).to_dict())
b['l']=b.hl.fillna(b.chl).fillna(b.dhl); q=b[(b.tipo==3)&b.l.notna()&~b.nota.fillna('').str.contains('Playoff|CFP|Semifinal|National Championship|First Round|Quarterfinal',case=False)].copy()
PC={'1','4','5','8','9'}; q['hp']=q.hconf.astype(str).isin(PC); q['ap']=q.aconf.astype(str).isin(PC)
m=q.ph-q.pa+q.l; qh=q.dqh.fillna(1.909); qa=q.dqa.fillna(1.909); q['rh']=np.where(m==0,0,np.where(m>0,qh-1,-1)); q['ra']=np.where(m==0,0,np.where(m<0,qa-1,-1))
c1=q.hp&~q.ap&(q.l<0); c2=~q.hp&q.ap&(q.l>0); r=pd.concat([q.ra[c1],q.rh[c2]]); t=q.temp.reindex(r.index)
print('P34 pequeño contra favorito grande en bowl | todo',z(r),'| 2016+',z(r[t>=2016]),'| 2006-15',z(r[t<2016]),'| 2021+',z(r[t>=2021])); print(r.groupby(t).agg(['size','mean']).T.round(2).to_string())
F=b[(b.tipo==2)&b.neu.astype(bool)&(b.hconf==b.aconf)&(((b.t.dt.month==12)&(b.t.dt.day<=9))|((b.t.dt.month==11)&(b.t.dt.day>=30)))]; per=set(zip(F.temp,np.where(F.ph<F.pa,F.h,F.a))); print('finales',len(F))
h=pd.Series([(a,c) in per for a,c in zip(q.temp,q.h)],index=q.index); a=pd.Series([(x,c) in per for x,c in zip(q.temp,q.a)],index=q.index); r=pd.concat([q.ra[h&~a],q.rh[a&~h]]); t=q.temp.reindex(r.index); print('P35 contra el que perdió la final | todo',z(r),'| 2006-15',z(r[t<2016]),'| 2016+',z(r[t>=2016]))
