"""PAPEL (sin dinero, sin Telegram): «mano caliente» en tenis de mesa, TT Elite Series y Czech Liga Pro, sobre el registro de Smarkets.

Regla CONGELADA el 22/12/2026 (coeficientes de smk_mesa.CONGELADO, ajustados con partidos del 9 al 19/12):
 - última foto de Smarkets antes del inicio; se apuesta al «Ganador del partido» del jugador CALIENTE: ha jugado hace ≤65 min y el rival
   lleva ≥20 min más parado, o el rival debuta hoy y él ya ha jugado;
 - solo si el valor según el modelo, a la cuota comprable y con la comisión del 2 %, es > 4 %. Una apuesta por partido, 1 unidad.
Solo cuentan partidos con inicio desde el 23/12/2026 00:00 UTC. EXAMEN ÚNICO: con las primeras 3.000 apuestas liquidadas (~mediados de febrero; con menos, una
ventaja real del 4-5 % no se distinguiría del azar).
Pasa si ROI > 0 y z > 1,65. Controles: el rival (debe perder) y el mismo jugador sin exigir valor.

Uso: python3 papel_mesa.py <dir del registro> <dir de salida>   (python3 papel_mesa.py --prueba <dir del registro>: 9-22/12, solo comprobar)"""
import sys, json, gzip, os
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smk_mesa import cargar, senal, valor
DESDE, N_EXAMEN, UMBRAL = 1797984000, 3000, .04


def z_roi(r): r = np.asarray(r, float); n = len(r); return dict(n=n, roi=round(100 * float(r.mean()), 2) if n else None, z=round(float(r.mean() / (r.std(ddof=1) / n ** .5)), 2) if n > 2 else None)


def apuestas(D, a, b):
    X = senal(D); ea, eb, p = valor(D, X); cal = X[:, 1] + X[:, 2] + X[:, 3]; F = []
    for i, r in enumerate(D.itertuples()):
        if not (a <= r.ini < b) or cal[i] == 0 or not np.isfinite(X[i, 0]): continue
        s = cal[i] > 0; q, qr, ev, pm, y = (r.qa, r.qb, ea[i], p[i], r.y) if s else (r.qb, r.qa, eb[i], 1 - p[i], 1 - r.y)
        F.append(dict(ev=r.ev, liga=r.lig, inicio=int(r.ini), jugador=r.a if s else r.b, rival=r.b if s else r.a, min_antes=round((r.ini - r.t1) / 60, 1), cuota=round(q, 3), cuota_rival=round(qr, 3), cuota_minima=round(1 + (1.04 / pm - 1) / .98, 3), valor=round(ev, 4), pick=bool(ev > UMBRAL), gana=None if y != y else int(y)))
    return F


def resumen(F):
    g = lambda x, c='cuota', inv=False: (.98 * (x[c] - 1) if (x['gana'] == 1) != inv else -1.)
    liq = [x for x in F if x['gana'] is not None]; pk = [x for x in liq if x['pick']]; ex = pk[:N_EXAMEN]
    o = dict(picks=sum(x['pick'] for x in F), regla=z_roi([g(x) for x in pk]), sin_exigir_valor=z_roi([g(x) for x in liq]), control_rival=z_roi([g(x, 'cuota_rival', True) for x in pk]), examen='pendiente: ' + f'{len(pk)}/{N_EXAMEN}')
    if len(ex) >= N_EXAMEN: e = z_roi([g(x) for x in ex]); o['examen'] = dict(e, resultado='PASA' if e['roi'] > 0 and e['z'] > 1.65 else 'NO PASA')
    return o


if __name__ == '__main__':
    if sys.argv[1] == '--prueba': F = apuestas(cargar(sys.argv[2]), 0, DESDE); print('PRUEBA 9-22/12 (no cuenta):', json.dumps(resumen(F), ensure_ascii=False)); sys.exit()
    F = apuestas(cargar(sys.argv[1]), DESDE, 1e12); R = resumen(F); print(json.dumps(R, ensure_ascii=False, indent=1)); os.makedirs(sys.argv[2], exist_ok=True)
    with gzip.open(f'{sys.argv[2]}/papel_mano_caliente.jsonl.gz', 'wt') as o:
        for x in F: o.write(json.dumps(x, ensure_ascii=False) + '\n')
    json.dump(R, open(f'{sys.argv[2]}/papel_mano_caliente.json', 'w'), ensure_ascii=False, indent=1)
