"""Prueba en papel (hacia delante) de las reglas de raqueta/esports aprobadas el 5/12/2026 con Polymarket.
Reglas CONGELADAS hoy; se examinan solo con partidos que empiezan después de CONGELADO. Elo igual que poly_calc.py
(por competición, K 32/48, con todo el historial anterior). Apuesta al precio 1 h antes con 6 % de margen tipo Bet365.
Pasa a dinero si: ≥ 60 apuestas, ROI > 0 y z ≥ 1,5 en la regla. Uso: python3 -I papel_raqueta.py <polymarket.jsonl.gz> <salida.json>"""
import sys, json, gzip, math, re
from collections import defaultdict
import numpy as np, pandas as pd
CONGELADO = pd.Timestamp(__import__('os').environ.get('CONGELADO', '2026-12-05 18:00'))
M = 0.06
REGLAS = [  # (nombre, filtro de competición, umbral de valor, lado, cuota máxima)  — copiadas de poly_calc_total.json
    ('Setka Cup masculina (md)', lambda d: d == 'setkamemd', 0.08, 'ambos', 6.0),
    ('Setka Cup femenina (Ucrania)', lambda d: d == 'setkawoua', 0.08, 'ambos', 2.0),
    ('Tenis de mesa, todo', lambda d: bool(re.search(r'table|tt|pong|setka', d, re.I)), 0.12, 'ambos', 6.0),
    ('Honor of Kings', lambda d: d == 'hok', 0.06, 'ambos', 3.0),
    ('Esports, todo', lambda d: not re.search(r'atp|wta|tennis|itf|chall|wimbledon|utr|davis|bjk|table|tt|pong|setka', d, re.I), 0.12, 'ambos', 2.0),
]
op = gzip.open if sys.argv[1].endswith('.gz') else open
F = [json.loads(l) for l in op(sys.argv[1], 'rt') if l.strip()]
D = pd.DataFrame([dict(dep=f['juego'], ini=pd.Timestamp(f['inicio']).tz_localize(None) if pd.Timestamp(f['inicio']).tzinfo else pd.Timestamp(f['inicio']),
                       a=str(f['equipos'][0]).strip(), b=str(f['equipos'][1]).strip(), y=1 if f['ganador'] == 0 else 0,
                       p1=(f.get('precio_eq1') or {}).get('p1'), cierre=(f.get('precio_eq1') or {}).get('cierre')) for f in F if f.get('ganador') in (0, 1)])
D = D.dropna(subset=['cierre']).sort_values('ini').reset_index(drop=True)
E = defaultdict(lambda: 1500.0); N = defaultdict(int); eo = []
for r in D.itertuples():
    ka, kb = (r.dep, r.a), (r.dep, r.b); pe = 1 / (1 + 10 ** ((E[kb] - E[ka]) / 400)); eo.append(pe)
    k = 32 if min(N[ka], N[kb]) > 10 else 48; E[ka] += k * (r.y - pe); E[kb] -= k * (r.y - pe); N[ka] += 1; N[kb] += 1
D['elo'] = eo
D['p1'] = pd.to_numeric(D.p1, errors='coerce')
F2 = D[(D.ini > CONGELADO) & D.p1.notna() & (D.p1 > 0.04) & (D.p1 < 0.96)].copy()
print(f'partidos después del {CONGELADO.date()}: {len(F2)} · último {D.ini.max()}')
out = {}
for nom, filt, u, lado, cmax in REGLAS:
    d = F2[F2.dep.map(filt).astype(bool)] if len(F2) else F2; pm = d['p1'].values if len(d) else np.array([]); p = d['elo'].values if len(d) else np.array([])
    ev1 = p * (1 - M) / pm - 1; ev2 = (1 - p) * (1 - M) / (1 - pm) - 1; l1 = ev1 >= ev2; ev = np.maximum(ev1, ev2)
    q = np.where(l1, (1 - M) / pm, (1 - M) / (1 - pm)); sel = (ev >= u) & (q <= cmax)
    if lado == 'fav': sel &= q < 2
    if lado == 'nofav': sel &= q >= 2
    r = np.where(np.where(l1, d.y.values == 1, d.y.values == 0), q - 1, -1.0)[sel]
    s = dict(n=int(len(r)))
    if len(r) > 1: s.update(roi=round(100 * r.mean(), 1), z=round(r.mean() / (r.std(ddof=1) or 1) * math.sqrt(len(r)), 2), acierto=round(100 * float((r > 0).mean()), 1))
    s['aprueba'] = bool(s['n'] >= 60 and s.get('roi', -1) > 0 and s.get('z', 0) >= 1.5)
    out[nom] = s; print(f'{nom:32s} {s}')
json.dump(dict(congelado=str(CONGELADO), reglas=out), open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
