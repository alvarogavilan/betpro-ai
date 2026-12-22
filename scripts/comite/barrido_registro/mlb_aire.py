"""Registro #6 (Archsmith, Heyes y Saberian 2018): contaminación (CO, PM2,5) → peor arbitraje / juego distinto en la MLB.
¿Mueve la calidad del aire las carreras frente a la línea de cierre? (p. ej. humo de incendios de junio de 2023).
Datos: Open-Meteo Air Quality (CAMS global, horario, ago-2022 → 2026) en cada estadio a la hora del primer lanzamiento
(rama barrido-registro-datos, aire_mlb.json.gz) + tabla MLB (StatsAPI, cierre ESPN con cuota real; mlb-fisico-datos).
Solo estadios abiertos (sin techo cerrado). Umbrales = percentiles del ENTRENO. Fases por fecha 50/25/25.
Uso: python3 -I mlb_aire.py <dir mlb-fisico-datos> <dir sbr_mlb> <aire_mlb.json.gz>"""
import sys, os, math, json, gzip
import numpy as np, pandas as pd
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(AQ, '..', 'mlb_fisico'))
import base_mlb as BM
MD, SM, AI = sys.argv[1:4]
J, B, E = BM.construir(MD, SM); J = BM.unir_lineas(J, SM, MD)
J = J[J.espn_linea.notna() & J.espn_c_mas.notna() & ~J.cubierto & (J.t >= '2022-08-01')].copy()
A = json.load(gzip.open(AI, 'rt')); idx = {k: {t: i for i, t in enumerate(v.get('time') or [])} for k, v in A.items()}
key = J.v_lat.round(3).astype(str) + ',' + J.v_lon.round(3).astype(str); hk = J.t.dt.floor('h').dt.strftime('%Y-%m-%dT%H:00')
for c in ('pm2_5', 'carbon_monoxide', 'ozone'):
    v = []
    for k, h in zip(key, hk):
        i = idx.get(k, {}).get(h); x = A[k][c][i] if i is not None and k in A else None
        v.append(np.nan if x is None else x)
    J[c] = v
J = J[J.pm2_5.notna()].sort_values('t').reset_index(drop=True)
J['p_mas'] = np.where(J.runs > J.espn_linea, J.espn_c_mas - 1, np.where(J.runs < J.espn_linea, -1., 0.))
J['p_menos'] = np.where(J.runs < J.espn_linea, J.espn_c_menos - 1, np.where(J.runs > J.espn_linea, -1., 0.))
c1, c2 = J.t.quantile(.5), J.t.quantile(.75); J['fase'] = np.where(J.t < c1, 'E', np.where(J.t < c2, 'L', 'C'))
print(f'MLB al aire libre con línea ESPN y aire: {len(J)} · cortes {c1.date()} / {c2.date()} · base más {100 * J.p_mas.mean():+.1f}% menos {100 * J.p_menos.mean():+.1f}%')
r = J.runs - J.espn_linea
for c in ('pm2_5', 'carbon_monoxide', 'ozone'):
    print(f'   {c}: mediana {J[c].median():.1f} · p95 {J[c].quantile(.95):.1f} · corr con carreras − línea {np.corrcoef(J[c], r)[0, 1]:+.3f}')
    for q in (0.9, 0.95, 0.99):
        m = J[c] >= J[c].quantile(q); print(f'      ≥p{int(q * 100)}: n {m.sum()} · carreras − línea {r[m].mean():+.2f} (resto {r[~m].mean():+.2f}) · más gana {100 * (r[m] > 0).sum() / (r[m] != 0).sum():.1f} %')
FAM, PASA, APR = 0, 0, []


def zr(x):
    x = np.asarray(x, float); n = len(x)
    if n < 30: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)


t = lambda x: f'{x[1]:+6.1f}% n{x[0]:5d} z{x[2]:+.2f}'
for c in ('pm2_5', 'carbon_monoxide', 'ozone'):
    ent = J[c][J.fase == 'E']
    for lado in ('p_menos', 'p_mas'):
        FAM += 1; res = []
        for q in (0.8, 0.9, 0.95):
            m = (J[c] >= ent.quantile(q)).values
            res.append((f'{c} ≥ p{int(q * 100)} del ENTRENO', *[zr(J[lado].values[m & (J.fase.values == k)]) for k in 'ELC']))
        print(f'\n== {c} alto → {"menos" if lado == "p_menos" else "más"}')
        for et, e, l, cc in res: print(f'   {et:30s} ENTRENO {t(e)} | ELEGIR {t(l)} | CIEGO {t(cc)}')
        ok = [x for x in res if x[1][2] > 1 and x[2][2] > 1]
        if ok:
            PASA += 1; et, e, l, cc = max(ok, key=lambda x: x[2][2]); a = cc[1] > 0 and cc[2] > 1.65 and cc[0] >= 80
            print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO {t(cc)}')
            if a: APR.append((c, lado, et))
        else: print('   → ninguna pasa ENTRENO+ELEGIR')
print(f'\nRESUMEN: {FAM} familias, {FAM * 3} variantes · pasan ENTRENO+ELEGIR {PASA} (azar ~{FAM * 0.16 * 0.16 * 1.5:.1f}) · aprueban {len(APR)}: {APR or "ninguna"}')
