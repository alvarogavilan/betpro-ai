"""3c) Libro real de Polymarket (cada 15 min) frente a Smarkets (bolsa como Betfair; fotos de 26 h a 80 min antes), 11-21/12/2026.
La foto de Smarkets lleva la hora de INICIO del barrido y las cuotas se leen al final (hasta ~90 min después): usar Polymarket a la hora de
inicio es prudente (Polymarket es siempre anterior a la cuota). Uso: smarkets.py <dir_datos> <dir_libro> <salida.parquet>"""
import sys, os, glob, gzip, json, re, math, datetime as dt, numpy as np, polars as pl
from array import array
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import mercados
D, LIB, SAL = sys.argv[1:4]
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'nombres.py')).read())
MT = ['moneyline', 'totals', 'both_teams_to_score', 'soccer_exact_score', 'tennis_match_totals', 'tennis_first_set_winner', 'tennis_set_winner', 'first_half_totals', 'soccer_halftime_result']
M = mercados(D).filter((pl.col('gi') > 1796860800) & pl.col('mt').is_in(MT))
info = {r['mid']: r for r in M.select('mid', 'kid', 'dep', 'mt', 'l', 'q', 'g', 't', 's0', 's1', 'r0', 'gi', 'L0', 'eq1').rows(named=True)}
print('mercados de Polymarket con resultado en la ventana', len(info), flush=True)
S = {}
for f in sorted(glob.glob(f'{LIB}/libro_*.jsonl.gz')):
    t = 0
    for l in gzip.open(f, 'rt'):
        if l.startswith('["P"'):
            i = l.index('"', 6); m = int(l[6:i])
            if m in info:
                x = json.loads(l); S.setdefault(m, (array('l'), array('f'), array('f'))); s = S[m]; s[0].append(t); s[1].append(-1 if x[2] is None else x[2]); s[2].append(-1 if x[4] is None else x[4])
        elif l.startswith('{"tipo":"barrido"') and '"poly"' in l[:80]: t = json.loads(l)['t']
    print(os.path.basename(f), len(S), flush=True)
S = {k: tuple(np.array(a) for a in v) for k, v in S.items()}


def poly(m, t):
    s = S.get(m)
    if s is None: return None
    i = np.searchsorted(s[0], t, side='right') - 1
    if i < 0 or s[1][i] <= 0 or s[2][i] <= 0: return None
    return float(s[1][i]), float(s[2][i]), int(t - s[0][i])


# partidos por hora
par = {}
for r in info.values():
    p = par.setdefault(r['kid'], dict(gi=r['gi'], dep=r['dep'], n=None, m=[])); p['m'].append(r)
    if r['mt'] == 'moneyline':
        if r['L0'] == 'eq1_si': p.setdefault('a', nor(r['g'] or ''))
        elif r['L0'] == 'eq2_si': p.setdefault('b', nor(r['g'] or ''))
        elif r['L0'] == 'eqA': p['a'], p['b'] = nor(r['s0']), nor(r['s1'])
