"""Cricket T20: ¿el rocío nocturno da ventaja al que persigue más de lo que paga el mercado?
1) Tasas base (cricsheet, sin cuotas): % de victorias del que bate segundo por región con rocío (subcontinente, Golfo), franja
   (en ligas de franquicias: día con un solo partido o 2.º partido del día = noche; 1.º de un doble = tarde; el id de cricinfo
   sigue el orden del calendario), estación y rocío medido (NASA POWER: mínima − punto de rocío pequeña, humedad alta).
2) Con precio (Polymarket, ganador del partido): se apuesta al equipo que persigue con el precio justo antes del inicio
   (ya conocido el sorteo, que es ~30 min antes); coste = precio + 0,01 + 0,05·p(1−p). También se mira si el precio del que
   persigue sube entre −90 min (antes del sorteo) y el inicio.
Uso: python3 -I comite_cricket_rocio.py <t20.csv> [poly_fisico.jsonl.gz] [tiempo_fisico.json.gz]"""
import sys, os, re, json, gzip, unicodedata
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metodo import evaluar, cortes, informe
T20 = sys.argv[1]; POLY = sys.argv[2] if len(sys.argv) > 2 else None; TIEMPO = sys.argv[3] if len(sys.argv) > 3 else None
d = pd.read_csv(T20, dtype={'id': str})
d['idn'] = pd.to_numeric(d.id, errors='coerce')
d['ciu'] = d.ciudad.where(d.ciudad.notna(), d.sede.str.split(',').str[-1].str.strip())
FRANQ = ['Indian Premier League', 'Pakistan Super League', 'Bangladesh Premier League', 'International League T20', 'Lanka Premier League', 'SA20',
         'Big Bash League', "Women's Big Bash League", 'Caribbean Premier League', 'Major League Cricket', "Women's Premier League", 'Super Smash']
g = d[d.evento.isin(FRANQ)].copy()
g['n_dia'] = g.groupby(['evento', 'fecha']).idn.transform('size'); g['rk'] = g.groupby(['evento', 'fecha']).idn.rank()
d['franja'] = 'desconocida'
d.loc[g.index, 'franja'] = np.where((g.n_dia == 1) | (g.rk == g.n_dia), 'noche', 'tarde')
geo, T = {}, {}
if TIEMPO and os.path.exists(TIEMPO):
    J = json.load(gzip.open(TIEMPO, 'rt')); geo, T = J['geo'], J['tiempo']
ROCIO_PAIS = {'IN', 'PK', 'BD', 'LK', 'AE', 'OM', 'QA', 'NP'}
CIU_ROCIO = re.compile(r'Mumbai|Delhi|Kolkata|Chennai|Bangalore|Bengaluru|Hyderabad|Jaipur|Mohali|Chandigarh|Ahmedabad|Pune|Indore|Lucknow|Dharamsala|Guwahati|'
                       r'Visakhapatnam|Raipur|Ranchi|Nagpur|Cuttack|Rajkot|Kanpur|Thiruvananthapuram|Dhaka|Mirpur|Chattogram|Chittagong|Sylhet|Khulna|Colombo|'
                       r'Kandy|Pallekele|Hambantota|Dambulla|Karachi|Lahore|Rawalpindi|Multan|Dubai|Abu Dhabi|Sharjah|Al Amarat|Muscat|Doha|Kirtipur|Kathmandu', re.I)
d['pais'] = [geo.get(c, [None] * 3)[2] if c in geo else None for c in d.ciu]
d['rocio_reg'] = [int((p in ROCIO_PAIS) if p else bool(CIU_ROCIO.search(str(c)))) for p, c in zip(d.pais, d.ciu)]
d['mes'] = d.fecha.str[5:7].astype(int)
d['invierno'] = d.mes.isin([10, 11, 12, 1, 2, 3]).astype(int)
kk = lambda c: f'{round(geo[c][0] * 2) / 2},{round(geo[c][1] * 2) / 2}' if c in geo else None
w = [T.get(kk(c) or '', {}).get(f) for c, f in zip(d.ciu, d.fecha)]
d['tmin'] = [x[1] if x else np.nan for x in w]; d['dew'] = [x[2] if x else np.nan for x in w]; d['rh'] = [x[3] if x else np.nan for x in w]
d['spread'] = d.tmin - d.dew
ok = d.resultado.isna() & d.ganador.notna() & d.metodo.isna()
d['persigue_gana'] = (d.ganador == d.eq2).astype(int)
d['decidio_campo'] = ((d.decision == 'field')).astype(int)
B = d[ok].copy()
print('T20 con resultado normal', len(B), '· persigue gana', round(B.persigue_gana.mean(), 4), '· con tiempo', int(B.dew.notna().sum()))


