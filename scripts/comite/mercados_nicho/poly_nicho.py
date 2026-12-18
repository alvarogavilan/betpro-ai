"""Dardos (PDC), voleibol y balonmano en Polymarket: ¿son mercados menos eficientes? Tramos de precio (favorito/no favorito)
y local/visitante con la compra REAL de tomador antes del inicio (comisión incluida). No hay efecto físico que medir
(pabellón cerrado); es la prueba estructural mínima. Uso: python3 -I poly_nicho.py <datos_dir>"""
import sys, os, collections
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import cortes, evaluar, informe, resumen
from poly_precios import cargar

M = cargar(sys.argv[1])
for fam in ('dardos', 'voleibol', 'balonmano'):
    f2 = {'voleibol': 'voley'}.get(fam, fam)
    A = []
    for mk in M.values():
        if mk['fam'] != f2 or not mk['gi']: continue
        for o in (0, 1):
            if mk['cuota'][o] is None or mk['res'][o] not in (0.0, 1.0): continue
            A.append(dict(t=datetime.fromtimestamp(mk['gi'], timezone.utc), mt=mk['mt'], o=o, p=mk['p'][o], gana=mk['res'][o], cuota=mk['cuota'][o],
                          lado=str(mk['lados'][o]).lower()))
    vol = sum(mk['vol_pre'] for mk in M.values() if mk['fam'] == f2)
    print(f'\n{fam}: {len(A)} lados con compra real antes del inicio · volumen 6 h antes {vol:,.0f} $ · tipos {collections.Counter(a["mt"] for a in A)}')
    if len(A) < 100: print('  muy pocos datos'); continue
    k1, k2 = cortes([a['t'] for a in A])
    print(f'  ROI comprando cualquier lado: {resumen([a["gana"] for a in A], [a["cuota"] for a in A])[1]:+.3f}')
    F = {'favorito ≥0,5': lambda a: a['p'] >= 0.5, 'no favorito <0,5': lambda a: a['p'] < 0.5, 'favorito ≥0,75': lambda a: a['p'] >= 0.75,
         'no favorito 0,25-0,45': lambda a: 0.25 <= a['p'] < 0.45, 'primer nombre (local)': lambda a: a['o'] == 0 and a['mt'] == 'moneyline',
         'segundo nombre (visitante)': lambda a: a['o'] == 1 and a['mt'] == 'moneyline', 'más (totales)': lambda a: a['lado'] == 'over',
         'menos (totales)': lambda a: a['lado'] == 'under'}
    filas = []
    for nom, f in F.items():
        S = [a for a in A if f(a)]
        if len(S) >= 40: filas.append(dict(familia=nom, variante=fam, **evaluar([a['t'] for a in S], [a['gana'] for a in S], [a['cuota'] for a in S], k1, k2, n_min=60)))
    informe(filas, f'{fam} en Polymarket')
