"""Señales previas P1-P6 sobre la tabla jugador-partido. marcas(D) → DataFrame (id, j, v, lados)."""
import glob, re, unicodedata, numpy as np, pandas as pd
nz = lambda x: re.sub(r'\b(jr|sr|ii|iii|iv)\b', '', re.sub(r"[.'’\-]", '', unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower())).replace(' ', '')
gp = lambda p: 'C' if p == 'C' else 'F' if p in ('PF', 'SF', 'F') else 'G'


def base(D):
    A = pd.read_parquet(D + '/nba.parquet'); A = A[A.f >= '2012-07-01'].copy(); A['g'] = A.pos.map(gp)
    B = pd.concat([pd.read_parquet(f, columns=['player', 'birth_date']) for f in glob.glob(D + '/sdv/sportsdataverse/sportsdataverse-data/nba_stats_rosters/*.parquet') if int(f[-12:-8]) >= 2010]).drop_duplicates('player')
    b = dict(zip(B.player.map(nz), pd.to_datetime(B.birth_date, errors='coerce', format='%b %d, %Y'))); A['edad'] = (A.f - pd.to_datetime(A.n.map(lambda x: b.get(nz(x))))).dt.days / 365.25
    # días fuera menos lo que descansó el equipo (para no contar el parón del All-Star)
    E = A[['id', 'eq', 'f', 'ses']].drop_duplicates(['id', 'eq']).sort_values('f'); E['ge'] = (E.f - E.groupby('eq').f.shift(1)).dt.days; A = A.merge(E[['id', 'eq', 'ge']], on=['id', 'eq'], how='left')
    A['fuera'] = np.where((A.ses_ult == A.ses) & (A.eq_ult == A['eq']) & (A.desc - A['ge'].clip(upper=30) >= 5), A.desc, 0); A = A.sort_values(['f', 'id']); g = A.groupby('j'); A['fuera1'] = np.where(g.ses.shift(1) == A.ses, g.fuera.shift(1), 0); A['fuera2'] = np.where(g.ses.shift(2) == A.ses, g.fuera.shift(2), 0)
    A['mult'] = A.prov_riv.fillna(1) * A.ftri; h = A[(A.e_min >= 20)]
    # percentiles con los 6.000 casos anteriores (nada posterior)
    for c in ('risk', 'mult', 'rf', 'e_fta'): A.loc[h.index, 'q_' + c] = h[c].rolling(6000, min_periods=1000).rank(pct=True)
    return A


def marcas(A):
    R = []; T = A[A.e_min >= 20]
    def pon(v, d, st): R.append(d[['id', 'j']].assign(v=v, st=st))
    PT = 'pts reb pra'
    pon('P1 riesgo de faltas ≥0,90', T[T.q_risk >= .9], PT); pon('P1 riesgo de faltas ≥0,95', T[T.q_risk >= .95], PT)
    H = T[(T.q_rf >= .8) & (T.q_mult >= .8)]; pon('P1 faltón y partido que pita', H, PT)
    s = A[A.e_min.between(8, 22)].merge(H[['id', 'eq', 'g', 'j']].rename(columns=dict(j='jt')).drop_duplicates(['id', 'eq', 'g']), on=['id', 'eq', 'g']); s = s[s.j != s.jt].sort_values('e_min', ascending=False).drop_duplicates(['id', 'eq', 'g']); pon('P2 suplente del faltón', s, 'pts reb')
    for u in (.8, .9): pon(f'P3 vive del TL, trío que pita ≥{u}', T[(T.q_e_fta >= .8) & (T.ptri_tl >= u)], 'pts'); pon(f'P3 vive del TL, trío que no pita ≤{1 - u:.1f}', T[(T.q_e_fta >= .8) & (T.ptri_tl <= 1 - u + 1e-9)], 'pts')
    pon('P5 ≥33 años, 2.º en dos días, ≥28 min', A[(A.edad >= 33) & (A.desc == 1) & (A.e_min >= 28)], 'pts reb ast pra')
    pon('P6 1.º tras ≥10 días fuera', T[T.fuera >= 10], 'pts reb ast pra'); pon('P6 2.º tras ≥10 días fuera', T[(T.fuera1 >= 10) & (T.desc < 8)], 'pts reb ast pra'); pon('P6 3.º tras ≥10 días fuera', T[(T.fuera2 >= 10) & (T.desc < 8)], 'pts reb ast pra')
    pon('P6 1.º tras ≥20 días fuera, ≥28 min', T[(T.fuera >= 20) & (T.e_min >= 28)], 'pts reb ast pra'); pon('P6 2.º tras ≥20 días fuera, ≥28 min', T[(T.fuera1 >= 20) & (T.desc < 8) & (T.e_min >= 28)], 'pts reb ast pra')
    return pd.concat(R)