ph = {}
for k, p in par.items():
    if p.get('a') and p.get('b'): ph.setdefault(p['gi'] // 3600, []).append(p)
DEP = {'football_match': ('futbol', 'futbol?'), 'basketball_match': ('nba', 'ncaab', 'ncaaw', 'basket', 'wnba', 'futbol?'), 'tennis_match': ('tenis',), 'ice_hockey_match': ('nhl', 'hockey_otros'), 'american_football_match': ('nfl', 'ncaaf'),
       'cricket_match': ('criquet',), 'darts_match': ('otros', 'futbol?'), 'csgo_match': ('esports',), 'league_of_legends_match': ('esports',), 'dota_2_match': ('esports',), 'valorant_match': ('esports',), 'mma_match': ('ufc',), 'boxing_match': ('ufc',), 'volleyball_match': ('otros', 'futbol?'), 'handball_match': ('otros', 'futbol?'), 'rugby_union_match': ('otros',)}
cache = {}


def casar(ev):
    if ev['ev'] in cache: return cache[ev['ev']]
    ts = int(dt.datetime.fromisoformat(ev['inicio'].replace('Z', '+00:00')).timestamp()); x = re.split(r' vs | at ', ev['nombre']); r = None
    if len(x) == 2:
        a, b = nor(x[0]), nor(x[1]); best = 1.25
        for h in range(ts // 3600 - 2, ts // 3600 + 3):
            for p in ph.get(h, []):
                if p['dep'] not in DEP.get(ev['dep'], ()) or abs(p['gi'] - ts) > 5400: continue
                for inv in (0, 1):
                    u, v = (p['b'], p['a']) if inv else (p['a'], p['b']); s1, s2 = max(sim(a, u), sim(u, a)), max(sim(b, v), sim(v, b))
                    if min(s1, s2) >= 0.45 and s1 + s2 > best: best = s1 + s2; r = (p, inv, x)
    cache[ev['ev']] = r; return r


def eq(p, m, cn, nm, inv, x):
    """mercado y lado de Polymarket que equivale al contrato (mid, lado) o None"""
    c = nor(cn); quien = None
    if c == 'draw': quien = 'X'
    else:
        s1, s2 = max(sim(c, nor(x[0])), sim(nor(x[0]), c)), max(sim(c, nor(x[1])), sim(nor(x[1]), c))
        if abs(s1 - s2) > 0.2: quien = 'A' if (s1 > s2) != bool(inv) else 'B'
    if nm in ('Full-time result', 'Match winner', 'Winner') or nm.startswith('Winner (including overtime'):
        for r in p['m']:
            if r['mt'] != 'moneyline': continue
            if r['L0'] == 'empate_si' and quien == 'X' or r['L0'] == 'eq1_si' and quien == 'A' or r['L0'] == 'eq2_si' and quien == 'B': return r, 0
            if r['L0'] == 'eqA' and quien in ('A', 'B'): return r, 0 if quien == 'A' else 1
    z = re.fullmatch(r'Over/under (\d+\.5)( points| goals)?', nm)
    if z:
        for r in p['m']:
            if r['mt'] in ('totals', 'tennis_match_totals') and r['l'] is not None and abs(r['l'] - float(z.group(1))) < .01 and r['L0'] == 'mas': return r, 0 if cn.startswith('Over') else 1
    if nm == 'Both teams to score':
        for r in p['m']:
            if r['mt'] == 'both_teams_to_score': return r, 0 if cn == 'Yes' else 1
    if nm == 'Set 1 winner' and quien:
        for r in p['m']:
            if r['mt'] == 'tennis_first_set_winner' and r['L0'] == 'eqA': return r, 0 if quien == 'A' else 1
    if nm == 'Correct score' and p['dep'] == 'futbol' and re.fullmatch(r'\d+ - \d+', cn):
        a, b = cn.split(' - '); a, b = (b, a) if inv else (a, b)
        for r in p['m']:
            if r['mt'] == 'soccer_exact_score' and re.search(rf' {a} ?- ?{b} ', r['q'] or ''): return r, 0
    return None


EST = {}; filas = []; tipos = {}
def volcar(t):
    for cid, (r, la, nm, dep, ini, back, lay, vb, ev) in EST.items():
        fal = (ini - t) / 60
        if not 60 <= fal <= 1560 or not back: continue
        x = poly(r['mid'], t)
        if x is None: continue
        b, a = (x[0], x[1]) if la == 0 else (1 - x[1], 1 - x[0]); filas.append((cid, r['kid'], r['mid'], la, dep, nm if not nm.startswith('Over/under') else 'Total', t, fal, back, lay or 0.0, vb or 0.0, b, a, x[2] / 60, r['r0'] if la == 0 else 1 - r['r0']))
for f in sorted(glob.glob(f'{LIB}/smk_*.jsonl.gz')):
    tb = None; eq_c = {}
    for l in gzip.open(f, 'rt'):
        d = json.loads(l)
        if d.get('tipo'):
            if tb: volcar(tb)
            tb = int(dt.datetime.fromisoformat(d['t'].replace('Z', '+00:00')).timestamp()); continue
        c = casar(d); tipos.setdefault(d['dep'], set()).add((d['ev'], c is not None))
        if not c: continue
        p, inv, x = c; ini = int(dt.datetime.fromisoformat(d['inicio'].replace('Z', '+00:00')).timestamp())
        for m in d['merc']:
            for k in m['c']:
                if k['id'] not in EST:
                    e = eq(p, m, k['n'], m['n'], inv, x)
                    if e is None: continue
                    EST[k['id']] = (e[0], e[1], m['n'], d['dep'], ini, k['back'], k['lay'], k.get('vb'), d['ev'])
                else: EST[k['id']] = EST[k['id']][:5] + (k['back'], k['lay'], k.get('vb'), d['ev'])
    if tb: volcar(tb)
    EST = {k: v for k, v in EST.items() if v[4] > tb}
    print(os.path.basename(f), 'filas', len(filas), flush=True)
print('eventos Smarkets casados:', {k: f'{sum(b for _, b in v)}/{len(v)}' for k, v in tipos.items()})
pl.DataFrame(filas, schema=['cid', 'kid', 'mid', 'la', 'dep', 'mer', 't', 'faltan', 'back', 'lay', 'vb', 'pb', 'pa', 'edad', 'res'], orient='row', infer_schema_length=None).write_parquet(SAL)
