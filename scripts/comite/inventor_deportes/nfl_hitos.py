"""P2, P3, P4: NFL números redondos en la última jornada. Paso 1 (nflverse 1999-2025)."""
import pandas as pd,numpy as np,sys
D='/home/user/ag_datos/ola2_inventor_deportes/nfl/'
C=['player_id','player_display_name','position_group','season','week','season_type','team','opponent_team','completions','attempts','passing_yards','passing_tds','carries','rushing_yards','rushing_tds','receptions','targets','receiving_yards','receiving_tds','def_sacks']
d=pd.concat([pd.read_parquet(D+f'w{y}.parquet',columns=C) for y in range(1999,2027)]); d=d[d.season_type=='REG'].copy()
d['td']=d.rushing_tds.fillna(0)+d.receiving_tds.fillna(0)
d['ult']=d.season.map(lambda s:17 if s<2021 else 18)
S={'recyd':('receiving_yards','targets',[500,750,1000,1250,1500],25),'ruyd':('rushing_yards','carries',[500,750,1000,1250,1500],25),'rec':('receptions','targets',[50,60,70,80,90,100],2.5),
 'td':('td','td',[10],.35),'sack':('def_sacks','def_sacks',[10],.4),'pasyd':('passing_yards','attempts',[3000,3500,4000,4500],150)}
def z(x,g):
    x=np.asarray(x,float); m=np.nanmean(x); s=pd.Series(x-m).groupby(np.asarray(g)).sum(); return len(x),m,m/np.sqrt((s**2).sum())*len(x)
if __name__=='__main__':
    for k,(y,v,H,mn) in S.items():
        q=d[(d[y].fillna(0)>0)|(d[v].fillna(0)>0)].copy() if k!='sack' else d[d.position_group.isin(['DL','LB'])].copy()
        q[[y,v]]=q[[y,v]].fillna(0); q=q.sort_values(['player_id','season','week']); g=q.groupby(['player_id','season'])
        q['n']=g.cumcount(); q['cum']=g[y].cumsum()-q[y]; q['cumv']=g[v].cumsum()-q[v]; q['m']=q.cum/q.n; q['mv']=q.cumv/q.n
        q=q[(q.n>=6)&(q.m>=mn)]
        hs=np.array(H); a=np.searchsorted(hs,q.cum.values,side='right'); q['falta']=np.where(a<len(hs),hs[np.minimum(a,len(hs)-1)]-q.cum,np.nan); q['r']=q.falta/q.m
        q['dy']=q[y]/q.m-1; q['dv']=q[v]/q.mv-1; q['g']=q.player_id
        ul=q[q.week==q.ult]; cas=ul[(ul.r>.1)&(ul.r<=1.5)]; con=ul[~((ul.r>0)&(ul.r<=1.5))]
        # control desplazado: número falso (a mitad entre dos)
        for nom,c in(('casos',cas),('muy cerca .1-.8',cas[cas.r<=.8]),('.8-1.5',cas[cas.r>.8]),('control ult',con)):
            a=z(c.dy,c.g); b=z(c.dv,c.g); print(f'{k:6s} {nom:16s} n={a[0]:5d} unid {a[1]:+.3f} z{a[2]:+.1f} | vol {b[1]:+.3f} z{b[2]:+.1f} | mediana {c.dy.median():+.3f} | alcanza {np.mean(c[y]>=c.falta):.3f} | supera su media {np.mean(c[y]>c.m):.3f}')
        # P(alcanza) frente a semanas 8-15 con el mismo r pero sin número real
        m=q[(q.week>=8)&(q.week<=15)]; rng=np.random.default_rng(1); rr=rng.choice(cas.r.values,len(m)); print(f'{"":6s} supera r*media en jorn.8-15: {np.mean(m[y].values>=rr*m.m.values):.3f}   última sin número: {np.mean(con[y].values>=rng.choice(cas.r.values,len(con))*con.m.values):.3f}   casos {np.mean(cas[y]>=cas.falta):.3f}')
        # casos por época
        print('       supera por época', {e:(round(float(np.mean(c[y]>=c.falta)),3),len(c)) for e,c in cas.groupby(pd.cut(cas.season,[1998,2010,2017,2021,2026]).astype(str))})
        # P3 semana siguiente a pasar el número
        q['pasa']=(q[y]>=q.falta); q['sig']=q.groupby(['player_id','season']).pasa.shift(1).fillna(False).astype(bool); q['ws']=q.groupby(['player_id','season']).week.shift(1)
        p=q[q.sig&(q.week>=13)]; pc=q[~q.sig&(q.week>=13)]; a=z(p.dy,p.g);b=z(pc.dy,pc.g); print(f'       P3 tras pasar n={a[0]} {a[1]:+.3f} (control {b[1]:+.3f})')
