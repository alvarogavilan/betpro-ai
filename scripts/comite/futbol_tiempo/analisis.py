"""Barrido «tiempo en el fútbol» (22/12/2026): ¿el viento, la lluvia, la nieve, el frío o el calor A LA HORA DEL PARTIDO dejan
una ventaja «tipo viento NFL» en Menos 2,5, empate o no favorito, a la cuota de cierre que se puede coger?
Fases fijas por fecha: ENTRENO < 01/07/2019 · ELEGIR < 01/07/2022 · CIEGO desde 01/07/2022.
Precio (lo que se coge): Bet365 de cierre si existe; si no, Bet365 previo; si no, media del mercado (BbAv/Avg) − 2 %.
Pasa si z > 1 en ENTRENO y en ELEGIR (n ≥ 30/20); aprueba si en el CIEGO ROI > 0, z > 1,65 y n ≥ 80.
Uso: python3 -I analisis.py <futbol_tiempo.csv.gz> [variantes.csv]"""
import sys, os, math
import numpy as np, pandas as pd
F = pd.read_csv(sys.argv[1], low_memory=False)
F['f'] = pd.to_datetime(F.fecha)
C1, C2 = pd.Timestamp('2019-07-01'), pd.Timestamp('2022-07-01')
num = lambda c: pd.to_numeric(F[c], errors='coerce') if c in F.columns else pd.Series(np.nan, index=F.index)


def primero(*cols, factor=None):
    out = pd.Series(np.nan, index=F.index)
    for i, c in enumerate(cols):
        v = num(c)
        if factor and factor[i] != 1: v = v * factor[i]
        out = out.fillna(v)
    return out


F['q_menos'] = primero('B365C<2.5', 'B365<2.5', 'BbAv<2.5', 'Avg<2.5', factor=[1, 1, .98, .98])
F['q_mas'] = primero('B365C>2.5', 'B365>2.5', 'BbAv>2.5', 'Avg>2.5', factor=[1, 1, .98, .98])
for s in 'HDA':
    F['q' + s] = primero(f'B365C{s}', f'B365{s}', f'AvgC{s}', f'PSC{s}', factor=[1, 1, .98, .97])
    F['p' + s] = primero(f'PSC{s}', f'AvgC{s}', f'B365C{s}', f'PS{s}', f'B365{s}')
F['pc_menos'] = primero('PC<2.5', 'AvgC<2.5', 'B365C<2.5', 'BbAv<2.5'); F['pc_mas'] = primero('PC>2.5', 'AvgC>2.5', 'B365C>2.5', 'BbAv>2.5')
tg = F.gl + F.gv
F['menos'] = (tg <= 2).astype(float); F['mas'] = 1 - F.menos
F['emp'] = (F.gl == F.gv).astype(float)
fav_l = F.pH <= F.pA
F['q_nofav'] = np.where(fav_l, F.qA, F.qH); F['g_nofav'] = np.where(fav_l, F.gv > F.gl, F.gl > F.gv).astype(float)
F['q_fav'] = np.where(fav_l, F.qH, F.qA); F['g_fav'] = np.where(fav_l, F.gl > F.gv, F.gv > F.gl).astype(float)
# probabilidad justa del Menos (sin margen) con el cierre de referencia
F['pj_menos'] = (1 / F.pc_menos) / (1 / F.pc_menos + 1 / F.pc_mas)
F['pj_emp'] = (1 / F.pD) / (1 / F.pH + 1 / F.pD + 1 / F.pA)
for c in ('viento', 'viento_max', 'racha', 'lluvia', 'nieve', 'temp'): F[c] = pd.to_numeric(F[c], errors='coerce')
F['nieva'] = F.nieve_coco.astype(str).eq('True') | ((F.lluvia >= 0.5) & (F.temp <= 0.5))
FASE = np.select([F.f < C1, F.f < C2], [0, 1], 2)
MESES_CIEGO = (F.f.max() - C2).days / 30.44


