import subprocess,sys,os,numpy as np,pandas as pd
B='https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_mens_college_basketball_pbp/play_by_play_%d.parquet'
for y in map(int,sys.argv[1:]):
    f=f'tmp/m{y}.parquet'; o=f'uni_{y}.parquet'
    if os.path.exists(o): continue
    subprocess.run(['curl','-sSfL','--retry','2','-o',f,B%y],check=True)
    d=pd.read_parquet(f,columns=['id','game_id','type_text','text','period_number','clock_display_value','team_id','home_team_id','away_team_id','athlete_id_1','scoring_play','score_value']).drop_duplicates(['game_id','id']); os.remove(f)
    ck=d.clock_display_value.astype(str).str.extract(r'^(?:(\d+):)?(\d+)'); s=ck[0].astype(float).fillna(0)*60+ck[1].astype(float); d['m']=20-s/60
    x=d[(d.period_number==1)&d.athlete_id_1.notna()]; a=x.groupby(['game_id','athlete_id_1']).agg(n1=('m','size'),u=('m','max'),pr=('m','min'),team=('team_id','first')).reset_index()
    # primera posesión de la 2.ª parte
    z=d[(d.period_number==2)&(d.m<=2)&d.team_id.notna()].copy(); ty=z.type_text.fillna('')+' '+z.text.fillna('').str.lower(); z['o']=d.index[d.index.isin(z.index)] if False else range(len(z))
    k=z[ty.str.contains('Shot|Layup|Dunk|Turnover|Free|MadeFree|made|missed|Jumper',case=False)&~ty.str.contains('ebound|lock')].sort_values(['game_id','m','o']).drop_duplicates('game_id'); p=dict(zip(k.game_id.astype(int),k.team_id)); pm=dict(zip(k.game_id.astype(int),k.m))
    a['game_id']=a.game_id.astype(int); a['ini2']=a.game_id.map(p); a['ini2m']=a.game_id.map(pm); a.to_parquet(o); print(y,a.game_id.nunique(),len(a),'con posesión',a.drop_duplicates('game_id').ini2.notna().mean().round(3),flush=True)
