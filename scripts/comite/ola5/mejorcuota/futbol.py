import pandas as pd,numpy as np,glob,io
FD='/tmp/claude-0/s/121186258727/scratchpad/ft/fd/'; H={'BW':'Bwin','WH':'William Hill','IW':'Interwetten','BFD':'Betfair casa','VC':'BetVictor','LB':'Ladbrokes','PS':'Pinnacle','B365':'Bet365','BF':'Betfair casa','1XB':'1xBet','GB':'Gamebookers','SJ':'StanJames','PP':'PaddyPower','BV':'BetVictor','CL':'Coral','SKB':'SkyBet','BMGM':'BetMGM'}
R=[]
for f in sorted(glob.glob(FD+'*_[0-9][0-9][0-9][0-9].csv')):
    d=pd.read_csv(f,encoding='latin-1',on_bad_lines='skip',low_memory=False); d.columns=[c.replace('ï»¿','').replace('\ufeff','') for c in d.columns]
    if 'FTR' not in d: continue
    d=d[d.FTR.isin(list('HDA'))]; d=d.assign(t=pd.to_datetime(d.Date,dayfirst=True,errors='coerce'),f=f.split('/')[-1]); d['k']=d.f+d.index.astype(str)
    for p,n in H.items():
        if p+'H' not in d: continue
        q=d[[p+'H',p+'D',p+'A']].apply(pd.to_numeric,errors='coerce').values; R.append(pd.DataFrame(dict(k=d.k.values,t=d.t.values,f=d.f.values,r=d.FTR.values,c=n,H=q[:,0],D=q[:,1],A=q[:,2])))
D=pd.concat(R,ignore_index=True).dropna(); s=1/D.H+1/D.D+1/D.A; D=D[s.between(1,1.15)&D.t.notna()]; s=1/D.H+1/D.D+1/D.A
for x in 'HDA': D['p'+x]=1/D[x]/s
# mediana de las demás: por partido
D['n']=D.groupby('k').c.transform('size'); D=D[D.n>=4].sort_values('k').reset_index(drop=True); print('partidos',D.k.nunique(),'por casa',D.c.value_counts().to_dict())
out={x:np.full(len(D),np.nan) for x in 'HDA'}; idx=D.groupby('k').indices
for k,i in idx.items():
    V=D[['pH','pD','pA']].values[i] if False else VV[i] if 'VV' in globals() else None
    if V is None: VV=D[['pH','pD','pA']].values; V=VV[i]
    for a,j in enumerate(i):
        m=np.median(np.delete(V,a,0),0)
        for b,x in enumerate('HDA'): out[x][j]=m[b]
f=np.sort(D.drop_duplicates('k').t.values); c1,c2=f[int(.4*len(f))],f[int(.7*len(f))]; print('cortes',c1,c2); D['ep']=np.where(D.t<=c1,1,np.where(D.t<=c2,2,3)); S=[]
for x in 'HDA':
    ev=D[x]*out[x]-1; z=D[['k','t','ep','c']].copy(); z['ev']=ev; z['q']=D[x]; z['l']=x; z['u']=np.where(D.r==x,D[x]-1,-1.); S.append(z[(z.q<=7)&(z.ev>=.0)])
S=pd.concat(S)
def e(x):
    n=len(x)
    if n<2: return n,np.nan,np.nan
    m=x.u.mean(); s=(x.u-m).groupby(x.t).sum(); return n,round(100*m,1),round(m*n/np.sqrt((s**2).sum()),2)
ESP=['Bwin','William Hill','Interwetten','Betfair casa']; R=[]; P=[]
for c in ESP+['*LAS CUATRO + BET365']+['BetVictor','Ladbrokes','Pinnacle','1xBet']:
    for X in(.02,.05):
        x=S[(S.ev>=X)&(S.c==c if c[0]!='*' else S.c.isin(ESP+['Bet365']))]; x=x.sort_values('q',ascending=False).drop_duplicates(['k','l']); a,b=e(x[x.ep==1]),e(x[x.ep==2]); ok=a[0]>=50 and b[0]>=50 and a[2]>=1 and b[2]>=1; print(f'{c:24s} ≥{X:.0%} ENTRENO {a} ELEGIR {b}','PASA → CIEGO '+str(e(x[x.ep==3])) if ok else '',f'| esperado medio {100*x.ev.mean():+.1f}%')
