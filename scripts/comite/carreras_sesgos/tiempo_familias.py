"""Familias de tiempo (Open-Meteo, horas locales de la sede) sobre Betfair ANZ (BSP, 5 %) y PMU (dividendo real).
Reglas fijas declaradas antes de mirar: umbrales de lluvia 24 h, lluvia tardía (6 h) sin lluvia previa, viento y calor.
Uso: python3 -I tiempo_familias.py <dir con base_*.parquet> <dir con carreras_tiempo_*.json.gz>"""
import sys, json, gzip, glob, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comun import *
D = Path(sys.argv[1]); W = {}
for f in glob.glob(f'{sys.argv[2]}/carreras_tiempo_*.json.gz'): W.update(json.load(gzip.open(f, 'rt')))
print('sedes con tiempo:', sum(1 for v in W.values() if v['geo']), 'de', len(W))
import datetime as dt
CACHE = {}
def rasgos(clave, fecha, hora):
    v = W.get(clave)
    if not v or not v['geo']: return (np.nan,) * 5
    k = (clave, fecha, hora)
    if k in CACHE: return CACHE[k]
    d0 = dt.date.fromisoformat(fecha); serie = []
    for j in (3, 2, 1, 0):
        dd = v['dias'].get((d0 - dt.timedelta(days=j)).isoformat())
        if dd is None: CACHE[k] = (np.nan,) * 5; return CACHE[k]
        serie.append(dd)
    lluvia = np.array(sum([s[0] for s in serie], []), dtype=float)  # 96 h, la hora de la carrera = 72 + hora
    i = 72 + hora
    r = (np.nansum(lluvia[i - 24:i]), np.nansum(lluvia[i - 6:i]), np.nansum(lluvia[i - 72:i - 24]),
         serie[3][1][hora] if serie[3][1][hora] is not None else np.nan, serie[3][3][hora] if serie[3][3][hora] is not None else np.nan)
    CACHE[k] = r; return r

def poner(X, clave, fecha, hora):
    R = np.array([rasgos(c, f, h) for c, f, h in zip(clave, fecha, hora)], dtype=float)
    X['ll24'], X['ll6'], X['ll72'], X['viento'], X['temp'] = R.T
    return X[X.ll24.notna()].copy()

FAM = []
def fam(nombre, X, m, col):
    e = evaluar(X[m], col); FAM.append((nombre, e, veredicto(e)))