def ev(mask, gana, cuota):
    m = mask.fillna(False).values & np.isfinite(cuota.values) & (cuota.values > 1)
    r = gana.values[m] * cuota.values[m] - 1; fz = FASE[m]
    out = []
    for k in range(3):
        x = r[fz == k]; n = len(x)
        out.append((n, x.mean() if n else np.nan, x.mean() / (x.std(ddof=1) / math.sqrt(n)) if n > 2 and x.std() > 0 else np.nan))
    return out


MERC = {'Menos 2,5': ('menos', 'q_menos'), 'Más 2,5': ('mas', 'q_mas'), 'Empate': ('emp', 'qD'), 'No favorito': ('g_nofav', 'q_nofav'),
        'Favorito': ('g_fav', 'q_fav')}
EUR = F.tipo.eq('europa'); NUE = F.tipo.eq('nueva')
GRUPOS = {
    'todas': F['div'].notna(),
    'Europa 22 div.': EUR,
    'divisiones bajas (E2,E3,EC,SC1-3)': F['div'].isin(['E2', 'E3', 'EC', 'SC1', 'SC2', 'SC3']),
    'nuevas (16 ligas)': NUE,
    'norte frío (NOR,SWE,FIN,DNK,RUS,POL,IRL)': F['div'].isin(['NOR', 'SWE', 'FIN', 'DNK', 'RUS', 'POL', 'IRL']),
    'verano caliente (BRA,MEX,USA,CHN,JPN,ARG)': F['div'].isin(['BRA', 'MEX', 'USA', 'CHN', 'JPN', 'ARG']),
}
FACT = [  # (familia, columna o función, umbrales, sentido, mercados)
    ('viento medio ≥ (km/h)', 'viento', [20, 25, 30, 35, 40], 'ge', ['Menos 2,5', 'Empate', 'No favorito', 'Más 2,5']),
    ('viento máximo ≥', 'viento_max', [30, 40, 50], 'ge', ['Menos 2,5', 'Empate', 'No favorito']),
    ('racha ≥', 'racha', [40, 50, 60, 70], 'ge', ['Menos 2,5', 'Empate', 'No favorito']),
    ('lluvia ±2 h ≥ (mm)', 'lluvia', [2, 5, 10, 20], 'ge', ['Menos 2,5', 'Más 2,5', 'Empate', 'No favorito']),
    ('frío ≤ (°C)', 'temp', [0, -3, -5, -8], 'le', ['Menos 2,5', 'Más 2,5', 'Empate', 'Favorito', 'No favorito']),
    ('calor ≥ (°C)', 'temp', [27, 30, 33], 'ge', ['Menos 2,5', 'Empate', 'Favorito', 'No favorito']),
]
filas = []


def prueba(familia, grupo, variante, mask, mercado):
    g, q = MERC[mercado]
    (n1, r1, z1), (n2, r2, z2), (n3, r3, z3) = ev(mask, F[g], F[q])
    if n1 + n2 + n3 < 60: return
    pasa = bool(n1 >= 30 and n2 >= 20 and z1 > 1 and z2 > 1)
    filas.append(dict(familia=familia, grupo=grupo, mercado=mercado, variante=variante, n_e=n1, roi_e=r1, z_e=z1, n_l=n2, roi_l=r2, z_l=z2,
                      n_c=n3, roi_c=r3, z_c=z3, pasa=pasa, aprueba=bool(pasa and n3 >= 80 and r3 > 0 and z3 > 1.65),
                      al_mes=n3 / MESES_CIEGO))


for fam, col, umb, op, mercs in FACT:
    for gr, gm in GRUPOS.items():
        for u in umb:
            m = gm & ((F[col] >= u) if op == 'ge' else (F[col] <= u))
            for mk in mercs: prueba(fam, gr, f'{u}', m, mk)
for gr, gm in GRUPOS.items():
    for mk in ('Menos 2,5', 'Más 2,5', 'Empate', 'No favorito'):
        prueba('nieve (código de nieve o lluvia con ≤0,5 °C)', gr, 'sí', gm & F.nieva, mk)
    for v, l in ((20, 3), (25, 5), (30, 5)):
        for mk in ('Menos 2,5', 'Empate'):
            prueba('viento o lluvia', gr, f'viento ≥{v} o lluvia ≥{l}', gm & ((F.viento >= v) | (F.lluvia >= l)), mk)
    for v in (25, 30):
        prueba('viento y Menos caro de partida (cuota Menos ≥2,0)', gr, f'viento ≥{v}', gm & (F.viento >= v) & (F.q_menos >= 2.0), 'Menos 2,5')
        prueba('viento y favorito claro (cuota ≤1,6)', gr, f'viento ≥{v}', gm & (F.viento >= v) & (F.q_fav <= 1.6), 'No favorito')
