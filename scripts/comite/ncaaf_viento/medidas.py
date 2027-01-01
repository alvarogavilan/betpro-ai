"""Une partidos, previsión, normal y eje. Uso: medidas.py <dir datos>. Salida <dir>/m.pkl. No calcula ganancias."""
import sys,json,glob,numpy as np,pandas as pd
O=sys.argv[1]; P=pd.read_pickle(O+'/p.pkl'); V=[v[0] for v in json.load(open(O+'/v.json'))]; ix={k:i for i,k in enumerate(V)}; E=json.load(open(O+'/ejes.json')); ej=np.array([E[k]['eje'] if k in E else np.nan for k in V])
d=pd.to_datetime(P.dia,utc=True); h=(P.t-d)/pd.Timedelta(hours=1); P['mod']=np.where(P.dia<'2020-01-01','gefs',np.where(P.temp>=2021,'gfs','')); P['hv']=np.where(P['mod']=='gefs',((h+1.5)/3).round()*3,(h+1).round()).astype(int); P['s']=P.sede_id.map(ix)
for c in['u','v','T','u2','v2','nV','nC','nA','nT','nn']: P[c]=np.nan
r=np.radians(ej); sx,cx=np.sin(r),np.cos(r); AR={c:np.full(len(P),np.nan) for c in['u','v','T','u2','v2','nV','nC','nA','nT','nn']}
def comp(u,v,s,g=0): # cruzado, a lo largo
    a=np.radians(ej[s]+g); return abs(u*np.cos(a)-v*np.sin(a)),abs(u*np.sin(a)+v*np.cos(a))
for M in('gefs','gfs'):
    Z=[np.load(f) for f in sorted(glob.glob(f'{O}/w_{M}_*.npz'))]; dia,H,K,R=(np.concatenate([z[c] for z in Z]) for c in('dia','h','k','R')); t=pd.to_datetime(dia); dy=t.dayofyear.values.copy(); dy=np.where(dy<60,dy+365,dy); y=np.where(t.month<7,t.year-1,t.year)
    pos={(a,b,c):i for i,(a,b,c) in enumerate(zip(dia,H,K))}; k1=K==1; U,W,T=R[:,0],R[:,1],R[:,2]; S=np.hypot(U,W); C=abs(U*cx-W*sx); A=abs(U*sx+W*cx); np.savez_compressed(f'{O}/clima_{M}.npz',dy=dy,y=y,H=H,k=K,U=U,W=W)
    print(M,R.shape,'huecos',np.isnan(U).mean().round(4),'viento medio',np.nanmean(S).round(1))
    q=P[P['mod']==M]; X={}
    for i,di,hh,s,ye in zip(q.index,q.dia,q.hv,q.s,q.temp):
        j=pos.get((di,hh,1)); 
        if j is None: continue
        AR['u'][i],AR['v'][i],AR['T'][i]=R[j,:,s]; j2=pos.get((di,hh,2))
        if j2 is not None: AR['u2'][i],AR['v2'][i]=R[j2,:2,s]
        m=X.get((di,hh))
        if m is None: m=X[di,hh]=np.where(k1&(y!=ye)&(abs(dy-dy[j])<=12)&(abs(H-hh)<=(1 if M=='gfs' else 0)))[0]
        if len(m)>=15: AR['nV'][i],AR['nC'][i],AR['nA'][i],AR['nT'][i],AR['nn'][i]=[np.nanmean(S[m,s]),np.nanmean(C[m,s]) if ej[s]==ej[s] else np.nan,np.nanmean(A[m,s]) if ej[s]==ej[s] else np.nan,np.nanmean(T[m,s]),len(m)]
for c in AR: P[c]=AR[c]
P['V']=np.hypot(P.u,P.v); P['V2']=np.hypot(P.u2,P.v2); P['C'],P['A']=comp(P.u.values,P.v.values,P.s.values); P['eje']=ej[P.s]
for a in'VCA': P['r'+a]=P[a]-P['n'+a]
P['rT']=P['T']-P.nT
# tipo de equipo: partidos anteriores de los últimos 365 días
e=pd.read_pickle(O+'/eq.pkl'); e['game_id'],e['pos_team_id']=e.game_id.astype(str),e.pos_team_id.astype(int); c=P[P.lg=='cfb']; b=pd.read_pickle('/home/user/ag_datos/cfb/base.pkl')[['gid','t']]; b['game_id']=b.gid.astype(str); e=e.merge(b[['game_id','t']].drop_duplicates('game_id'),on='game_id').sort_values('t'); G={k:g for k,g in e.groupby('pos_team_id')}
def prev(eq,t):
    g=G.get(int(eq)) if eq==eq else None
    if g is None: return np.nan,np.nan
    m=g[(g.t<t-pd.Timedelta(hours=6))&(g.t>=t-pd.Timedelta(days=365))]
    if len(m)<4: return np.nan,np.nan
    return m.pas.sum()/(m.pas.sum()+m.car.sum()),(m.fgm.sum()+7.4)/(m.fga.sum()+10)
z=[(*prev(a,t),*prev(b_,t)) for a,b_,t in zip(c.h,c.a,c.t)]; z=np.array(z); P.loc[c.index,'pase']=(z[:,0]+z[:,2])/2; P.loc[c.index,'pat']=(z[:,1]+z[:,3])/2
P.to_pickle(O+'/m.pkl'); print(P.groupby(['lg','mod']).agg(n=('id','size'),V=('V','mean'),conV=('V','count'),nor=('nV','count'),nn=('nn','median'),eje=('C','count'),rC6=('rC',lambda x:(x>=6).sum()),rA6=('rA',lambda x:(x>=6).sum()),rV6=('rV',lambda x:(x>=6).sum()),C10=('C',lambda x:(x>=10).sum()),A10=('A',lambda x:(x>=10).sum()),pase=('pase','count'),pat=('pat','count')).round(1).to_string())
