"""Eliminatorias a doble partido y partidos con prórroga posible: ¿descuenta el precio la NECESIDAD de la vuelta?

Uso: python3 -I eliminatorias.py <elim_espn.jsonl.gz> <salida.txt>
Datos: API pública de ESPN (release «eliminatorias»): UEFA (Champions con previas, Europa, Conference y previas),
copas nacionales, Libertadores/Sudamericana, Concachampions, Copa de Brasil y playoffs de liga (ida/vuelta) 2017-26.
Cuotas: endpoint core de ESPN, casas con precio PREVIO (Bet365 EE. UU. «1001», ESPN BET, DraftKings, Caesars…); se
descartan el proveedor «2000 Bet 365» (foto en directo/final: 1,01 / 201) y los «Live». El campo raíz de ESPN BET y
DraftKings es el cierre (coincide con su bloque «close»). 1X2, total (línea y precios) y hándicap asiático, a 90'.
Marcador a 90': si el partido acabó en prórroga/penaltis se rehace con los minutos de los goles (≤ 90'+añadido).
Protocolo: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha; aprobada = ROI > 0 y z > 1 en ENTRENO y ELEGIR, y
ROI > 0, z > 1,65 y n ≥ 60 en CIEGO.
"""
import gzip
import json
import os
import re
import sys
from collections import Counter, defaultdict

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comun  # noqa: E402

SRC, SAL = sys.argv[1], sys.argv[2]
OUT = open(SAL, 'w')


def P(*a):
    s = ' '.join(str(x) for x in a); print(s, flush=True); OUT.write(s + '\n')


PRIO = ['1001', '58', '100', '45', '40', '28', '38', '52', '57', '50', '36', '41', '55']


def dec(ml):
    try:
        ml = float(ml)
    except (TypeError, ValueError):
        return np.nan
    if ml >= 100:
        return 1 + ml / 100
    if ml <= -100:
        return 1 + 100 / -ml
    return np.nan


def precio(odds):
    """Primer proveedor previo con 1X2 coherente (margen 0-15 %). Devuelve dict de cuotas decimales y líneas."""
    por = {}
    for it in odds or []:
        pv = it.get('provider') or {}
        if 'live' in (pv.get('name') or '').lower():
            continue
        por[str(pv.get('id'))] = it
    for pid in PRIO:
        it = por.get(pid)
        if not it:
            continue
        h = dec((it.get('homeTeamOdds') or {}).get('moneyLine')); a = dec((it.get('awayTeamOdds') or {}).get('moneyLine'))
        d = dec((it.get('drawOdds') or {}).get('moneyLine'))
        if np.isnan(h) or np.isnan(a) or np.isnan(d):
            continue
        mg = 1 / h + 1 / a + 1 / d
        if not (1.0 < mg < 1.15) or min(h, a) < 1.04:
            continue
        r = {'prov': pid, 'H': h, 'D': d, 'A': a, 'tl': np.nan, 'O': np.nan, 'U': np.nan, 'sl': np.nan, 'AHH': np.nan, 'AHA': np.nan}
        try:
            tl = float(it.get('overUnder')); o, u = dec(it.get('overOdds')), dec(it.get('underOdds'))
            if 0.5 <= tl <= 6.5 and 1.0 < 1 / o + 1 / u < 1.15:
                r.update(tl=tl, O=o, U=u)
        except (TypeError, ValueError):
            pass
        try:
            sl = float(it.get('spread'))  # línea del local (negativa = da goles)
            sh, sa = dec((it.get('homeTeamOdds') or {}).get('spreadOdds')), dec((it.get('awayTeamOdds') or {}).get('spreadOdds'))
            if abs(sl) <= 3.5 and 1.0 < 1 / sh + 1 / sa < 1.15:
                r.update(sl=sl, AHH=sh, AHA=sa)
        except (TypeError, ValueError):
            pass
        return r
    return None


def minuto(s):
    m = re.match(r"\s*(\d+)'?", s or '')
    return int(m.group(1)) if m else None


def a90(f):
    """Marcador a 90 minutos."""
    gh, ga = int(f['h']['g']), int(f['a']['g'])
    if f['estado'] not in ('STATUS_FINAL_AET', 'STATUS_FINAL_PEN', 'STATUS_FINAL_AGT'):
        return gh, ga, False
    hh = aa = 0; ok = True
    for g in f.get('goles') or []:
        if g.get('so'):
            continue
        mi = minuto(g.get('min'))
        if mi is None:
            ok = False; continue
        if mi <= 90:
            if g.get('eq') == f['h']['id']:
                hh += 1
            elif g.get('eq') == f['a']['id']:
                aa += 1
    if not ok or hh > gh or aa > ga:
        return None  # la comprobación de que a 90' la eliminatoria iba igualada se hace tras emparejar
    return hh, aa, True