D = pd.DataFrame(filas)
print(f'FÚTBOL CON TIEMPO A LA HORA DEL PARTIDO: {len(F)} partidos ({F.f.min().date()}..{F.f.max().date()}); '
      f'Europa {int(EUR.sum())}, nuevas {int(NUE.sum())}; con hora real {F.hora_ok.astype(str).eq("True").mean():.0%}; fuente {F.fuente_t.value_counts().to_dict()}')
print(f'Fases: ENTRENO {int((FASE == 0).sum())} · ELEGIR {int((FASE == 1).sum())} · CIEGO {int((FASE == 2).sum())} ({MESES_CIEGO:.0f} meses)')
# ---------------------------------------------------------------- efecto físico frente al precio justo (descriptivo)
print('\nEfecto frente al cierre sin margen (Europa, Menos 2,5 real − prob. justa; empate real − prob. justa; todas):')
B = EUR & F.pj_menos.notna()
for nombre, m in [('todos', B), ('viento ≥20', B & (F.viento >= 20)), ('viento ≥30', B & (F.viento >= 30)), ('viento ≥40', B & (F.viento >= 40)),
                  ('racha ≥60', B & (F.racha >= 60)), ('lluvia ≥5', B & (F.lluvia >= 5)), ('lluvia ≥10', B & (F.lluvia >= 10)), ('nieve', B & F.nieva),
                  ('≤ −3 °C', B & (F.temp <= -3)), ('≥ 27 °C', B & (F.temp >= 27))]:
    x = F[m]; d = x.menos - x.pj_menos
    print(f'  {nombre:12s} n {len(x):6d} · Menos real {x.menos.mean():.3f} vs justo {x.pj_menos.mean():.3f} → {100 * d.mean():+.1f} pp (z {d.mean() / (d.std() / math.sqrt(max(len(x), 2))):+.1f})')
A = F.pj_emp.notna()
for nombre, m in [('todos', A), ('viento ≥30', A & (F.viento >= 30)), ('lluvia ≥5', A & (F.lluvia >= 5)), ('nieve', A & F.nieva), ('≤ −3 °C', A & (F.temp <= -3)),
                  ('≥ 30 °C', A & (F.temp >= 30)), ('nuevas ≥ 30 °C', A & NUE & (F.temp >= 30))]:
    x = F[m]; d = x.emp - x.pj_emp
    print(f'  empate {nombre:14s} n {len(x):6d} · real {x.emp.mean():.3f} vs justo {x.pj_emp.mean():.3f} → {100 * d.mean():+.1f} pp (z {d.mean() / (d.std() / math.sqrt(max(len(x), 2))):+.1f})')
ev_ = D[D.n_e >= 30]
print(f'\nVARIANTES: {D.familia.nunique()} familias, {len(D)} variantes ({len(ev_)} evaluables) · pasan ENTRENO+ELEGIR {int(D.pasa.sum())} '
      f'(azar ~{len(ev_) * 0.16 * 0.16:.1f}) · aprueban {int(D.aprueba.sum())} (azar ~{len(ev_) * 0.16 * 0.16 * 0.05:.2f})')
cols = ['familia', 'grupo', 'mercado', 'variante', 'n_e', 'roi_e', 'z_e', 'n_l', 'roi_l', 'z_l', 'n_c', 'roi_c', 'z_c', 'al_mes', 'aprueba']
with pd.option_context('display.width', 260, 'display.max_columns', 30, 'display.max_rows', 400, 'display.float_format', '{:.3f}'.format,
                       'display.max_colwidth', 44):
    print('\nPasan ENTRENO+ELEGIR:'); print(D[D.pasa][cols].to_string(index=False) if D.pasa.any() else '(ninguna)')
    print('\nMejores 12 por z en el CIEGO con n ≥ 80 (informativo, sin mirar fases):')
    print(D[D.n_c >= 80].sort_values('z_c', ascending=False).head(12)[cols].to_string(index=False))
