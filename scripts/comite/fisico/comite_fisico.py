"""Comité de factores físicos (8/12/2026): cientos de especialistas «tipo viento de la NFL» en fútbol y tenis.
Cada FAMILIA = factor × mercado × grupo; sus VARIANTES = umbrales. Igual que el resto de comités:
ENTRENO (fútbol ≤ jun-2019, tenis ≤2018) → ELEGIR (jul-2019..jun-2022 / 2019-2021) → CIEGO (desde jul-2022 / 2022).
Pasa si z > 1 en entreno y en elegir; aprueba si en el ciego ROI > 0 con z > 1,65 (cuotas de Bet365 previas al partido).
Con ~250 familias, por azar aprobaría ~0,3: cada aprobada se revisa a mano antes de usarse.
Uso: python3 -I comite_fisico.py <dir con futbol_tiempo.csv y tenis_tiempo.csv>"""
import sys, os, math
import numpy as np, pandas as pd
D = sys.argv[1]
def z_roi(x):
    x = np.asarray(x, float); n = len(x)
    if n < 40: return n, float('nan'), 0.0
    mu = x.mean(); sd = x.std(ddof=1)
    return n, 100 * mu, (mu / sd * math.sqrt(n)) if sd > 0 else 0.0
def evalua(df, mask, pagos):
    sel = mask.fillna(False).values & ~np.isnan(pagos)
    return [z_roi(pagos[sel & t]) for t in TRAMOS(df)]
