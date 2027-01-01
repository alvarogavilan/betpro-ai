"""Por partido y equipo (FBS, ESPN): jugadas de pase y carrera, tiros de campo y acierto esperado. Uso: equipos.py <dir cfb_espn> <salida.pkl>"""
import sys,glob,pandas as pd
R=[]
for f in sorted(glob.glob(sys.argv[1]+'/20*.parquet')):
    d=pd.read_parquet(f,columns=['game_id','pos_team_id','rush','pass','fg_attempt','fg_made','fg_make_prob']); d['fg_attempt']=d.fg_attempt.fillna(False).astype(bool); d['m']=(d.fg_made.fillna(False).astype(bool)&d.fg_attempt); d['x']=d.fg_make_prob.astype(float).where(d.fg_attempt); d['rush'],d['pass']=d.rush.fillna(False).astype(bool),d['pass'].fillna(False).astype(bool)
    R.append(d.groupby(['game_id','pos_team_id']).agg(pas=('pass','sum'),car=('rush','sum'),fga=('fg_attempt','sum'),fgm=('m','sum'),fgx=('x','sum')).reset_index())
R=pd.concat(R); R.to_pickle(sys.argv[2]); print(len(R),R.game_id.nunique(),(R.fgm.sum()/R.fga.sum()).round(3),(R.fgx.sum()/R.fga.sum()).round(3),R.describe().loc[['mean']].round(2).to_string())
