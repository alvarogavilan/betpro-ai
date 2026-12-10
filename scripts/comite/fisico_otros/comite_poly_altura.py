"""Altitud andina con precio Polymarket (Bolivia, Ecuador, Colombia, Perú, Libertadores, Sudamericana, eliminatorias CONMEBOL; Liga MX y
MLS de control): local en altura vs visitante de llano → local / empate / visitante y más/menos 2,5 (el balón vuela y el visitante se cansa).
Precio = último precio ≤ −60 min del inicio; coste = p + 0,01 + 0,05·p(1−p).
Uso: python3 -I comite_poly_altura.py <poly_fisico.jsonl.gz>"""
import sys, os, re, json, gzip, unicodedata
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sedes import ALTURA_ANDES, SEDES
from metodo import evaluar, cortes, informe
POLY = sys.argv[1]
NAC = {'bolivia': 3640, 'ecuador': 2850, 'colombia': 20, 'peru': 150, 'venezuela': 900, 'chile': 550, 'argentina': 25, 'brazil': 600, 'uruguay': 40, 'paraguay': 100}
MEX = {re.sub(r'[^a-z ]', ' ', k.lower()).strip(): v[2] for k, v in SEDES['MEX'].items()}
MEX.update({'toluca': 2660, 'pachuca': 2400, 'america': 2240, 'cruz azul': 2240, 'pumas': 2240, 'unam': 2240, 'puebla': 2135, 'queretaro': 1820, 'leon': 1815,
            'necaxa': 1880, 'san luis': 1860, 'guadalajara': 1560, 'chivas': 1560, 'atlas': 1560, 'monterrey': 540, 'tigres': 540, 'santos laguna': 1120,
            'tijuana': 20, 'mazatlan': 10, 'juarez': 1140})
MLS = {'colorado': 1600, 'real salt lake': 1350, 'salt lake': 1350}
def norm(s): return re.sub(r'[^a-z0-9 ]+', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).strip()
def altura(eq, liga):
    n = norm(eq)
    tablas = [NAC] if liga in ('con',) else ([MEX] if liga == 'mex' else [MLS] if liga == 'mls' else [ALTURA_ANDES])
    best = None
    for t in tablas:
        for k, v in t.items():
            if re.search(r'\b' + re.escape(k) + r'\b', n) and (best is None or len(k) > best[0]): best = (len(k), v)
    if best: return best[1]
    return {'mls': 100, 'bra': 500, 'arg': 50, 'chi1': 550}.get(liga, np.nan if liga in ('bol1', 'ecu1', 'col1', 'per1', 'mex', 'con') else 300)


filas = []
for linea in gzip.open(POLY, 'rt'):
    e = json.loads(linea)
    if e['deporte'] == 'cricket': continue
    tit = re.sub(r'\s*\(.*?\)\s*$', '', str(e['titulo']))
    if ' vs' not in tit: continue
    loc, vis = [x.strip() for x in re.split(r'\s+vs\.?\s+', tit, maxsplit=1)][:2] if re.search(r'\s+vs\.?\s+', tit) else (None, None)
    if not loc: continue
    def p60(m):
        S = np.array(m['serie']); x = S[S[:, 0] <= -60]
        return x[-1, 1] if len(x) and -60 - x[-1, 0] <= 360 else np.nan
    r = dict(fecha=pd.Timestamp(e['inicio'], unit='s').strftime('%Y-%m-%d'), liga=e['liga'], local=loc, visit=vis, alt_l=altura(loc, e['liga']), alt_v=altura(vis, e['liga']))
    for m in e['mercados']:
        q = norm(m['pregunta']); grp = norm(m.get('grupo') or '')
        if m['tipo'] in ('moneyline', 'child_moneyline', 'draw', ''):
            if 'draw' in q or 'draw' in grp or m['tipo'] == 'draw': k = 'E'
            elif norm(loc) and (norm(loc) in q or (grp and grp in norm(loc))): k = 'L'
            elif norm(vis) and (norm(vis) in q or (grp and grp in norm(vis))): k = 'V'
            else: continue
            if norm(m['lados'][0]) != 'yes': continue
            r['p' + k], r['g' + k] = p60(m), int(m['final'][0] > 0.5)
        elif m['tipo'] == 'totals' and m.get('linea') in (2.5, '2.5') and norm(m['lados'][0]) == 'over':
            r['pO'], r['gO'] = p60(m), int(m['final'][0] > 0.5)
    filas.append(r)
