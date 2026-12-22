"""Registro #12: baloncesto universitario en estadios de fútbol americano (fondo lejano → peor tiro) → «Menos».
Además, el JMA Wireless (antes Carrier) Dome de Syracuse, el único estadio cubierto de fútbol que es cancha habitual.
Datos: ESPN NCAAB 2007-2027 (sede, marcador, cuotas core; release biblioteca-datos nbaest__espn_ncaab_*) + SBR NCAAB 2007-21
(cierre, −110). Línea: SBR si cruza por fecha y marcador; si no, ESPN core (cuota real). Fases por fecha dentro de cada grupo
50/25/25. Uso: python3 -I ncaab_estadios.py <dir nbaest> <dir sbr xlsx>"""
import sys, os, glob, gzip, json, math
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sobrerreaccion'))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'nba_estructural'))
import datos as S
DESP, XL = sys.argv[1:3]
import base_nba as BN
NFL = ('Georgia Dome', 'Lucas Oil Stadium', 'Reliant Stadium', 'U.S. Bank Stadium', 'State Farm Stadium', 'Caesars Superdome',
       "The Dome at America's Center", 'AT&T Stadium', 'Ford Field', 'Reliant Stadium (Old)', 'Alamodome', 'NRG Stadium', 'Mercedes-Benz Superdome',
       'Edward Jones Dome', 'Cowboys Stadium', 'University of Phoenix Stadium', 'Louisiana Superdome', 'Mercedes-Benz Stadium')
R = []
for f in sorted(glob.glob(os.path.join(DESP, 'nbaest__espn_ncaab_*.jsonl.gz'))):
    for ln in gzip.open(f, 'rt'):
        r = json.loads(ln); h, a = (r.get('eq') or {}).get('home'), (r.get('eq') or {}).get('away')
        if not h or not a: continue
        try: ph, pa = float(h['pts']), float(a['pts'])
        except Exception: continue
        if ph + pa < 70: continue
        tc, sc, qo, qu, to, so = BN.core_lineas(r.get('core'))
        R.append(dict(id=r['id'], t=pd.Timestamp(r['fecha']), sede=(r.get('sede') or {}).get('nom') or '', tipo=r.get('tipo'), ph=ph, pa=pa, c_to=tc, qo=qo, qu=qu))
D = pd.DataFrame(R).drop_duplicates('id'); D['t'] = pd.to_datetime(D.t, utc=True)
D['fecha'] = D.t.dt.tz_convert('America/New_York').dt.tz_localize(None).dt.normalize()
Sb = S.sbr_ncaab(XL); Sb['k'] = Sb.fecha.dt.strftime('%Y-%m-%d') + '_' + Sb.pl.astype(int).astype(str) + '_' + Sb.pv.astype(int).astype(str)
Sb = Sb.drop_duplicates('k', keep=False).set_index('k')
k = D.fecha.dt.strftime('%Y-%m-%d') + '_' + D.ph.astype(int).astype(str) + '_' + D.pa.astype(int).astype(str)
k2 = D.fecha.dt.strftime('%Y-%m-%d') + '_' + D.pa.astype(int).astype(str) + '_' + D.ph.astype(int).astype(str)   # neutrales: SBR puede invertir
D['to_c'] = np.nan
m = k.isin(Sb.index); D.loc[m, 'to_c'] = Sb.loc[k[m], 'to_c'].values
m2 = ~m & k2.isin(Sb.index); D.loc[m2, 'to_c'] = Sb.loc[k2[m2], 'to_c'].values
m3 = D.to_c.isna() & D.c_to.notna() & D.c_to.between(90, 220); D.loc[m3, 'to_c'] = D.c_to[m3]
D.loc[~m3, ['qo', 'qu']] = np.nan
D = D[D.to_c.notna()].copy(); tot = D.ph + D.pa
def pago(q, g, e):
    q = np.where(np.isnan(q), -110., q); w = np.where(q < 0, 100. / -q, q / 100.); return np.where(e, 0., np.where(g, w, -1.))
D['p_U'] = pago(D.qu.values.astype(float), (tot < D.to_c).values, (tot == D.to_c).values); D['p_O'] = pago(D.qo.values.astype(float), (tot > D.to_c).values, (tot == D.to_c).values)
D['res'] = tot - D.to_c
print(f'NCAAB con línea: {len(D)} · base menos {100 * D.p_U.mean():+.1f}% más {100 * D.p_O.mean():+.1f}%')
def zr(x):
    x = np.asarray(x, float); n = len(x)
    if n < 25: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
t = lambda r: f'{r[1]:+6.1f}% n{r[0]:4d} z{r[2]:+.2f}'
FAM = 0; PASA = []; APR = []
for nombre, m in (('estadio NFL (Final Four, regionales, torneos de conferencia)', D.sede.isin(NFL)),
                  ('estadio NFL, solo eliminatorias (tipo 3)', D.sede.isin(NFL) & (D.tipo == 3)),
                  ('Syracuse, JMA/Carrier Dome', D.sede.str.contains('JMA Wireless Dome|Carrier Dome'))):
    X = D[m].sort_values('t'); c1, c2 = X.t.quantile(.5), X.t.quantile(.75)
    X['f'] = np.where(X.t < c1, 'E', np.where(X.t < c2, 'L', 'C'))
    print(f'\n== {nombre}: n {len(X)} · total − línea {X.res.mean():+.2f} pts (ee {X.res.std() / math.sqrt(max(len(X), 1)):.2f}) · menos gana {100 * (X.res < 0).sum() / max((X.res != 0).sum(), 1):.1f} %')
    for lado, col in (('menos', 'p_U'), ('más (contraste)', 'p_O')):
        FAM += 1; r = [zr(X[col][X.f == f]) for f in 'ELC']
        print(f'   {lado:16s} ENTRENO {t(r[0])} | ELEGIR {t(r[1])} | CIEGO {t(r[2])} | todo {t(zr(X[col]))}')
        if r[0][2] > 1 and r[1][2] > 1:
            PASA.append(nombre); a = r[2][1] > 0 and r[2][2] > 1.65 and r[2][0] >= 60
            print('   ' + ('✅ APRUEBA' if a else '✗ falla a ciegas'))
            if a: APR.append((nombre, lado))
    print('   por temporada (menos):', ' '.join(f'{y}:{100 * g.p_U.mean():+.0f}%({len(g)})' for y, g in X.groupby(X.t.dt.year)))
print(f'\nRESUMEN: {FAM} variantes · pasan ENTRENO+ELEGIR {len(PASA)} · aprueban {len(APR)}: {APR or "ninguna"}')
