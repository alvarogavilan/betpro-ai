"""Betfair ANZ 2020-2026 (caballos, trotones, galgos), precio = BSP con 5 % de comisión.
Familias sin tiempo: cajón/número por sede y distancia (back y lay), sesgo favorito-longshot por sede (back y lay).
Las celdas se eligen SOLO con ENTRENO; ELEGIR y CIEGO miden la regla entera.
Uso: python3 -I anz_estructural.py <dir con anz_*.parquet> [salida.parquet de apuestas base]"""
import sys, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comun import *
D = Path(sys.argv[1])
FAM = []; LINEAS = []

def cargar(tipo):
    X = pd.read_parquet(D / f'anz_{tipo}.parquet')
    X['fecha'] = fechas_anz(X.LOCAL_MEETING_DATE)
    X = X[X.WIN_RESULT.isin(['WINNER', 'LOSER']) & (X.WIN_BSP > 1.0)].copy()
    X['gana'] = X.WIN_RESULT.eq('WINNER')
    g = X.groupby('WIN_MARKET_ID')
    X['nw'] = g.gana.transform('sum'); X['nc'] = g.gana.transform('size')
    X = X[(X.nw == 1) & (X.nc >= 4)].copy()  # una sola ganadora (sin empates muertos) y al menos 4 corredores
    X['p'] = 1 / X.WIN_BSP; X['p'] = X.p / X.groupby('WIN_MARKET_ID').p.transform('sum')
    X['per'], cortes = periodos(X.fecha)
    X['rb'] = ret_back(X.gana, X.WIN_BSP); X['rl'] = ret_lay(X.gana, X.WIN_BSP)
    X['sede'] = X.STATE_CODE + '|' + X.TRACK
    X['banda'] = pd.cut(X.WIN_BSP, [1, 2, 3, 5, 8, 15, 30, 1e9], labels=['<2', '2-3', '3-5', '5-8', '8-15', '15-30', '30+'])
    print(f'{tipo}: {X.WIN_MARKET_ID.nunique()} carreras, {len(X)} corredores, cortes {pd.Timestamp(cortes[0]).date()} / {pd.Timestamp(cortes[1]).date()}', flush=True)
    for p in ['ENTRENO', 'ELEGIR', 'CIEGO']:
        q = X[X.per == p]; print(f'  {p}: back a todos {q.rb.mean()*100:+.1f}%  lay a todos {q.rl.mean()*100:+.1f}%  favorito BSP {q[q.groupby("WIN_MARKET_ID").WIN_BSP.rank(method="first")==1].rb.mean()*100:+.1f}%')
    return X

def celdas(X, claves, nombre, minN_l=(300, 1000), back_thr=(1.10, 1.20), lay_thr=(0.85, 0.75)):
    T = X[X.per == 'ENTRENO']
    a = T.groupby(claves, observed=True).agg(n=('gana', 'size'), w=('gana', 'sum'), e=('p', 'sum'), rb=('rb', 'mean'), rl=('rl', 'mean'))
    a['ae'] = a.w / a.e
    for minN in minN_l:
        for thr in back_thr:
            sel = a[(a.n >= minN) & (a.ae > thr) & (a.rb > 0)].index
            m = X.set_index(claves).index.isin(sel)
            e = evaluar(X[m], 'rb'); v = veredicto(e, True)
            FAM.append((f'{nombre} back A/E>{thr} n>={minN} ({len(sel)} celdas)', e, v))
        for thr in lay_thr:
            sel = a[(a.n >= minN) & (a.ae < thr) & (a.rl > 0)].index
            m = X.set_index(claves).index.isin(sel)
            e = evaluar(X[m], 'rl'); v = veredicto(e, True)
            FAM.append((f'{nombre} lay A/E<{thr} n>={minN} ({len(sel)} celdas)', e, v))

