import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
u=cargar(); u=u[u.y.notna()]
print('res raros',0)
# compra a favor
b=u[(u.back>1.01)&(u.back<=60)&(u.vb>=5)].copy(); b['q']=b.back; b['g']=np.where(b.y==1,(b.q-1)*(1-COM),-1.); b['lado']='F:'+b.rol
# en contra (mercados de 3+ salidas o de una sola)
l=u[(u.lay>1.01)&(u.lay<=60)&((u.nsel>2)|(u.nsel==1))].copy(); l['q']=1/(1-1/l.lay); l=l[l.q<=60]; l['g']=np.where(l.y==0,(l.q-1)*(1-COM),-1.); l['lado']='C:'+l.rol
# local/visitante
h=b[b.cs.isin(['home','away'])].copy(); h['lado']='F:'+h.cs
a=pd.concat([b,l,h],ignore_index=True)
a['tr']=pd.cut(a.q,[1.0,1.25,1.6,2.1,3,6,15,60.01],right=False).astype(str)
R=[]
def corre(k,nom):
    for key,x in a[a.ep!='C'].groupby(k,sort=False):
        if x.ev.nunique()<50: continue
        o=[]
        for e in 'EL':
            o+=list(z_ev(x[x.ep==e])) if (x.ep==e).any() else [np.nan,0,0]
        R.append((nom,'|'.join(key),*o,x.q.mean()))
corre(['dep','tipo','lado','tr'],'tramo'); corre(['dep','tipo','lado'],'todo'); corre(['dep','liga','tipo','lado'],'liga')
r=pd.DataFrame(R,columns='fam celda rE nE zE rL nL zL q'.split())
r=r[(r.nE>=30)&(r.nL>=20)]; r.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/a_celdas.csv',index=False)
p=r[(r.zE>=1)&(r.zL>=1)].sort_values('zE',ascending=False); print('celdas',r.fam.value_counts().to_dict(),'pasan',len(p), 'ROI mediano',r[['rE','rL']].median().round(3).to_dict())
p.to_csv('/home/user/ag_datos/ola5/rapidos/salidas/a_pasan.csv',index=False); print(p.round(3).to_string())