if len(sys.argv) > 2: D.to_csv(sys.argv[2], index=False)

# ================================================================ ANTELACIÓN: apertura (cuota previa) frente al cierre
# football-data trae, desde 2019-20 en las 22 divisiones europeas, la cuota PREVIA (recogida días antes: B365H, B365>2.5, PSH…) y la de CIERRE.
# ¿Con mal tiempo la cuota del Menos 2,5 / empate baja hacia el cierre? ¿Apostar a la apertura gana y bate al cierre (CLV)?
# OJO: se usa el tiempo REAL de la hora del partido como sustituto de la previsión (cota optimista: la previsión de días antes acierta menos).
# Fases propias (solo hay apertura+cierre desde 2019-20): ENTRENO < 01/07/2021 · ELEGIR < 01/07/2023 · CIEGO desde 01/07/2023.
print('\n\n=== ANTELACIÓN (apertura de Bet365 frente a su cierre, Europa 2019-26; tiempo real como sustituto de la previsión) ===')
A = F[EUR].copy()
A['ap_menos'] = num('B365<2.5')[EUR]; A['ci_menos'] = num('B365C<2.5')[EUR]; A['ap_mas'] = num('B365>2.5')[EUR]; A['ci_mas'] = num('B365C>2.5')[EUR]
A['ap_D'] = num('B365D')[EUR]; A['ci_D'] = num('B365CD')[EUR]
A['ap_nf'] = np.where(fav_l[EUR], num('B365A')[EUR], num('B365H')[EUR]); A['ci_nf'] = np.where(fav_l[EUR], num('B365CA')[EUR], num('B365CH')[EUR])
A = A[A.ap_menos.notna() & A.ci_menos.notna() & A.ap_D.notna() & A.ci_D.notna()]
FA = np.select([A.f < '2021-07-01', A.f < '2023-07-01'], [0, 1], 2)
MA = (A.f.max() - pd.Timestamp('2023-07-01')).days / 30.44
print(f'partidos con apertura y cierre: {len(A)} ({A.f.min().date()}..{A.f.max().date()}); CIEGO {int((FA == 2).sum())} en {MA:.0f} meses')
def mov(m, ap, ci):
    x = np.log(A.loc[m, ci] / A.loc[m, ap]); return 100 * x.mean(), len(x)
print('Movimiento medio apertura→cierre de la cuota (%, negativo = baja la cuota = el mercado se mueve hacia ese lado):')
for nombre, m in [('todos', A.f.notna()), ('viento ≥25', A.viento >= 25), ('viento ≥35', A.viento >= 35), ('lluvia ≥5', A.lluvia >= 5),
                  ('lluvia ≥10', A.lluvia >= 10), ('nieve', A.nieva), ('≤ −3 °C', A.temp <= -3), ('≥ 27 °C', A.temp >= 27)]:
    a, n = mov(m, 'ap_menos', 'ci_menos'); b, _ = mov(m, 'ap_D', 'ci_D'); c, _ = mov(m, 'ap_mas', 'ci_mas')
    print(f'  {nombre:11s} n {n:6d} · Menos 2,5 {a:+.2f} % · Más 2,5 {c:+.2f} % · empate {b:+.2f} %')
filas_a = []
def prueba_a(fam, var, m, gana, ap, ci):
    mm = m.fillna(False).values & (A[ap].values > 1) & (A[ci].values > 1)
    r = A[gana].values[mm] * A[ap].values[mm] - 1; clv = A[ap].values[mm] / A[ci].values[mm] - 1; rc = A[gana].values[mm] * A[ci].values[mm] - 1
    fz = FA[mm]; out = []
    for k in range(3):
        x = r[fz == k]; n = len(x)
        out += [n, x.mean() if n else np.nan, x.mean() / (x.std(ddof=1) / math.sqrt(n)) if n > 2 and x.std() > 0 else np.nan]
    n1, r1, z1, n2, r2, z2, n3, r3, z3 = out
    if n1 + n2 + n3 < 60: return
    k3 = fz == 2
    pasa = bool(n1 >= 30 and n2 >= 20 and z1 > 1 and z2 > 1)
    filas_a.append(dict(familia=fam, variante=var, n_e=n1, roi_e=r1, z_e=z1, n_l=n2, roi_l=r2, z_l=z2, n_c=n3, roi_c=r3, z_c=z3,
                        clv_c=clv[k3].mean() if k3.any() else np.nan, roi_cierre_c=rc[k3].mean() if k3.any() else np.nan,
                        pasa=pasa, aprueba=bool(pasa and n3 >= 80 and r3 > 0 and z3 > 1.65), al_mes=n3 / MA))