filas = []
for l in gzip.open(SRC, 'rt'):
    f = json.loads(l)
    try:
        int(f['h']['g']); int(f['a']['g'])
    except (TypeError, ValueError, KeyError):
        continue
    filas.append(f)
P(f'Partidos ESPN: {len(filas)} · por competición: {dict(Counter(f["slug"] for f in filas).most_common())}')
provs = Counter()
for f in filas:
    for it in f.get('odds') or []:
        provs[((it.get('provider') or {}).get('id'), (it.get('provider') or {}).get('name'))] += 1
P(f'Proveedores de cuotas: {provs.most_common(25)}')


def leg(f):
    t = ' '.join(f['notas']).lower()
    if '1st leg' in t or 'first leg' in t:
        return 1
    if '2nd leg' in t or 'second leg' in t:
        return 2
    return 0


UEFA = {'uefa.champions', 'uefa.champions_qual', 'uefa.europa', 'uefa.europa_qual', 'uefa.europa.conf', 'uefa.europa.conf_qual'}
GRUPOS = UEFA | {'conmebol.libertadores', 'conmebol.sudamericana', 'concacaf.champions'}
COPAS_KO = {'eng.fa', 'eng.league_cup', 'esp.copa_del_rey', 'ger.dfb_pokal', 'ita.coppa_italia', 'fra.coupe_de_france', 'ned.cup',
            'por.taca.portugal', 'por.liga_cup', 'sco.tennents', 'sco.cis', 'bel.cup', 'tur.cup', 'gre.cup', 'bra.copa_do_brazil'}
B = []  # una fila por partido con precio
sin90 = 0
for f in filas:
    r90 = a90(f)
    if r90 is None:
        sin90 += 1; continue
    p = precio(f.get('odds'))
    B.append(dict(f=f, leg=leg(f), g=r90, pr=p, fecha=f['fecha'][:10]))
P(f'Sin marcador a 90 fiable (prórroga sin minutos): {sin90}; con precio previo: {sum(b["pr"] is not None for b in B)} de {len(B)}')
P(f'  proveedor elegido: {Counter(b["pr"]["prov"] for b in B if b["pr"]).most_common()}')
P(f'  por año con precio: {sorted(Counter(b["fecha"][:4] for b in B if b["pr"]).items())}')

# emparejar idas y vueltas
idx = defaultdict(list)
for b in B:
    f = b['f']
    idx[frozenset((f['h']['id'], f['a']['id']))].append(b)
pares = 0
for k, lst in idx.items():
    lst.sort(key=lambda b: b['fecha'])
    for i, b in enumerate(lst):
        if b['leg'] != 2:
            continue
        f = b['f']
        prev = [x for x in lst[:i] if x['f']['h']['id'] == f['a']['id'] and x['leg'] in (1, 0)
                and 2 <= (np.datetime64(b['fecha']) - np.datetime64(x['fecha'])).astype(int) <= 60]
        if not prev:
            continue
        ida = prev[-1]
        # d = ventaja global del LOCAL de la vuelta tras la ida (en la ida era visitante)
        b['d'] = int(ida['f']['a']['g']) - int(ida['f']['h']['g'])
        b['ida'] = (int(ida['f']['h']['g']), int(ida['f']['a']['g']))
        b['gv_ida'] = int(ida['f']['h']['g'])  # goles fuera del visitante de la vuelta (marcó en casa en la ida)
        ida['es_ida'] = True
        pares += 1
        if b['g'][2] and (b['g'][0] - b['g'][1]) != -b['d']:
            b['malo'] = True  # prórroga pero a 90' la global no iba igualada (regla de goles fuera u error): fuera
P(f'Vueltas emparejadas con su ida: {pares}; con precio: {sum(1 for b in B if "d" in b and b["pr"])}')