for tipo in ['galgos', 'trotones', 'caballos']:
    X = pd.read_parquet(D / f'base_{tipo}.parquet')
    X['hora'] = pd.to_numeric(X.SCHEDULED_RACE_TIME.astype(str).str[:2], errors='coerce').fillna(12).astype(int).clip(0, 23)
    pais = np.where(X.STATE_CODE.isin(['NZ', 'NZL']), 'NZ', 'AU')
    X = poner(X, pais + '|' + X.STATE_CODE + '|' + X.TRACK, X.fecha.dt.strftime('%Y-%m-%d'), X.hora)
    X['fav'] = X.groupby('WIN_MARKET_ID').WIN_BSP.rank(method='first') == 1
    print(f'{tipo}: {X.WIN_MARKET_ID.nunique()} carreras con tiempo; lluvia24≥5: {(X.drop_duplicates("WIN_MARKET_ID").ll24>=5).mean()*100:.1f}% de carreras')
    if tipo == 'galgos':
        for u in (2, 5, 10):
            for nb, m in [('cajón 1', X.TAB_NUMBER == 1), ('cajón 8', X.TAB_NUMBER == 8), ('cajones 1-2', X.TAB_NUMBER <= 2), ('cajones 7-8', X.TAB_NUMBER >= 7)]:
                fam(f'Galgos lluvia24≥{u} back {nb}', X, m & (X.ll24 >= u), 'rb')
        for u in (25, 35):
            for nb, m in [('cajón 1', X.TAB_NUMBER == 1), ('cajón 8', X.TAB_NUMBER == 8), ('favorito', X.fav)]:
                fam(f'Galgos viento≥{u} back {nb}', X, m & (X.viento >= u), 'rb')
    if tipo == 'trotones':
        for u in (2, 5, 10):
            for nb, m in [('número 1-2', X.TAB_NUMBER <= 2), ('número ≥8', X.TAB_NUMBER >= 8)]:
                fam(f'Trotones lluvia24≥{u} back {nb}', X, m & (X.ll24 >= u), 'rb')
        for u in (25, 35):
            for nb, m in [('favorito', X.fav), ('número 1', X.TAB_NUMBER == 1)]:
                fam(f'Trotones viento≥{u} back {nb}', X, m & (X.viento >= u), 'rb')
    if tipo == 'caballos':
        for u in (5, 10, 20):
            for nb, m, c in [('back favorito', X.fav, 'rb'), ('back BSP>15', X.WIN_BSP > 15, 'rb'), ('lay número 1-3 (más peso)', X.TAB_NUMBER <= 3, 'rl'),
                             ('back número ≥10 (menos peso)', X.TAB_NUMBER >= 10, 'rb')]:
                fam(f'Caballos lluvia24≥{u} {nb}', X, m & (X.ll24 >= u), c)
        for u in (3, 8):
            tarde = (X.ll6 >= u) & (X.ll72 < 2)
            fam(f'Caballos lluvia tardía 6h≥{u} (72h<2) lay favorito', X, tarde & X.fav, 'rl')
            fam(f'Caballos lluvia tardía 6h≥{u} (72h<2) lay número 1-3', X, tarde & (X.TAB_NUMBER <= 3), 'rl')
        for u in (30, 40):
            fam(f'Caballos viento≥{u} back favorito', X, X.fav & (X.viento >= u), 'rb')
            fam(f'Caballos viento≥{u} back BSP>15', X, (X.WIN_BSP > 15) & (X.viento >= u), 'rb')
        for u in (32, 36):
            fam(f'Caballos calor≥{u} back favorito', X, X.fav & (X.temp >= u), 'rb')
        t = X.assign(ll=pd.cut(X.ll24, [-1, 0.5, 5, 20, 999], labels=['seco', '0,5-5', '5-20', '>20'])).groupby(['ll', X.fav], observed=True).rb.agg(['size', 'mean'])
        print('Caballos: ROI back por lluvia 24 h y favorito\n', t.round(3).to_string())

P = pd.read_parquet(D / 'base_pmu.parquet')
P['hora'] = pd.to_numeric(P.hora.astype(str).str[:2], errors='coerce').fillna(14).astype(int).clip(0, 23)
P = poner(P, 'FR||' + P.hipodromo, P.fecha.dt.strftime('%Y-%m-%d'), P.hora)
print(f'PMU: {P.race_id.nunique()} carreras con tiempo')
P['fav1'] = P.groupby('race_id').cuota_1.rank(method='first') == 1
for u in (5, 10):
    fam(f'PMU lluvia24≥{u} Plat cajón 1-3', P, P.disc.eq('Plat') & (P.cajon <= 3) & (P.ll24 >= u), 'r')
    fam(f'PMU lluvia24≥{u} Plat cajón ≥10', P, P.disc.eq('Plat') & (P.cajon >= 10) & (P.ll24 >= u), 'r')
    fam(f'PMU lluvia24≥{u} Trot favorito de la mañana', P, P.disc.eq('Trot attelé') & P.fav1 & (P.ll24 >= u), 'r')
fam('PMU viento≥30 Trot favorito de la mañana', P, P.disc.eq('Trot attelé') & P.fav1 & (P.viento >= 30), 'r')

print(f'\n=== {len(FAM)} variantes de tiempo ===')
for nombre, e, v in FAM: print(linea(nombre, e, v))
pt = sum(v[0] for _, _, v in FAM); pe = sum(v[1] for _, _, v in FAM); ap = sum(v[2] for _, _, v in FAM)
print(f'\nPasan ENTRENO: {pt}; pasan ELEGIR: {pe} de {len(FAM)} (azar ≈ {len(FAM)*0.16*0.16:.1f}); aprueban CIEGO: {ap} (azar ≈ {len(FAM)*0.16*0.16*0.05:.2f})')