APR, N_FAM = [], 0
def comite(nombre, df, variantes, pagos_fn):
    global N_FAM; N_FAM += 1
    filas = []
    for et, m in variantes:
        p = pagos_fn(df)
        filas.append((et, *evalua(df, m, p)))
    ok = [f for f in filas if f[1][2] > 1 and f[2][2] > 1]
    if not ok: return
    et, tr, el, ci = max(ok, key=lambda f: f[2][2])
    marca = '✅ APRUEBA' if ci[1] > 0 and ci[2] > 1.65 else '✗'
    print(f'{marca} {nombre} · «{et}» · entreno {tr[1]:+.1f}% (n {tr[0]}) · elegir {el[1]:+.1f}% (n {el[0]}) · CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
    if marca.startswith('✅'): APR.append((nombre, et, round(ci[1], 1), ci[0], round(ci[2], 2)))
# ------------------------------------------------------------------ fútbol
F = pd.read_csv(os.path.join(D, 'futbol_tiempo.csv'))
F['f'] = pd.to_datetime(F.fecha)
for c in ('b365h', 'b365d', 'b365a', 'b365o', 'b365u', 'avgo', 'avgu', 'lluvia', 'viento', 'rachas', 'tmax', 'tmin', 'desc_l', 'desc_v'): F[c] = pd.to_numeric(F.get(c), errors='coerce')
F['qo'] = F.b365o.fillna(F.avgo * 0.98); F['qu'] = F.b365u.fillna(F.avgu * 0.98)
tg = F.gl + F.gv
TRAMOS_F = lambda df: [(df.f < '2019-07-01').values, ((df.f >= '2019-07-01') & (df.f < '2022-07-01')).values, (df.f >= '2022-07-01').values]
TRAMOS = TRAMOS_F
pag = {
    'menos de 2,5': lambda df: np.where(df.qu.notna(), np.where(tg <= 2, df.qu - 1, -1.0), np.nan),
    'más de 2,5': lambda df: np.where(df.qo.notna(), np.where(tg >= 3, df.qo - 1, -1.0), np.nan),
    'empate': lambda df: np.where(df.b365d.notna(), np.where(F.gl == F.gv, df.b365d - 1, -1.0), np.nan),
    'local': lambda df: np.where(df.b365h.notna(), np.where(F.gl > F.gv, df.b365h - 1, -1.0), np.nan),
    'visitante': lambda df: np.where(df.b365a.notna(), np.where(F.gl < F.gv, df.b365a - 1, -1.0), np.nan),
    'favorito': lambda df: np.where(df.b365h.notna(), np.where(df.b365h <= df.b365a, np.where(F.gl > F.gv, df.b365h - 1, -1.0), np.where(F.gl < F.gv, df.b365a - 1, -1.0)), np.nan),
    'no favorito': lambda df: np.where(df.b365h.notna(), np.where(df.b365h > df.b365a, np.where(F.gl > F.gv, df.b365h - 1, -1.0), np.where(F.gl < F.gv, df.b365a - 1, -1.0)), np.nan),
}
def limpia(fn): return lambda df: np.nan_to_num(fn(df), nan=np.nan)
GR = {'todas': F['div'].notna(), 'primeras': F['div'].isin(['E0', 'SP1', 'D1', 'I1', 'F1', 'N1', 'P1', 'B1', 'T1', 'G1', 'SC0']),
      'segundas y menores': ~F['div'].isin(['E0', 'SP1', 'D1', 'I1', 'F1', 'N1', 'P1', 'B1', 'T1', 'G1', 'SC0']),
      'Inglaterra/Escocia': F['div'].str.startswith(('E', 'SC'))}
FACT = {
    'lluvia ≥': ('lluvia', [3, 8, 15, 25], 'ge'), 'viento máx ≥': ('viento', [25, 32, 40, 50], 'ge'), 'rachas ≥': ('rachas', [50, 65, 80], 'ge'),
    'calor ≥': ('tmax', [27, 30, 33], 'ge'), 'frío ≤ (máx)': ('tmax', [5, 2, 0], 'le'), 'helada ≤ (mín)': ('tmin', [0, -3, -6], 'le'),
    'seco y templado (sin lluvia, 12-22°)': (None, None, None),
}
print(f'FÚTBOL: {len(F)} partidos con tiempo ({F.f.min().date()}..{F.f.max().date()})')
for fn, (col, umb, op) in FACT.items():
    for g, gm in GR.items():
        for mk, pf in pag.items():
            if col is None: vs = [('sí', gm & (F.lluvia < 0.5) & F.tmax.between(12, 22))]
            else: vs = [(f'{fn} {u}', gm & ((F[col] >= u) if op == 'ge' else (F[col] <= u))) for u in umb]
            comite(f'⚽ {fn.split(" ")[0]} · {mk} · {g}', F, vs, pf)
# descanso: el equipo descansado contra el cansado (liga sola: cota superior de los días)
for g, gm in GR.items():
    for corto, largo in ((3, 6), (4, 7), (3, 7)):
        cl = gm & (F.desc_l <= corto) & (F.desc_v >= largo); cv = gm & (F.desc_v <= corto) & (F.desc_l >= largo)
        comite(f'⚽ descanso · visitante descansado · {g}', F, [(f'local ≤{corto} d, visitante ≥{largo} d', cl)], pag['visitante'])
        comite(f'⚽ descanso · local descansado · {g}', F, [(f'visitante ≤{corto} d, local ≥{largo} d', cv)], pag['local'])
        comite(f'⚽ descanso · menos goles si alguno cansado · {g}', F, [(f'alguno ≤{corto} d', gm & ((F.desc_l <= corto) | (F.desc_v <= corto)))], pag['menos de 2,5'])
# ------------------------------------------------------------------ tenis
try: T = pd.read_csv(os.path.join(D, 'tenis_tiempo.csv'))
except Exception: T = pd.DataFrame()
SIN_TENIS = T.empty or 'fecha' not in T.columns
if SIN_TENIS: print('tenis: sin datos, se omite'); T = pd.DataFrame({k: [None] for k in ('b365w', 'b365l', 'comentario', 'pista', 'circuito', 'superficie')} | {'fecha': ['2000-01-01']})
T['f'] = pd.to_datetime(T.fecha)
for c in ('b365w', 'b365l', 'psw', 'psl', 'lluvia', 'viento', 'rachas', 'tmax', 'tmin', 'altitud', 'wrank', 'lrank'): T[c] = pd.to_numeric(T.get(c), errors='coerce')
T = T[T.b365w.notna() & T.b365l.notna() & T.comentario.fillna('Completed').astype(str).str.startswith('Compl')].reset_index(drop=True)
TRAMOS = lambda df: [(df.f < '2019-01-01').values, ((df.f >= '2019-01-01') & (df.f < '2022-01-01')).values, (df.f >= '2022-01-01').values]
fav_gana = T.b365w < T.b365l
pt = {'favorito': lambda df: np.where(fav_gana, df.b365w - 1, -1.0), 'no favorito': lambda df: np.where(~fav_gana, df.b365w - 1, -1.0)}
# (en tennis-data el ganador va en la columna W: apostar al favorito gana si el favorito es el ganador)
fuera = T.pista.fillna('Outdoor').eq('Outdoor')
GT = {'todos (exterior)': fuera, 'ATP (exterior)': fuera & T.circuito.eq('ATP'), 'WTA (exterior)': fuera & T.circuito.eq('WTA'),
      'tierra': fuera & T.superficie.eq('Clay'), 'dura exterior': fuera & T.superficie.eq('Hard'), 'hierba': fuera & T.superficie.eq('Grass')}
FT = {'viento máx ≥': ('viento', [20, 28, 35, 45], 'ge'), 'rachas ≥': ('rachas', [45, 55, 70], 'ge'), 'calor ≥': ('tmax', [30, 33, 36, 39], 'ge'),
      'frío ≤': ('tmax', [14, 10, 6], 'le'), 'lluvia ≥': ('lluvia', [2, 6, 12], 'ge'), 'altitud ≥': ('altitud', [500, 900, 1500], 'ge')}
print(f'\nTENIS: {len(T)} partidos con tiempo ({T.f.min().date()}..{T.f.max().date()})')
for fn, (col, umb, op) in ({} if SIN_TENIS else FT).items():
    for g, gm in GT.items():
        for mk, pf in pt.items():
            vs = [(f'{fn} {u}', gm & ((T[col] >= u) if op == 'ge' else (T[col] <= u))) for u in umb]
            comite(f'🎾 {fn.split(" ")[0]} · {mk} · {g}', T, vs, pf)
print(f'\nFamilias examinadas: {N_FAM} (cada una con 1-4 variantes). Por azar aprobarían ~{N_FAM * 0.0013:.1f}.')
print('APRUEBAN:', APR or 'ninguna')
