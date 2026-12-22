"""Tenis a fondo · circuito principal 2025-26 con ~21 casas (cuotas_atp_wta_2025_2026, CC BY 4.0): lo NO probado en tenis_nhl_fisico.
A1 Elo contra la APERTURA (a cuota de casa media en la apertura); A2 movimiento apertura→cierre, seguir o ir en contra al cierre;
A3 lucky loser, clasificado contra debutante, invitado, jugador local, semana previa a Grand Slam, zurdos no (ya hecho), baja/alta de nivel; al cierre y a la apertura.
Casa media = cuota justa / (1 + margen del partido). También se informa a la mejor cuota de cierre (optimista). Retiradas: cuentan como resultado oficial
(la mayoría de casas anulan si no se completa un set; se repite sin retiradas para ver que no cambia).
Uso: python3 -I casas.py <repo> <salida.txt> [ciego]"""
import sys, os, re, unicodedata, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import motor
from motor import *
from collections import defaultdict, Counter
BD = os.path.join(sys.argv[1], 'biblioteca_datos/tenis'); CIEGO = len(sys.argv) > 3; LOG = open(sys.argv[2], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
def z(s): return re.sub(r'[^a-z ]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).split()
kf = lambda s: (lambda p: ''.join(p[1:]) + '_' + p[0][:1] if len(p) > 1 else ''.join(p))(z(s))          # «Elina Svitolina»
kc = lambda s: (lambda p: ''.join(p[:-1]) + '_' + p[-1][:1] if len(p) > 1 else ''.join(p))(z(s))          # «Svitolina E.»
C = pd.read_parquet(f'{BD}/cuotas_atp_wta_2025_2026.parquet'); C['t'] = pd.to_datetime(C.start_time_utc, errors='coerce', utc=True); C = C.dropna(subset=['t', 'winner_open_prob', 'winner_close_prob', 'margin_pct'])
C['t'] = C.t.astype('datetime64[ns, UTC]').astype('int64') // 10**9; C = C.sort_values('t'); C['sx'] = C.fichero.astype(str).str.startswith('wta').map({True: 'F', False: 'M'})
P('partidos', len(C), 'formato nombres', Counter(bool(re.search(r' [A-Z]\.$', str(x))) for x in C.winner_name))
clave = lambda s: kc(s) if re.search(r' [A-Z][a-z]?\.(-?[A-Z]\.)*$', str(s).strip()) else kf(s)
tt = sorted(C.t); motor.C1, motor.C2 = tt[len(tt) // 2], tt[3 * len(tt) // 4]; P('cortes', time.strftime('%Y-%m-%d', time.gmtime(motor.C1)), time.strftime('%Y-%m-%d', time.gmtime(motor.C2)))
# Elo previo: Sackmann (todos los niveles) hasta 12 días antes + los propios partidos ya jugados
S = []
for f, sx in (('sackmann_atp_principal_1991_2026', 'M'), ('sackmann_atp_qual_challenger_2000_2026', 'M'), ('sackmann_wta_principal_1991_2026', 'F'), ('sackmann_wta_qual_itf_2010_2026', 'F')):
    d = pd.read_parquet(f'{BD}/{f}.parquet', columns=['tourney_date', 'winner_name', 'loser_name', 'surface', 'score', 'round']); d['f'] = pd.to_datetime(d.tourney_date, errors='coerce'); d = d[(d.f >= '2014-01-01')]
    ro = d['round'].astype(str).map({'Q1': 0, 'Q2': .5, 'Q3': 1, 'R128': 1.5, 'R64': 2, 'R32': 3, 'R16': 4, 'QF': 5, 'SF': 6, 'F': 7}).fillna(3)
    S += [(a + b * 86400, sx, kf(w), kf(l), str(s).lower()) for a, b, w, l, s, sc in zip(d.f.astype('datetime64[ns]').astype('int64') // 10**9, ro, d.winner_name, d.loser_name, d.surface, d.score) if 'W/O' not in str(sc)]
S.sort(); EL = {}; NJ = Counter(); ES = {}; NS = Counter()
def sube(sx, w, l, su):
    for D, N, a, b in ((EL, NJ, (sx, w), (sx, l)), (ES, NS, (sx, su, w), (sx, su, l))):
        x, y = D.get(a, 1500.), D.get(b, 1500.); p = 1 / (1 + 10 ** ((y - x) / 400)); D[a] = x + 250 / (N[a] + 5) ** .4 * (1 - p); D[b] = y - 250 / (N[b] + 5) ** .4 * (1 - p); N[a] += 1; N[b] += 1
B = Libro(); BM = Libro(); i = 0; pend = []; chk = Counter(); hist = defaultdict(list); SL = [T(x) for x in ('2025-01-12', '2025-05-25', '2025-06-30', '2025-08-25', '2026-01-18', '2026-05-24', '2026-06-29', '2026-08-31')]
MET = []
for r in C.itertuples():
    w, l = clave(r.winner_name), clave(r.loser_name); su = str(r.surface).lower()
    while i < len(S) and S[i][0] < r.t - 12 * 86400: sube(*S[i][1:]); i += 1
    while pend and pend[0][0] < r.t: sube(*pend.pop(0)[1:])
    # los partidos propios solo suman si Sackmann (hasta jun-2026) no los trae ya: se añaden desde junio de 2026
    if r.t > T('2026-06-01'): pend.append((r.t + 4 * 3600, r.sx, w, l, su))
    a, b = (r.sx, w), (r.sx, l); M = 1 + r.margin_pct / 100; po, pc = r.winner_open_prob, r.winner_close_prob
    if not (.03 < po < .97 and .03 < pc < .97): continue
    ret = 'RET' in str(r.score) or 'W/O' in str(r.score) or 'DEF' in str(r.score); chk['ret'] += ret; k = r.match_id
    J = [dict(gana=1., po=po, pc=pc, best=r.winner_best_close_odds, k=a, ent=r.winner_entry, seed=r.winner_seed, pais=r.winner_country), dict(gana=0., po=1 - po, pc=1 - pc, best=r.loser_best_close_odds, k=b, ent=r.loser_entry, seed=r.loser_seed, pais=r.loser_country)]
    gr = 'ATP' if r.sx == 'M' else 'WTA'
    def pon(fam, v, x, cual):
        p = x['p' + cual]; B.pon(fam, v, r.t, k, p, x['gana'], p * M); B.pon(fam, v + f' [{gr}]', r.t, k, p, x['gana'], p * M)
        if cual == 'c' and x['best'] and x['best'] == x['best']: (BM.pon(fam, v, r.t, k, p, x['gana'], 1 / x['best']), BM.pon(fam, v + ' · mejor cuota con tope 2 % sobre la justa', r.t, k, p, x['gana'], max(1 / x['best'], p / 1.02)), BM.pon(fam, v + ' · cuota justa −2 % (≈ intercambio con comisión)', r.t, k, p, x['gana'], p * 1.02))
    ok = NJ[a] >= 15 and NJ[b] >= 15; chk['con Elo'] += ok
    if ok:
        e = (EL[a] - EL[b]) / 400; s_ = (ES.get((r.sx, su, w), 1500) - ES.get((r.sx, su, l), 1500)) / 400; pe = 1 / (1 + 10 ** (-(.5 * e + .5 * s_)))
        MET.append((pe, po, pc))
        for x, q in ((J[0], pe), (J[1], 1 - pe)):
            for u in (.03, .06, .10, .15):
                if q - x['po'] >= u: pon('A1 Elo contra la apertura', f'Elo − apertura ≥{u:.2f} → apertura', x, 'o'); pon('A1 Elo contra la apertura', f'Elo − apertura ≥{u:.2f} → cierre', x, 'c')
    for x, y in ((J[0], J[1]), (J[1], J[0])):
        d = x['pc'] - x['po']
        gx = 'favorito' if x['pc'] >= .5 else 'no favorito'
        for u in (.02, .04, .07):
            if d >= u: pon('A2 movimiento apertura→cierre', f'sube ≥{u:.2f} → seguir', x, 'c'); pon('A2 movimiento apertura→cierre', f'sube ≥{u:.2f} → en contra', y, 'c'); pon('A2 movimiento apertura→cierre', f'sube ≥{u:.2f} ({gx}) → seguir', x, 'c')
        pre = any(0 < s - r.t < 7 * 86400 for s in SL) and str(r.tourney_level) != 'G'; fav = x['pc'] >= .5
        hx = [h for h in hist[x['k']] if r.t - h[0] < 15 * 86400]; hy = [h for h in hist[y['k']] if r.t - h[0] < 15 * 86400]
        for v, cond in (('lucky loser', x['ent'] == 'LL' and y['ent'] != 'LL'), ('clasificado contra no clasificado en 1.ª ronda', x['ent'] == 'Q' and y['ent'] != 'Q' and str(r.round) in ('R128', 'R64', 'R32')), ('invitado (WC)', x['ent'] == 'WC' and y['ent'] != 'WC'),
                        ('semana previa a Grand Slam: favorito', pre and fav), ('semana previa a Grand Slam: cabeza de serie contra no cabeza', pre and bool(x['seed'] and x['seed'] == x['seed']) and not (y['seed'] and y['seed'] == y['seed'])),
                        ('ya jugó en el torneo contra debutante', any(h[1] == r.tourney_id for h in hx) and not any(h[1] == r.tourney_id for h in hy))):
            if cond:
                for c_ in 'co': pon('A3 estructura del cuadro', v + ' → a favor (' + ('cierre' if c_ == 'c' else 'apertura') + ')', x, c_); pon('A3 estructura del cuadro', v + ' → en contra (' + ('cierre' if c_ == 'c' else 'apertura') + ')', y, c_)
    for x in J: hist[x['k']].append((r.t, r.tourney_id))
if MET:
    f = lambda j: -np.mean([math.log(m[j]) for m in MET]); P(f'log-pérdida n {len(MET)}: Elo {f(0):.4f} · apertura {f(1):.4f} · cierre {f(2):.4f}'); P('corr(Elo−apertura, cierre−apertura)', round(float(np.corrcoef([m[0] - m[1] for m in MET], [m[2] - m[1] for m in MET])[0, 1]), 3))
P(dict(chk)); P('\n##### A cuota de casa media'); r1 = B.examen(P, nmin=(80, 40, 40), ver_ciego='todo' if CIEGO else False); P('\n##### A la mejor cuota de cierre (optimista)'); BM.examen(P, nmin=(80, 40, 40), ver_ciego='todo' if CIEGO else False)
pickle.dump(r1, open(sys.argv[2] + '.pkl', 'wb'))
