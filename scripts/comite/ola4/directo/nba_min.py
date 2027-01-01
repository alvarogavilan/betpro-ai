"""minutos en pista en la 1.ª parte por jugador (sustituciones de ESPN). Salida nba_h1.parquet"""
import pandas as pd, numpy as np, sys
N=pd.read_parquet('/home/user/ag_datos/ola2_disciplina_basket/nba.parquet',columns=['id','ses','f','j','eq','loc','tit','min','pts','pf'])
N['id']=N.id.astype(int); out=[]
for y in range(2012,2027):
    d=pd.read_parquet(f'/home/user/ag_datos/ola2_disciplina_basket/dl/discb__pbp_nba_{y}.parquet',columns=['game_id','sequence_number','game_play_number','period_number','start_quarter_seconds_remaining','clock_display_value','type_text','scoring_play','score_value','athlete_id_1','athlete_id_2','team_id'])
    d=d[d.period_number.between(1,4)].copy(); ty=d.type_text.fillna('').astype(str)
    ck=d.clock_display_value.astype(str).str.extract(r'^(?:(\d+):)?([\d.]+)'); s=ck[0].astype(float).fillna(0)*60+ck[1].astype(float)
    d['t']=720-s; d['sub']=ty.str.contains('ubstitution'); bad=ty.str.contains('echnical|jection|imeout|eview|hallenge'); pf=ty.str.contains('oul')&~ty.str.contains('echnical|urnover|Free'); d['pf']=pf
    d['pv']=np.where(d.scoring_play.fillna(False).astype(bool),d.score_value.fillna(0),0)
    d=d[~bad].sort_values(['game_id','period_number','t','sequence_number'])
    d['ordn']=np.arange(len(d))
    sb=d[d['sub']]
    e1=sb[['game_id','period_number','t','ordn','athlete_id_1']].rename(columns={'athlete_id_1':'j'}); e1['k']=1
    e2=sb[['game_id','period_number','t','ordn','athlete_id_2']].rename(columns={'athlete_id_2':'j'}); e2['k']=-1
    ac=d[~d['sub']&d.athlete_id_1.notna()][['game_id','period_number','t','ordn','athlete_id_1']].rename(columns={'athlete_id_1':'j'}); ac['k']=0
    E=pd.concat([e1,e2,ac]); E=E[E.j.notna()]; E['j']=E.j.astype(int); E=E.sort_values(['game_id','period_number','j','t','ordn'])
    R={}
    for (g,p,j),x in E.groupby(['game_id','period_number','j'],sort=False):
        k=x.k.values; t=x.t.values; on=0. if k[0]!=1 else None; iv=[]
        for a,b in zip(k,t):
            if a==1: 
                if on is None: on=b
            elif a==-1:
                if on is not None: iv.append((on,b)); on=None
            elif on is None: on=b   # actúa sin constar su entrada
        if on is not None: iv.append((on,720.))
        R[(g,j,p)]=iv
    H={}
    for (g,j,p),iv in R.items():
        m=sum(b-a for a,b in iv)/60; l=(p-1)*12+(iv[-1][1]/60 if iv else 0); h=H.setdefault((int(g),j),[0,0,0,0])   # min H1, último minuto en pista H1, min H2, minutos Q1
        if p<=2: h[0]+=m; h[1]=max(h[1],l) if m>0 else h[1]
        else: h[2]+=m
    q=pd.DataFrame([(a,b,*v[:3]) for (a,b),v in H.items()],columns=['id','j','m1','ult','m2'])
    x=d[(d.period_number<=2)&d.athlete_id_1.notna()].copy(); x['j']=x.athlete_id_1.astype(int); x['id']=x.game_id.astype(int)
    z=x.groupby(['id','j']).agg(p1=('pv','sum'),f1=('pf','sum')).reset_index(); q=q.merge(z,on=['id','j'],how='left')
    out.append(q); print(y,len(q),q.groupby('id').m1.sum().describe()[['mean','std']].round(1).tolist(),flush=True)
Q=pd.concat(out); N['j']=N.j.astype(int); D=N.merge(Q,on=['id','j'],how='left'); D.to_parquet('nba_h1.parquet'); print(D[D['min']>0].groupby('ses').apply(lambda g:pd.Series(dict(cob=g.m1.notna().mean(),err=((g.m1.fillna(0)+g.m2.fillna(0))-g['min']).abs().mean()))))