def tasa(m, nombre):
    s = B[m]; n = len(s)
    if n < 30: return None
    p = s.persigue_gana.mean(); z = (p - 0.5) / np.sqrt(0.25 / n)
    resto = B[~m].persigue_gana.mean()
    return dict(condicion=nombre, n=n, persigue=round(p, 3), z_vs_50=round(z, 2), resto=round(resto, 3), dif=round(p - resto, 3))


R = []
noche, tarde = B.franja == 'noche', B.franja == 'tarde'
for nombre, m in [('todas', B.index == B.index), ('región con rocío', B.rocio_reg == 1), ('sin rocío', B.rocio_reg == 0),
                  ('franquicias noche', noche), ('franquicias tarde', tarde), ('noche + región rocío', noche & (B.rocio_reg == 1)),
                  ('tarde + región rocío', tarde & (B.rocio_reg == 1)), ('noche + sin rocío (BBL, CPL, SA20…)', noche & (B.rocio_reg == 0)),
                  ('IPL noche', noche & (B.evento == 'Indian Premier League')), ('IPL tarde', tarde & (B.evento == 'Indian Premier League')),
                  ('PSL noche', noche & (B.evento == 'Pakistan Super League')), ('BPL noche', noche & (B.evento == 'Bangladesh Premier League')),
                  ('ILT20 (EAU, invierno)', B.evento == 'International League T20'),
                  ('región rocío + invierno (oct-mar)', (B.rocio_reg == 1) & (B.invierno == 1)), ('región rocío + verano', (B.rocio_reg == 1) & (B.invierno == 0)),
                  ('rocío medido: mín − rocío ≤3 °C', B.spread <= 3), ('rocío medido: mín − rocío ≤3 °C + región', (B.spread <= 3) & (B.rocio_reg == 1)),
                  ('rocío medido + noche', (B.spread <= 3) & noche), ('humedad ≥75 % + noche', (B.rh >= 75) & noche),
                  ('seco: mín − rocío ≥8 °C + noche', (B.spread >= 8) & noche), ('el del sorteo eligió campo', B.decidio_campo == 1),
                  ('eligió campo + noche + región rocío', (B.decidio_campo == 1) & noche & (B.rocio_reg == 1)),
                  ('masculino', B.genero == 'male'), ('femenino', B.genero == 'female')]:
    r = tasa(m.values if hasattr(m, 'values') else m, nombre)
    if r: R.append(r)
print('\nTASAS BASE: % que gana el que bate segundo\n', pd.DataFrame(R).to_string(index=False))
print('\npor año (región rocío, noche):', B[noche & (B.rocio_reg == 1)].groupby(B.fecha.str[:4]).persigue_gana.agg(['size', 'mean']).round(3).T.to_string())
print('carreras 1.ª entrada (media) noche+rocío vs resto:', round(B[noche & (B.rocio_reg == 1)].r1.mean(), 1), round(B[~(noche & (B.rocio_reg == 1))].r1.mean(), 1))

if not POLY or not os.path.exists(POLY): sys.exit(0)
# ---------------------------------------------------------------- Polymarket
def norm(s): return re.sub(r'[^a-z ]+', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower())
STOP = set('the of and fc cc club team women w xi men cricket'.split())
def toks(s): return {t for t in norm(s).split() if t not in STOP and len(t) > 2}
ABR = {'rcb': 'royal challengers bangalore bengaluru', 'csk': 'chennai super kings', 'mi': 'mumbai indians', 'kkr': 'kolkata knight riders',
       'srh': 'sunrisers hyderabad', 'dc': 'delhi capitals', 'pbks': 'punjab kings', 'rr': 'rajasthan royals', 'gt': 'gujarat titans', 'lsg': 'lucknow super giants'}
def toks2(s):
    t = toks(s)
    for w in norm(s).split():
        if w in ABR: t |= toks(ABR[w])
    return t
