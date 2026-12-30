"""Resumen de la 1.ª parte de cada partido (ESPN jugada a jugada, sportsdataverse). Uso: primera.py <dir pbp> <salida.pkl>"""
import sys,glob,os,numpy as np,pandas as pd
import pyarrow.parquet as pq
from concurrent.futures import ProcessPoolExecutor
C=['game_id','game_play_number','period','period.number','type.text','start.is_home','homeScore','awayScore','rush','pass','statYardage','firstD_by_yards','isTurnover','is_turnover','turnover_vec','homeTeamId','awayTeamId','homeTeamName','awayTeamName','overUnder','homeTeamSpread','firstHalfKickoffTeamId']
num=lambda s:pd.to_numeric(s,errors='coerce').astype(float)
def una(f):
    n=set(pq.ParquetFile(f).schema_arrow.names); d=pd.read_parquet(f,columns=[c for c in C if c in n]); d['y']=int(os.path.basename(f)[:4]); d=d.sort_values(['game_id','game_play_number']); p=num(d['period'] if 'period' in d else d['period.number']); d['per']=p
    g=d[p<=2].copy(); g['j']=((num(g['rush'])==1)|(num(g['pass'])==1)).astype(float); h=(num(g['start.is_home'])==1).values
    g['yd']=num(g.statYardage).where(g.j==1); g['pp']=num(g['pass']); g['fd']=num(g['firstD_by_yards']); g['tov']=num(g['turnover_vec']) if 'turnover_vec' in g else np.nan
    for s,m in(('h',h),('a',~h)):
        for c in('j','yd','fd','tov','pp'): g[f'{s}_{c}']=g[c].where(m)
    g['homeScore']=num(g.homeScore); g['awayScore']=num(g.awayScore)
    R=g.groupby('game_id').agg(y=('y','first'),hn=('homeTeamName','first'),an=('awayTeamName','first'),hid=('homeTeamId','first'),kid=('firstHalfKickoffTeamId','first'),ph1=('homeScore','max'),pa1=('awayScore','max'),**{f'{s}_{c}':(f'{s}_{c}','sum') for s in 'ha' for c in('j','yd','fd','tov','pp')})
    return R.join(d.groupby('game_id').agg(per=('per','max'))).reset_index()
if __name__=='__main__':
    F=sorted(glob.glob(sys.argv[1]+'/20*.parquet'))
    with ProcessPoolExecutor(4) as e: D=pd.concat(e.map(una,F))
    D['jug']=D.h_j+D.a_j; D['yd']=D.h_yd+D.a_yd; D['fd']=D.h_fd+D.a_fd; D['tov']=D.h_tov+D.a_tov; D['p1e']=D.ph1+D.pa1; print(D.groupby('y')[['jug','yd','fd','tov','p1e']].mean().round(1).assign(n=D.groupby('y').size(),kid=D.groupby('y').kid.count()).to_string()); D.to_pickle(sys.argv[2])