P = pd.DataFrame(filas)
print('eventos de fútbol', len(P), P.groupby('liga').size().to_dict())
for k in 'LEVO':
    if 'p' + k not in P: P['p' + k] = np.nan; P['g' + k] = np.nan
print('con precio local', int(P.pL.notna().sum()), '· empate', int(P.pE.notna().sum()), '· más 2,5', int(P.pO.notna().sum()))
print('comprobación local primero: gana local', round(P.gL.mean(), 3), 'gana visitante', round(P.gV.mean(), 3))
print('altura desconocida (local) por liga:', P[P.alt_l.isna()].groupby('liga').size().to_dict(), '· ejemplos', P[P.alt_l.isna()].local.value_counts().head(25).to_dict())
P['dalt'] = P.alt_l - P.alt_v
C1, C2 = cortes(P.fecha.values)
print('cortes', C1, C2)
base = []
V = []
andes = P.liga.isin(['bol1', 'ecu1', 'col1', 'per1', 'lib', 'sud', 'con'])
for u in (1500, 2000, 2500, 3000):
    V.append(('altura_andes', f'Andes+Conmebol local ≥{u} m más alto', andes & (P.dalt >= u)))
V.append(('altura_andes', 'local ≥2500 m vs visitante <1000 m (Andes+Conmebol)', andes & (P.alt_l >= 2500) & (P.alt_v < 1000)))
V.append(('altura_andes', 'Libertadores/Sudamericana local ≥2500 m', P.liga.isin(['lib', 'sud']) & (P.alt_l >= 2500)))
V.append(('altura_andes', 'Bolivia local ≥3500 m vs llano', (P.liga == 'bol1') & (P.alt_l >= 3500) & (P.alt_v < 1000)))
V.append(('altura_andes', 'Ecuador Quito vs costa', (P.liga == 'ecu1') & (P.alt_l >= 2500) & (P.alt_v < 500)))
V.append(('altura_andes', 'Colombia/Perú local ≥2500 vs <1000', P.liga.isin(['col1', 'per1']) & (P.alt_l >= 2500) & (P.alt_v < 1000)))
V.append(('altura_mex', 'Liga MX local ≥1500 m más alto', (P.liga == 'mex') & (P.dalt >= 1500)))
V.append(('altura_mex', 'Liga MX local ≥2000 m más alto', (P.liga == 'mex') & (P.dalt >= 2000)))
V.append(('altura_inv', 'Andes visitante de altura (≥2000 m) en el llano', andes & (P.dalt <= -2000)))
out = []
for fam, var, m in V:
    s = P[m.fillna(False)]
    if len(s) < 40: continue
    base.append(dict(variante=var, n=len(s), local=s.gL.mean(), impl_local=s.pL.mean(), empate=s.gE.mean(), impl_empate=s.pE.mean(), visit=s.gV.mean(), impl_visit=s.pV.mean(),
                     mas25=s.gO.mean(), impl_mas25=s.pO.mean()))
    for k, nom in (('L', 'local'), ('E', 'empate'), ('V', 'visitante'), ('O', 'más 2,5'), ('U', 'menos 2,5')):
        kk = 'O' if k == 'U' else k
        t = s[s['p' + kk].between(0.03, 0.97)]
        if len(t) < 40: continue
        p = t['p' + kk] if k != 'U' else 1 - t['pO']; g = t['g' + kk] if k != 'U' else 1 - t['gO']
        out.append(dict(familia=fam, variante=f'{var} → {nom}', **evaluar(t.fecha.values, g.values, (1 / (p + 0.01 + 0.05 * p * (1 - p))).values, C1, C2)))
with pd.option_context('display.width', 250, 'display.float_format', '{:.3f}'.format):
    print('\nTASAS BASE (real vs precio medio −60 min):\n', pd.DataFrame(base).to_string(index=False))
informe(out, 'ALTITUD con precio Polymarket')
