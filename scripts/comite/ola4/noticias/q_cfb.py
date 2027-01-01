import sys,re,glob,os; sys.path.insert(0,'/home/user/ag_datos/ola4/noticias'); from com import *
R='/home/user/ag_datos/'; W=R+'ola4/noticias/dat/'
def nom(s):
    if not isinstance(s,str): return ''
    s=re.sub(r"[^a-z ]",'',str(s).lower()); p=[w for w in s.split() if w not in('jr','sr','ii','iii','iv')]; return (p[0][0]+p[-1]) if p else ''
if not os.path.exists(W+'qb.pkl'):
    L=[]
    for y in range(2007,2027):
        d=pd.read_parquet(f'{R}cfb_espn/{y}.parquet',columns=['game_id','passer_player_name','start.pos_team.id','game_play_number']); d=d[d.passer_player_name.notna()]; d['p']=d.passer_player_name.map(nom); d['gid']=d.game_id.astype('int64'); d['te']=pd.to_numeric(d['start.pos_team.id'],errors='coerce'); d=d[(d.p!='')&d.te.notna()].sort_values(['gid','game_play_number'])
        for (g,e),x in d.groupby(['gid','te']):
            c=x.p.value_counts(); L.append((g,int(e),x.p.iloc[:5].mode().iloc[0],x.p.iloc[-1],len(x),c.to_dict()))
    pd.DataFrame(L,columns=['gid','eq','tit','ult','n','c']).to_pickle(W+'qb.pkl')
B=pd.read_pickle(R+'cfb/base.pkl').drop_duplicates('gid').sort_values('t').reset_index(drop=True); K=pd.read_pickle(W+'qb.pkl'); K=K[K.n>=5]
K={(g,e):(a,b,n,c) for g,e,a,b,n,c in K.itertuples(index=False)}
B['h']=B.h.astype(int); B['a']=B.a.astype(int); H={}; S={f'{s}{l}':np.zeros(len(B),bool) for s in('Q1','Q2','Q3','Q4','Q5') for l in'ha'}
for i,(g,y,tipo,h,a,ph,pa) in enumerate(zip(B.gid,B.temp,B.tipo,B.h,B.a,B.ph,B.pa)):
    for l,e in(('h',h),('a',a)):
        k=K.get((g,e)); v=H.setdefault((y,e),[])
        if len(v)>=3:
            c=pd.Series([z[0] for z in v]).value_counts()
            if c.iloc[0]>=.6*len(v):
                q1=c.index[0]; u=v[-1]; an=u[3].get(q1,0)
                if u[0]==q1 and u[1]!=q1 and an<.6*u[2] and u[4]<=21: S['Q1'+l][i]=1
                if k:
                    hoy=k[3].get(q1,0)
                    if tipo==3 and hoy==0: S['Q5'+l][i]=1
                    if tipo!=3:
                        if u[0]==q1 and hoy==0: S['Q2'+l][i]=1
                        if an==0 and hoy==0: S['Q3'+l][i]=1
                    if an==0 and k[0]==q1: S['Q4'+l][i]=1
        if k: v.append((*k,abs(ph-pa)))
B['dia']=(B.t-pd.Timedelta(hours=6)).dt.date; B['fase']=np.where(B.temp<=2014,1,np.where(B.temp<=2019,2,3)); B['faseT']=B.fase
mg=B.ph-B.pa+B.hl; B['uH']=liq(mg.values,q(B.dqh).values); B['uA']=liq(-mg.values,q(B.dqa).values); B['uU']=liq((B.tot-B.ph-B.pa).values,q(B.dqu).values); B.loc[B.temp<2007,['uH','uA','uU']]=np.nan
if __name__=='__main__':
    print('comprobación: partidos',len(B),'con hl',B.hl.notna().sum(),'corr(-hl,margen)',np.corrcoef(-B.hl[B.hl.notna()],(B.ph-B.pa)[B.hl.notna()])[0,1].round(3),'con QB',sum((g,h) in K for g,h in zip(B.gid,B.h)))
    N=dict(Q1='Q1 se rompió ayer',Q2='Q2 primer partido sin él',Q3='Q3 sigue sin él',Q4='Q4 vuelve',Q5='Q5 bowl sin QB1')
    A=pd.concat([junta(B,S[k+'h'],S[k+'a'],n) for k,n in N.items()]); A.to_pickle(W+'A_q.pkl'); tabla(A,sys.argv[1:])
