"""Galgos ANZ: cajón con hueco al lado (retirados), BSP con 5 %. Reglas fijas.
Uso: python3 -I galgos_huecos.py <dir con base_galgos.parquet>"""
import sys, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comun import *
G = pd.read_parquet(Path(sys.argv[1]) / 'base_galgos.parquet')
ocup = G.groupby('WIN_MARKET_ID').TAB_NUMBER.apply(set)
s = G.WIN_MARKET_ID.map(ocup)
izq = np.array([(b - 1) in o or b == 1 for b, o in zip(G.TAB_NUMBER, s)]); der = np.array([(b + 1) in o or b == 8 for b, o in zip(G.TAB_NUMBER, s)])
G['hueco_izq'] = ~izq; G['hueco_der'] = ~der
FAM = []
for nombre, m in [('cajón 1 con el 2 vacío', (G.TAB_NUMBER == 1) & G.hueco_der), ('cajón 8 con el 7 vacío', (G.TAB_NUMBER == 8) & G.hueco_izq),
                  ('cualquier cajón con los dos vecinos vacíos', G.hueco_izq & G.hueco_der & G.TAB_NUMBER.between(2, 7)),
                  ('cajón con hueco a la izquierda (hacia la cuerda)', G.hueco_izq & G.TAB_NUMBER.between(2, 8))]:
    e = evaluar(G[m], 'rb'); FAM.append((f'Galgos {nombre}', e, veredicto(e)))
    q = G[m]; print(f'{nombre}: n {len(q)} gana {q.gana.mean()*100:.1f}% esperado {q.p.mean()*100:.1f}%')
print(f'\n=== {len(FAM)} variantes ===')
for nombre, e, v in FAM: print(linea(nombre, e, v))
