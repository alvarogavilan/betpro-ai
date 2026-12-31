"""Técnicas y flagrantes por jugador y partido (ESPN) y cuenta previa de la temporada. Uso: tecnicas.py <dir> <nba|wnba> → <dir>/tecn[_wnba].parquet
Cuentan «Technical Foul» y «Double Technical Foul» (los dos); no 3 segundos, retraso, colgarse ni fingir. Anulaciones posteriores no constan."""
import sys, glob, numpy as np, pandas as pd
D, L = sys.argv[1:3]; R = []
for f in sorted(glob.glob(f'{D}/dl/discb__pbp_{L}_*.parquet')):
    d = pd.read_parquet(f); t = d.type_text.fillna(''); x = d[t.isin(['Technical Foul', 'Double Technical Foul', 'Flagrant Foul Type 1', 'Flagrant Foul Type 2', 'Ejection'])]
    for c in ('athlete_id_1', 'athlete_id_2'):
        y = x if c[-1] == '1' else x[x.type_text == 'Double Technical Foul']; R.append(pd.DataFrame(dict(id=y.game_id.astype('int64'), j=pd.to_numeric(y[c], errors='coerce'), tipo_t=y.type_text)).dropna())
if L == 'nba':
    S = '/tmp/claude-0/s/121186258727/scratchpad/nba'; p = pd.read_parquet(S + '/p.parquet'); ya = set(pd.concat(R).id); p = p[~p.id.isin(ya) & p.tipo.isin(['Technical Foul', 'Double Technical Foul', 'Flagrant Foul Type 1', 'Flagrant Foul Type 2', 'Ejection'])]
    for c in ('j1', 'j2'): y = p if c == 'j1' else p[p.tipo == 'Double Technical Foul']; R.append(pd.DataFrame(dict(id=y.id, j=y[c].astype(float), tipo_t=y.tipo)))
E = pd.concat(R); E = E[E.j > 0]; E['j'] = E.j.astype('int64'); E['tec'] = E.tipo_t.str.contains('Technical').astype(int); E['fla'] = E.tipo_t.map({'Flagrant Foul Type 1': 1, 'Flagrant Foul Type 2': 2}).fillna(0); E['exp'] = (E.tipo_t == 'Ejection').astype(int)
T = E.groupby(['id', 'j'])[['tec', 'fla', 'exp']].sum().reset_index(); T['tec'] = T.tec.clip(upper=2)
A = pd.read_parquet(f'{D}/{L}.parquet'); con = {int(f[-12:-8]) for f in glob.glob(f'{D}/dl/discb__pbp_{L}_*.parquet')} | ({2027} if L == 'nba' else set()); A = A[A.ses.isin(con)].merge(T, on=['id', 'j'], how='left'); A[['tec', 'fla', 'exp']] = A[['tec', 'fla', 'exp']].fillna(0)
A['po'] = (A.tipo == 3).astype(int); A = A.sort_values(['f', 'id']); g = A.groupby(['j', 'ses', 'po']); A['tprev'] = g.tec.cumsum() - A.tec; A['minprev'] = g['min'].cumsum() - A['min']
lim = np.where(A.po == 1, 7, 16) if L == 'nba' else np.where(A.po == 1, 99, 8); A['a_una'] = ((A.tprev >= lim - 1) & ((A.tprev - (lim - 1)) % 2 == 0)).astype(int); A['falta'] = lim - A.tprev
A.to_parquet(f'{D}/tecn{"" if L == "nba" else "_" + L}.parquet'); print(L, 'temporadas', sorted(con), 'técnicas', int(A.tec.sum()), 'partidos a una', int(A.a_una.sum()), 'jugadores', A[A.a_una == 1].j.nunique())
z = A[A.po == 0].groupby(['ses', 'n']).tec.sum().sort_values(ascending=False).head(25); print(z.to_string())