def pago(b, apuesta):
    p, (gh, ga) = b['pr'], b['g'][:2]
    if p is None:
        return np.nan
    res = np.sign(gh - ga)
    if apuesta in ('H', 'D', 'A'):
        o = p[apuesta]; gana = {'H': res > 0, 'D': res == 0, 'A': res < 0}[apuesta]
        return o - 1 if gana else -1.0
    if apuesta in ('O', 'U'):
        if np.isnan(p['tl']):
            return np.nan
        m = (gh + ga - p['tl']) * (1 if apuesta == 'O' else -1)
        return ah1(m, p[apuesta])
    if apuesta in ('AHH', 'AHA'):
        if np.isnan(p['sl']):
            return np.nan
        m = (gh - ga + p['sl']) if apuesta == 'AHH' else (ga - gh - p['sl'])
        return ah1(m, p[apuesta])


def ah1(m, o):
    """m = margen ya sumada la línea; líneas de cuarto = media de las dos mitades."""
    def half(x):
        return o - 1 if x > 1e-9 else (0.0 if abs(x) < 1e-9 else -1.0)
    if abs((m * 4) % 2 - 1) < 1e-6:
        return (half(m - 0.25) + half(m + 0.25)) / 2
    return half(m)


NB = {'O': 'más', 'U': 'menos', 'D': 'empate', 'H': 'local 1X2', 'A': 'visitante 1X2', 'AHH': 'local AH', 'AHA': 'visitante AH'}


def var(fam, nom, sel, bets=('O', 'U', 'D', 'H', 'A', 'AHH', 'AHA')):
    for ap in bets:
        x = [pago(b, ap) for b in sel]
        comun.evalua(fam, f'{nom} → {NB[ap]}', [b['fecha'] for b in sel], x, nmin=40)


def var_eq(fam, nom, sel_lado, bets=('fav', 'favAH', 'con', 'conAH')):
    """sel_lado: lista de (b, 'H'/'A') = equipo foco. a favor / en contra (1X2 y AH)."""
    nb = {'fav': 'a favor 1X2', 'favAH': 'a favor AH', 'con': 'en contra 1X2', 'conAH': 'en contra AH'}
    for ap in bets:
        x = []
        for b, lado in sel_lado:
            otro = 'A' if lado == 'H' else 'H'
            k = {'fav': lado, 'con': otro, 'favAH': 'AH' + lado, 'conAH': 'AH' + otro}[ap]
            x.append(pago(b, k))
        comun.evalua(fam, f'{nom} → {nb[ap]}', [b['fecha'] for b, _ in sel_lado], x, nmin=40)


malos = sum(1 for b in B if b.get('malo')) + sum(1 for b in B if b['leg'] == 0 and b['g'][2] and b['g'][0] != b['g'][1])
P(f'Prórrogas con marcador a 90\' incoherente (se excluyen): {malos}')
B = [b for b in B if not b.get('malo') and not (b['leg'] == 0 and b['g'][2] and b['g'][0] != b['g'][1])]
V = [b for b in B if 'd' in b and b['pr']]
I_ = [b for b in B if b.get('es_ida') and b['pr']]
KO1 = [b for b in B if b['leg'] == 0 and b['f']['slug'] in COPAS_KO and not b['f'].get('neutral') and b['pr']]
FIN = [b for b in B if b['leg'] == 0 and b['f']['slug'] not in COPAS_KO and b['pr'] and any(
    k in ' '.join(b['f']['notas']).lower() for k in ('final', 'playoff', 'play-off', 'semifinal'))]
P(f'Muestras con precio: vueltas {len(V)} · idas {len(I_)} · copas a partido único (sede no neutral) {len(KO1)} · finales/playoffs a partido único {len(FIN)}')

# Efecto descriptivo (sin precio): goles por partido según la ida
P('\nDescriptivo de las vueltas (todas, con y sin precio): goles a 90\' y % empates según la ventaja de la ida')
todas_v = [b for b in B if 'd' in b]
P('   (la vuelta a 90\' incluye las que acabaron en prórroga, con su marcador a 90\')')
for nom, cond in (('|d| = 0', lambda d: d == 0), ('|d| = 1', lambda d: abs(d) == 1), ('|d| = 2', lambda d: abs(d) == 2), ('|d| ≥ 3', lambda d: abs(d) >= 3)):
    s = [b for b in todas_v if cond(b['d'])]
    if s:
        g = np.array([sum(b['g'][:2]) for b in s]); e = np.array([b['g'][0] == b['g'][1] for b in s])
        lin = np.array([b['pr']['tl'] for b in s if b['pr'] and not np.isnan(b['pr']['tl'])])
        P(f'   {nom:8s} n {len(s):5d} · goles {g.mean():.2f} · empate {100 * e.mean():.1f} % · línea media de total {lin.mean() if len(lin) else float("nan"):.2f}')