GA = {'todas': A.f.notna(), 'bajas (E2,E3,EC,SC1-3)': A['div'].isin(['E2', 'E3', 'EC', 'SC1', 'SC2', 'SC3']),
      'primeras': A['div'].isin(['E0', 'SP1', 'D1', 'I1', 'F1', 'N1', 'P1', 'B1', 'T1', 'G1', 'SC0'])}
for gr, gm in GA.items():
    for col, umb, op in (('viento', [20, 25, 30, 35], 'ge'), ('racha', [45, 55, 65], 'ge'), ('lluvia', [2, 5, 10], 'ge'), ('temp', [0, -3, -5], 'le'), ('temp', [27, 30], 'ge')):
        for u in umb:
            m = gm & ((A[col] >= u) if op == 'ge' else (A[col] <= u))
            fam = f'{col} {"≥" if op == "ge" else "≤"}'
            prueba_a(f'{fam} · Menos 2,5 a la apertura · {gr}', str(u), m, 'menos', 'ap_menos', 'ci_menos')
            prueba_a(f'{fam} · empate a la apertura · {gr}', str(u), m, 'emp', 'ap_D', 'ci_D')
            prueba_a(f'{fam} · no favorito a la apertura · {gr}', str(u), m, 'g_nofav', 'ap_nf', 'ci_nf')
            if col == 'lluvia': prueba_a(f'{fam} · Más 2,5 a la apertura · {gr}', str(u), m, 'mas', 'ap_mas', 'ci_mas')
    prueba_a(f'nieve · Menos 2,5 a la apertura · {gr}', 'sí', gm & A.nieva, 'menos', 'ap_menos', 'ci_menos')
    prueba_a(f'nieve · empate a la apertura · {gr}', 'sí', gm & A.nieva, 'emp', 'ap_D', 'ci_D')
DA = pd.DataFrame(filas_a)
ev_a = DA[DA.n_e >= 30]
print(f'\nANTELACIÓN: {len(DA)} variantes ({len(ev_a)} evaluables) · pasan ENTRENO+ELEGIR {int(DA.pasa.sum())} (azar ~{len(ev_a) * 0.0256:.1f}) · '
      f'aprueban {int(DA.aprueba.sum())} (azar ~{len(ev_a) * 0.00128:.2f})')
ca = ['familia', 'variante', 'n_e', 'roi_e', 'z_e', 'n_l', 'roi_l', 'z_l', 'n_c', 'roi_c', 'z_c', 'clv_c', 'roi_cierre_c', 'al_mes', 'aprueba']
with pd.option_context('display.width', 260, 'display.max_columns', 30, 'display.max_rows', 300, 'display.float_format', '{:.3f}'.format, 'display.max_colwidth', 60):
    print(DA[DA.pasa][ca].to_string(index=False) if DA.pasa.any() else '(ninguna pasa entreno+elegir)')
    print('-- mejores 10 por z en el CIEGO con n ≥ 80 (informativo):')
    print(DA[DA.n_c >= 80].sort_values('z_c', ascending=False).head(10)[ca].to_string(index=False))
    print('-- CLV medio en el CIEGO (apertura/cierre − 1) de las variantes con n ≥ 80, por mercado:')
    DA['merc'] = DA.familia.str.split(' · ').str[1]
    print(DA[DA.n_c >= 80].groupby('merc').clv_c.describe()[['count', 'mean', 'min', 'max']].to_string())
if len(sys.argv) > 3: DA.to_csv(sys.argv[3], index=False)