def flb(X, nombre):
    T = X[X.per == 'ENTRENO']
    a = T.groupby(['sede', 'banda'], observed=True).agg(n=('gana', 'size'), rb=('rb', 'mean'), rl=('rl', 'mean'), w=('gana', 'sum'), e=('p', 'sum'))
    a['ae'] = a.w / a.e
    for thr in (1.05, 1.10):
        sel = a[(a.n >= 1000) & (a.ae > thr) & (a.rb > 0)].index
        m = X.set_index(['sede', 'banda']).index.isin(sel)
        e = evaluar(X[m], 'rb'); FAM.append((f'{nombre} FLB sede×banda back A/E>{thr} ({len(sel)})', e, veredicto(e, True)))
    for thr in (0.95, 0.90):
        sel = a[(a.n >= 1000) & (a.ae < thr) & (a.rl > 0)].index
        m = X.set_index(['sede', 'banda']).index.isin(sel)
        e = evaluar(X[m], 'rl'); FAM.append((f'{nombre} FLB sede×banda lay A/E<{thr} ({len(sel)})', e, veredicto(e, True)))
    # tabla global favorito-longshot
    t = X.groupby(['per', 'banda'], observed=True).agg(n=('gana', 'size'), back=('rb', 'mean'), lay=('rl', 'mean')).reset_index()
    t['back'] *= 100; t['lay'] *= 100
    LINEAS.append(f'\n{nombre}: ROI por banda de BSP (back / lay, comisión 5 %)\n' + t.pivot(index='banda', columns='per', values=['back', 'lay']).round(1).to_string())

G = cargar('Greyhounds'); G = G[G.TAB_NUMBER.between(1, 8)].copy()
G['dist'] = G.DISTANCE.round(-1)
celdas(G, ['sede', 'dist', 'TAB_NUMBER'], 'Galgos cajón×sede×distancia')
flb(G, 'Galgos')
b = G.groupby(['per', 'TAB_NUMBER']).agg(n=('gana', 'size'), ae=('gana', 'sum'), e=('p', 'sum'), back=('rb', 'mean')).reset_index(); b['ae'] /= b.e; b['back'] *= 100
LINEAS.append('\nGalgos: A/E y ROI back por cajón (todas las sedes)\n' + b.pivot(index='TAB_NUMBER', columns='per', values=['ae', 'back']).round(3).to_string())
G.drop(columns=['banda']).to_parquet(D / 'base_galgos.parquet')

H = cargar('Harness'); H = H[H.TAB_NUMBER.between(1, 16)].copy()
H['dist'] = pd.cut(H.DISTANCE, [0, 1800, 2100, 2400, 2800, 9999], labels=['<1800', '1800-2099', '2100-2399', '2400-2799', '2800+'])
celdas(H, ['sede', 'dist', 'TAB_NUMBER'], 'Trotones número×sede×distancia')
flb(H, 'Trotones')
H.drop(columns=['banda']).to_parquet(D / 'base_trotones.parquet')

C = cargar('Thoroughbreds')
C['dist'] = pd.cut(C.DISTANCE, [0, 1100, 1300, 1500, 1800, 2200, 9999], labels=['<1100', '1100-1299', '1300-1499', '1500-1799', '1800-2199', '2200+'])
celdas(C, ['sede', 'dist', 'TAB_NUMBER'], 'Caballos número(peso)×sede×distancia')
flb(C, 'Caballos')
C.drop(columns=['banda']).to_parquet(D / 'base_caballos.parquet')

print('\n'.join(LINEAS))
print(f'\n=== {len(FAM)} variantes ===')
for nombre, e, v in FAM: print(linea(nombre, e, v))
pe = sum(v[1] for _, _, v in FAM); ap = sum(v[2] for _, _, v in FAM)
print(f'\nPasan ELEGIR: {pe} de {len(FAM)}; aprueban CIEGO: {ap} (esperadas por azar entre las que llegan al ciego ≈ {pe*0.05:.2f})')
