"""Une líneas SBR (2H) con ESPN. Uso: lineas.py <dir sbr ncaaf> <cfb/base.pkl> <primera.pkl> <salida.pkl>"""
import sys,os,glob,re,numpy as np,pandas as pd
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','sobrerreaccion')); from datos import num,fechas,pares
R=[]
for f in sorted(glob.glob(sys.argv[1]+'/ncaa-football-20*')):
    y0=int(re.search(r'(\d{4})-',os.path.basename(f)).group(1)); x=pd.read_html(f)[0]; x.columns=[str(c) for c in x.iloc[0]]; x=x.iloc[1:]; x=x[x.Team!='Team'].reset_index(drop=True); x['fe']=fechas(x.Date,y0,False)
    for a,b in pares(x):
        g=dict(d=a.fe,temp=y0,vn=a.Team,ln=b.Team,pv=num(a.Final),pl=num(b.Final),v1=num(a['1st'])+num(a['2nd']),l1=num(b['1st'])+num(b['2nd']))
        for k,c in(('c','Close'),('2','2H')):
            u,w=num(a[c]),num(b[c])
            if u!=u or w!=w: g['to'+k]=g['sp'+k]=np.nan; continue
            g['to'+k],g['sp'+k]=(u,-w) if u>w else (w,u)   # sp = hándicap del local (negativo = favorito): el favorito lleva el número pequeño
        R.append(g)
S=pd.DataFrame(R).dropna(subset=['pv','pl']); S.loc[~S.to2.between(10,55)|(S.sp2.abs()>35),['to2','sp2']]=np.nan; S.loc[~S.toc.between(28,95),['toc','spc']]=np.nan; print('SBR',S.groupby('temp').agg(n=('pv','size'),cierre=('toc','count'),dosH=('to2','count')).T.to_string())
B=pd.read_pickle(sys.argv[2]); B=B[['gid','t','ph','pa','noml','nomv','v','tc','cub','vo']].copy(); B['d']=(pd.to_datetime(B.t,utc=True)-pd.Timedelta(hours=9)).dt.tz_localize(None).dt.normalize()
B['n']=B.groupby(['d','ph','pa']).gid.transform('size'); K=[]
for s in(0,1,-1):
    for A,C,sg in(('pl','pv',1),('pv','pl',-1)): K.append(S.assign(d=pd.to_datetime(S.d)+pd.Timedelta(days=s),ph=S[A],pa=S[C],h1=S.l1 if sg==1 else S.v1,a1=S.v1 if sg==1 else S.l1,spc=S.spc*sg,sp2=S.sp2*sg,o=abs(s)*2+(sg<0)))
K=pd.concat(K); K['m']=K.groupby(['d','ph','pa','o']).ln.transform('size'); K=K[K.m==1].sort_values('o').drop_duplicates(['d','ph','pa'])
D=B[B.n==1].merge(K.drop(columns=['pl','pv','m']),on=['d','ph','pa']); D['gid']=D.gid.astype(str); P=pd.read_pickle(sys.argv[3]).drop_duplicates('game_id'); P['gid']=P.game_id.astype(str)
D=D.merge(P,on='gid'); print('unidos',len(D),'con 2H',D.to2.notna().sum()); ok=(D.h1==D.ph1)&(D.a1==D.pa1); print('puntos al descanso iguales',round(ok.mean(),3)); D=D[ok&D.to2.notna()].copy(); D['p2']=D.ph+D.pa-D.h1-D.a1; D['zt']=D.p2-D.to2; D['zs']=(D.ph-D.h1)-(D.pa-D.a1)+D.sp2
print('listos',len(D),D.groupby('temp').size().to_dict()); print('zt media',round(D.zt.mean(),2),'zs media',round(D.zs.mean(),2),'| gana Más',round((D.zt>0).sum()/(D.zt!=0).sum(),3),'| corr hándicap 2H y resultado',round(D.sp2.corr(D.zs-D.sp2),2)); print(D[['d','noml','nomv','ln','vn','ph','pa','h1','a1','toc','spc','to2','sp2','jug']].sample(6,random_state=2).to_string()); D.to_pickle(sys.argv[4])
