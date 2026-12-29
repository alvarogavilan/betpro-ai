"""Uso: estudio.py <mlb_ap.pkl.todos>. Protocolo en PROTOCOLO.md"""
import sys,numpy as np,pandas as pd
G=pd.read_pickle(sys.argv[1]); G=G[(G.tipo=='R')&(G.runs.notna())].copy(); G['dia']=pd.to_datetime(G.fecha); G=G.sort_values(['dia','hora','pk']).reset_index(drop=True)
G.loc[~G.ap.between(5,16),'ap']=np.nan; G.loc[~G.ci.between(5,16),'ci']=np.nan; G['ref']=G.ci.fillna(G.linea.where(G.linea.between(5,16))); G['res']=(G.runs-G.ref).clip(-12,12); D=G.dia.values.astype('datetime64[D]').astype(int); G['d']=D
def previo(clave,val,dias=None,ult=None,K=0,temp=False):
    """suma/n de val en filas anteriores (día < hoy) con la misma clave"""
    out=np.full(len(G),np.nan); H={}
    for d,ix in G.groupby('d').indices.items():
        for i in ix:
            for k in clave(i):
                h=H.get(k)
                if h is None: continue
                if dias: h=[x for x in h if x[0]>=d-dias]
                if temp: h=[x for x in h if x[2]==TE[i]]
                if ult: h=h[-ult:]
                if h: v=sum(x[1] for x in h)/(len(h)+K); out[i]=v if np.isnan(out[i]) else out[i]+v
        for i in ix:
            if val[i]==val[i]:
                for k in clave(i): H.setdefault(k,[]).append((d,val[i],TE[i]))
    return out
TE=G.temp.values; L,V,VE,U=G.loc_id.values,G.vis_id.values,G.venue.values,G.ump.values; r=G.res.values; dos=lambda i:(L[i],V[i])
ser=G.groupby(['loc_id','vis_id','temp']); ay=(G.d-ser.d.shift(1))==1
G['r1']=(ser.ref.shift(1)-G.ap).where(ay); G['r2']=ser.res.shift(1).where(ay)
G['r3']=previo(dos,(G.n_ent-9).clip(0,9).astype(float).values,dias=2); G['r4']=previo(dos,r,dias=3); G['r5']=previo(dos,r,ult=10,dias=40)
G['r6']=previo(lambda i:(VE[i],),r,temp=True,K=20); G['r7']=previo(lambda i:(U[i],) if U[i]==U[i] else (),r,K=40)
q=G.groupby('d').agg(s=('res','sum'),n=('res','count'),m=('ci','count')); G['mv']=G.ci-G.ap; q['mv']=G.groupby('d').mv.sum(); q['mn']=G.groupby('d').mv.count(); q=q.reindex(range(q.index.min(),q.index.max()+1)).fillna(0)
a=q.rolling(14,min_periods=1).sum().shift(1); b=q.rolling(7,min_periods=1).sum().shift(1); G['r8']=G.d.map(a.s/a.n.where(a.n>50)); G['r9']=G.d.map(b.mv/b.mn.where(b.mn>30))
no=(G.dn=='night').astype(float).values; dl=G.dn.eq('day'); G['r10']=np.where(dl,np.nan_to_num(previo(dos,no,dias=1)),0.)
F=['r%d'%k for k in range(1,11)]; X=G[(G.sched_ent!=7)&G.ap.notna()&G.temp.isin([2011,2012,2013,2014,2015,2016,2017,2018,2019,2021,2024,2025,2026])].copy()
X['f']=np.select([X.temp<=2015,X.temp<=2021],[1,2],3); X['qm']=X.qo.fillna(1.89); X['qn']=X.qu.fillna(1.89)
X['uo']=np.where(X.runs>X.ap,X.qm-1,np.where(X.runs<X.ap,-1.,0)); X['uu']=np.where(X.runs<X.ap,X.qn-1,np.where(X.runs>X.ap,-1.,0))
cal=(X.fc_temperature_2m.notna())&False
def inf(u): u=np.asarray(u,float); return (len(u),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>20 else (len(u),0,0)
fm=lambda t:'n %5d %+6.1f%% z %+5.2f'%t
print('base',{f:(fm(inf(X[X.f==f].uo)),fm(inf(X[X.f==f].uu))) for f in(1,2,3)}); print('precio Menos',X.groupby('f').qn.mean().round(3).to_dict())
def prueba(nom,s):   # s: valor por fila; alto → Más
    T=X.f==1; S=[]
    for lado,p in [(l,p) for l in('Más','Menos') for p in PC]:
        c=s[T].quantile(1-p if lado=='Más' else p); m=(s>=c) if lado=='Más' else (s<=c)
        if m[T].mean()>.35: S.append((nom,lado,p,None)); print(f'{nom:26s} {lado:5s} {p} no corta'); continue
        t=[inf(X[m&(X.f==f)]['uo' if lado=='Más' else 'uu']) for f in(1,2)]; ok=t[0][1]>0 and t[0][2]>=1 and t[1][1]>0
        print(f'{nom:26s} {lado:5s} {p}',*[fm(x) for x in t],'→ CIEGO '+fm(inf(X[m&(X.f==3)]['uo' if lado=='Más' else 'uu'])) if ok else '')
        if ok: P[nom,lado,p]=m
P={}; PC=[.1]
for k in F:
    s=X[k].astype(float); T=(X.f==1)&s.notna(); sg=np.sign(np.corrcoef(s[T],(X.runs-X.ap)[T].clip(-12,12))[0,1]); prueba(f'{k} ({"+" if sg>0 else "-"}) mov {np.corrcoef(s[T&X.mv.notna()],X.mv[T&X.mv.notna()])[0,1]:+.3f}',s*sg)
Z=X[F].astype(float); mu,sd=Z[X.f==1].mean(),Z[X.f==1].std(); Z=((Z-mu)/sd).fillna(0).clip(-4,4); Z['c']=1.; PC=[.05,.1]
for n,y in (('modelo A movimiento',X.mv.clip(-2,2)),('modelo B carreras',(X.runs-X.ap).clip(-12,12))):
    T=(X.f==1)&y.notna(); w=np.linalg.solve(Z[T].T@Z[T]+50*np.eye(11),Z[T].T@y[T]); s=pd.Series(Z.values@w,index=X.index); print(n,dict(zip(F,np.round(w,3))),'corr',{f:round(np.corrcoef(s[(X.f==f)&y.notna()],y[(X.f==f)&y.notna()])[0,1],3) for f in(1,2)}); prueba(n,s)
for k,m in P.items():
    z=X[m&(X.f==3)]; o=k[1]=='Más'; u=z['uo' if o else 'uu']; q=z['qm' if o else 'qn']; print(k,'por año',{int(y):fm(inf(w)) for y,w in u.groupby(z.temp)},'cuota −3 %',round(100*np.where(u>0,q*.97-1,u).mean(),1))