# ── Familias ──
f = 'E1 Vuelta: el que va perdiendo por 2+ necesita goles'
for k in (2, 3):
    s = [b for b in V if abs(b['d']) >= k]
    var(f, f'vuelta con diferencia ≥{k} en la ida', s, bets=('O', 'U', 'D'))
    var_eq(f, f'vuelta, va perdiendo por ≥{k} (foco)', [(b, 'H' if b['d'] < 0 else 'A') for b in s])
s = [b for b in V if b['d'] <= -2]
var(f, 'vuelta, el LOCAL va perdiendo por ≥2', s, bets=('O', 'U', 'D', 'AHH', 'AHA'))
s = [b for b in V if b['d'] >= 2]
var(f, 'vuelta, el VISITANTE va perdiendo por ≥2', s, bets=('O', 'U', 'D', 'AHH', 'AHA'))

f = 'E2 Vuelta igualada (prórroga posible)'
s = [b for b in V if b['d'] == 0]
var(f, 'vuelta tras empate en la ida', s, bets=('O', 'U', 'D', 'H', 'AHH', 'AHA'))
s = [b for b in V if b['ida'] == (0, 0)]
var(f, 'vuelta tras 0-0 en la ida', s, bets=('O', 'U', 'D', 'H'))
s = [b for b in V if abs(b['d']) == 1]
var(f, 'vuelta con diferencia de 1', s, bets=('O', 'U', 'D'))
var_eq(f, 'vuelta, va perdiendo por 1 (foco)', [(b, 'H' if b['d'] < 0 else 'A') for b in s])
s = [b for b in V if b['d'] == 0 or abs(b['d']) == 1]
var(f, 'vuelta con diferencia ≤1', s, bets=('D', 'U'))

f = 'E3 Vuelta: el favorito del precio ya va ganando'
s = [(b, 'H' if b['pr']['H'] < b['pr']['A'] else 'A') for b in V]
s2 = [(b, l) for b, l in s if (b['d'] if l == 'H' else -b['d']) >= 2]
var_eq(f, 'favorito de la vuelta que ya gana por ≥2 (foco)', s2)
var(f, 'favorito de la vuelta que ya gana por ≥2', [b for b, _ in s2], bets=('O', 'U', 'D'))
s3 = [(b, l) for b, l in s if (b['d'] if l == 'H' else -b['d']) <= -1]
var_eq(f, 'favorito de la vuelta que va perdiendo (foco)', s3)
var(f, 'favorito de la vuelta que va perdiendo', [b for b, _ in s3], bets=('O', 'U', 'D'))

f = 'E4 Ida'
var(f, 'partido de ida (todos)', I_, bets=('O', 'U', 'D', 'H', 'A'))
s = [b for b in I_ if b['pr']['A'] < b['pr']['H']]
var(f, 'ida con el favorito fuera', s, bets=('O', 'U', 'D', 'H', 'AHH', 'AHA'))

f = 'E5 Partido único con prórroga posible'
var(f, 'copa nacional a partido único (sede de uno)', KO1, bets=('O', 'U', 'D', 'H', 'A', 'AHH', 'AHA'))
s = [b for b in KO1 if max(b['pr']['H'], b['pr']['A']) < 3.6]
var(f, 'copa a partido único, igualado (cuotas <3,6)', s, bets=('D', 'U', 'O'))
var(f, 'final/playoff a partido único', FIN, bets=('D', 'U', 'O'))

f = 'E6 Solo UEFA (repeticiones de E1/E2 en la competición más líquida)'
VU = [b for b in V if b['f']['slug'] in UEFA]
s = [b for b in VU if abs(b['d']) >= 2]
var(f, 'UEFA vuelta con diferencia ≥2', s, bets=('O', 'U', 'D'))
var_eq(f, 'UEFA vuelta, va perdiendo por ≥2 (foco)', [(b, 'H' if b['d'] < 0 else 'A') for b in s])
s = [b for b in VU if b['d'] == 0]
var(f, 'UEFA vuelta tras empate en la ida', s, bets=('O', 'U', 'D'))

N, E, A = comun.informe(P, 'Eliminatorias')
json.dump({'N': int(N), 'E': int(E), 'A': int(A)}, open(SAL.replace('.txt', '.json'), 'w'))
