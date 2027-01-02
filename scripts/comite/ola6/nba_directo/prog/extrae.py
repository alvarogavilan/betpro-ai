"""Jugada a jugada público → tabla compacta por jugada. argv: año"""
import sys,numpy as np,pandas as pd
D='/home/user/ag_datos/ola6/nba_directo/'
def go(y):
    import pyarrow.parquet as pq
    f=D+f'raw/n{y}.parquet'; N=pq.ParquetFile(f).schema_arrow.names
    C=[c for c in ['id','game_id','type_text','text','score_value','scoring_play','shooting_play','points_attempted','period_number','clock_display_value','home_score','away_score','team_id','home_team_id','away_team_id','game_date','is_free_throw','is_foul','is_turnover','is_technical','athlete_id_1','athlete_id_2','wallclock','order_index','sequence_number'] if c in N]
    d=pd.read_parquet(f,columns=C).drop_duplicates(['game_id','id'])
    ck=d.clock_display_value.astype(str).str.extract(r'^(?:(\d+):)?([\d.]+)'); s=ck[0].astype(float).fillna(0)*60+ck[1].astype(float)
    p=d.period_number.astype(int); d['el']=np.where(p<=4,(p-1)*720+720-s,2880+(p-5)*300+300-s); d=d[d.el.notna()&(p>=1)]
    ty=d.type_text.fillna('').astype(str); tx=d.text.fillna('').astype(str).str.lower(); b=lambda c:d[c].fillna(False).astype(bool)
    ft=ty.str.contains('free throw',case=False)|b('is_free_throw'); met=b('scoring_play')
    fg=b('shooting_play')&~ft; tr=fg&(tx.str.contains('three point|three-point|3-pt')|(d.score_value==3))
    tec=ty.str.contains('echnical'); pf=b('is_foul')&~ty.str.contains('echnical|urnover')
    o=pd.DataFrame(dict(id=d.game_id.astype('int64'),per=d.period_number.astype('int8'),el=d.el.astype('float32'),w=pd.to_datetime(d.wallclock,utc=True,errors='coerce').dt.as_unit('s').astype('int64').where(lambda v:v>10**9,0).astype('int64') if 'wallclock' in d else 0,
      ld=np.where(d.team_id==d.home_team_id,0,np.where(d.team_id==d.away_team_id,1,-1)).astype('int8'),fga=fg,fgm=fg&met,tpa=tr,tpm=tr&met,fta=ft,ftm=ft&met,ore=ty.str.contains('Offensive Rebound'),tov=b('is_turnover'),pf=pf,ofo=pf&ty.str.contains('Offensive'),
      to=ty.str.contains('imeout')&~ty.str.contains('echnical'),sub=ty.str.contains('ubstitution'),j1=d.athlete_id_1.fillna(0).astype('int64'),j2=d.athlete_id_2.fillna(0).astype('int64'),sh=d.home_score.fillna(0).astype('int16'),sa=d.away_score.fillna(0).astype('int16'),tec=tec))
    o['k']=np.arange(len(o)); o=o.sort_values(['id','per','el','k'],kind='stable').reset_index(drop=True)
    g=d.groupby('game_id').agg(h=('home_team_id','first'),a=('away_team_id','first'),f=('game_date','first')).reset_index().rename(columns={'game_id':'id'})
    o.to_parquet(D+f'dat/e{y}.parquet',compression='zstd'); g.to_parquet(D+f'dat/g{y}.parquet')
    n=o.id.nunique(); q=lambda c:round(o[c].sum()/n,1); print(y,n,len(o)//n,{c:q(c) for c in ['fga','fgm','tpa','tpm','fta','ore','tov','pf','to','sub']},'w',round((o.w>0).mean(),3),flush=True)
go(int(sys.argv[1]))
