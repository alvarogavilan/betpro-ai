"""DraftKings guardado por ESPN en 2025-26 y 2026-27 (en disco) con la HORA de la última cuota. Tabla sin resultados → datos/C26.parquet"""
import gzip, json, glob, collections, pandas as pd, numpy as np
M = {'Total Points': 'pts', 'Total Rebounds': 'reb', 'Total Assists': 'ast', 'Total 3-Point Field Goals': 'tpm', 'Total Steals': 'stl', 'Total Blocks': 'blk'}; R = []
for f in sorted(glob.glob('/home/user/ag_datos/ola2_disciplina_basket/dl/discb__props_nba_202[56]*.jsonl.gz')):
    for l in gzip.open(f, 'rt'):
        r = json.loads(l); T = pd.Timestamp(r['t'])
        for h, ps in r['props'].items():
            g = collections.OrderedDict()
            for x in ps:
                if x[0] in M and x[1] and x[1][0] != 'e': g.setdefault((M[x[0]], x[1]), []).append(x)
            for (c, j), v in g.items():
                k = 0
                while k + 1 < len(v):
                    a, b = v[k], v[k + 1]
                    if a[4] and a[4] == b[4]: k += 1; continue
                    if a[4] == 'u' or b[4] == 'o': a, b = b, a
                    k += 2
                    if a[6] == b[6] and a[5] and b[5]: R.append((int(r['e']), r['t'], h, c, int(j), a[6], a[5], b[5], a[7], b[7]))
D = pd.DataFrame(R, columns='id t casa c j lc co cu ua ub'.split())
for x in ('lc', 'co', 'cu'): D[x] = pd.to_numeric(D[x], errors='coerce')
T = pd.to_datetime(D.t, utc=True); D['da'] = (pd.to_datetime(D.ua, utc=True, format='ISO8601', errors='coerce') - T).dt.total_seconds() / 60; D['db'] = (pd.to_datetime(D.ub, utc=True, format='ISO8601', errors='coerce') - T).dt.total_seconds() / 60
mar = 1 / D.co + 1 / D.cu - 1; D = D[mar.between(.03, .12) & (D.lc % 1 == .5)]; D.to_parquet('datos/C26.parquet')
D['tramo'] = pd.cut(D[['da', 'db']].max(axis=1), [-1e9, -240, -35, 10, 1e9], labels=['<-240', '-240..-35', '-35..+10', 'después']); D['m'] = D.t.str[:7]; print(pd.crosstab([D.m, D.casa], D.tramo)); k = D[D.tramo == '-35..+10']; print(k.id.nunique(), k.t.str[:10].nunique(), k.c.value_counts().to_dict())