porfecha = {}
for r in B.itertuples(): porfecha.setdefault(r.fecha, []).append(r)
filas = []; nev = nml = 0
for linea in gzip.open(POLY, 'rt'):
    e = json.loads(linea)
    if e['deporte'] != 'cricket': continue
    nev += 1
    ml = [m for m in e['mercados'] if m['tipo'] in ('moneyline', '') and len(m['lados']) == 2 and 'draw' not in ' '.join(m['lados']).lower()
          and not re.search(r'toss|over|under|\+|-\d|most|top|sixes|runs', str(m['pregunta']), re.I)]
    if not ml: continue
    m = max(ml, key=lambda x: x['volumen']); nml += 1
    ini = pd.Timestamp(e['inicio'], unit='s')
    cand = [r for dd in (-1, 0, 1) for r in porfecha.get((ini + pd.Timedelta(days=dd)).strftime('%Y-%m-%d'), [])]
    a, b = toks2(m['lados'][0]), toks2(m['lados'][1])
    best = None
    for r in cand:
        t1, t2 = toks2(r.eq1), toks2(r.eq2)
        s_dir = len(a & t1) + len(b & t2); s_inv = len(a & t2) + len(b & t1)
        if max(s_dir, s_inv) >= 2 and min(len(a & (t1 | t2)), len(b & (t1 | t2))) >= 1 and (best is None or max(s_dir, s_inv) > best[0]):
            best = (max(s_dir, s_inv), r, s_dir >= s_inv)
    if not best: continue
    _, r, directo = best
    # comprobación con el resultado: el lado 0 de Polymarket gana si final[0]==1
    gana0 = m['final'][0] > 0.5
    lado0_es_eq1 = directo
    ganador_es_eq1 = (r.ganador == r.eq1)
    coherente = (gana0 == (lado0_es_eq1 == ganador_es_eq1))
    S = np.array(m['serie'])
    def precio(t):
        x = S[S[:, 0] <= t]
        return x[-1, 1] if len(x) and t - x[-1, 0] <= 120 else np.nan
    p0_ini, p0_pre = precio(0), precio(-90)
    # lado 0 persigue si lado0 == eq2
    persigue0 = not lado0_es_eq1
    pc_ini = p0_ini if persigue0 else 1 - p0_ini
    pc_pre = p0_pre if persigue0 else 1 - p0_pre
    filas.append(dict(fecha=r.fecha, evento=r.evento, liga=e['liga'], franja=r.franja, rocio_reg=r.rocio_reg, spread=r.spread, rh=r.rh, invierno=r.invierno,
                      decidio_campo=r.decidio_campo, gana=r.persigue_gana, p_ini=pc_ini, p_pre=pc_pre, coherente=coherente, volumen=m['volumen']))
P = pd.DataFrame(filas)
print(f'\nPolymarket cricket: eventos {nev}, con mercado ganador {nml}, emparejados con cricsheet {len(P)}, coherentes con el resultado {int(P.coherente.sum()) if len(P) else 0}')
if P.empty: sys.exit(0)
P = P[P.coherente & P.p_ini.between(0.05, 0.95)].copy()
P['coste'] = P.p_ini + 0.01 + 0.05 * P.p_ini * (1 - P.p_ini); P['cuota'] = 1 / P.coste
print('n con precio al inicio', len(P), '· persigue gana', round(P.gana.mean(), 3), '· precio medio del que persigue', round(P.p_ini.mean(), 3),
      '· movimiento −90→0 del que persigue', round((P.p_ini - P.p_pre).mean(), 4), f'(n {int(P.p_pre.notna().sum())})')
print('por liga:', P.groupby('liga').agg(n=('gana', 'size'), gana=('gana', 'mean'), precio=('p_ini', 'mean')).round(3).sort_values('n').tail(12).to_string())
C1, C2 = cortes(P.fecha.values)
print('cortes', C1, C2)
V = [('persigue', 'todas', P.index == P.index), ('persigue', 'región rocío', P.rocio_reg == 1), ('persigue', 'noche', P.franja == 'noche'),
     ('persigue', 'noche + región rocío', (P.franja == 'noche') & (P.rocio_reg == 1)), ('persigue', 'región rocío + invierno', (P.rocio_reg == 1) & (P.invierno == 1)),
     ('persigue', 'rocío medido ≤3 °C', P.spread <= 3), ('persigue', 'rocío medido ≤3 °C + noche', (P.spread <= 3) & (P.franja == 'noche')),
     ('persigue', 'humedad ≥75 %', P.rh >= 75), ('persigue', 'eligió campo + región rocío', (P.decidio_campo == 1) & (P.rocio_reg == 1)),
     ('persigue', 'IPL', P.evento == 'Indian Premier League'), ('persigue', 'IPL noche', (P.evento == 'Indian Premier League') & (P.franja == 'noche')),
     ('persigue', 'no favorito (<0,45) + región rocío', (P.p_ini < 0.45) & (P.rocio_reg == 1)), ('persigue', 'favorito (≥0,55) + región rocío', (P.p_ini >= 0.55) & (P.rocio_reg == 1))]
out = []
for fam, var, m in V:
    s = P[m.fillna(False) if hasattr(m, 'fillna') else m]
    if len(s) < 40: continue
    for lado in ('persigue', 'defiende'):
        if lado == 'persigue': ga, cu = s.gana.values, s.cuota.values
        else:
            q = 1 - s.p_ini; ga, cu = 1 - s.gana.values, (1 / (q + 0.01 + 0.05 * q * (1 - q))).values
        out.append(dict(familia=fam, variante=f'{var} → {lado}', **evaluar(s.fecha.values, ga, cu, C1, C2)))
informe(out, 'CRICKET rocío con precio Polymarket')
