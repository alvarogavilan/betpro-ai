"""Tabla NCAAB masculino: calendario y marcadores ESPN 2007-27 + línea de cierre (SBR 2007-21, ESPN core 2017-27 con cuota real).
SBR se une por fecha y EQUIPOS (los nombres se aprenden por votación de marcadores únicos), no por marcador.
Uso: python3 -I base_ncaab.py <dir nbaest> <dir sbr xlsx> <salida.pkl>"""
import sys, gzip, json, glob, os, collections, datetime as dt, statistics as st
from zoneinfo import ZoneInfo
import openpyxl, pandas as pd, numpy as np
DE, DS, OUT = sys.argv[1:4]; ET = ZoneInfo('America/New_York')


def num(x):
    try: v = float(str(x).replace('½', '.5')); return None if v != v else v
    except Exception: return None


def am(x):
    v = num(x); return None if not v or abs(v) < 100 else 1 + (v / 100 if v > 0 else 100 / -v)


def core(items):
    """(total, local, cuota más, cuota menos, cuota local, cuota visitante, 1X2 local, visitante, total apertura, casa) — primera casa no en directo con total y hándicap."""
    for it in items or []:
        nom = (it.get('provider') or {}).get('name') or ''
        if 'live' in nom.lower() or nom.lower() in ('accuscore', 'teamrankings', 'numberfire', 'consensus'): continue   # directo o pronosticadores: no son precio
        h, a = it.get('homeTeamOdds') or {}, it.get('awayTeamOdds') or {}
        c = it.get('close') or {}; to = num((c.get('total') or {}).get('american')) or num(it.get('overUnder'))
        sp = num(((h.get('close') or {}).get('pointSpread') or {}).get('american')); sp = num(it.get('spread')) if sp is None else sp
        if to is None or sp is None or not 90 <= to <= 220 or abs(sp) > 50: continue
        if h.get('favorite') and sp > 0 or a.get('favorite') and sp < 0: continue
        o = it.get('open') or {}
        q = lambda side, base: am((c.get(side) or {}).get('american')) or am(it.get(base))
        hq = lambda t: am(((t.get('close') or {}).get('spread') or {}).get('american')) or am(t.get('spreadOdds'))
        return to, sp, q('over', 'overOdds'), q('under', 'underOdds'), hq(h), hq(a), am(h.get('moneyLine')), am(a.get('moneyLine')), num((o.get('total') or {}).get('american')), num(((h.get('open') or {}).get('pointSpread') or {}).get('american')), nom
    return (None,) * 11


R, V = [], set()
for f in sorted(glob.glob(f'{DE}/nbaest__espn_ncaab_*.jsonl.gz')):
    for l in gzip.open(f, 'rt'):
        r = json.loads(l)
        if r['id'] in V: continue
        h, a = r['eq'].get('home'), r['eq'].get('away')
        if not h or not a: continue
        ph, pa = num(h['pts']), num(a['pts'])
        if not ph or not pa or ph + pa < 60: continue
        V.add(r['id'])
        t = dt.datetime.strptime(r['fecha'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)
        c = core(r.get('core'))
        nh = [num(x) for x in h.get('lin') or []]; na = [num(x) for x in a.get('lin') or []]
        R.append((r['id'], t, t.astimezone(ET).date(), h['id'], a['id'], h['nom'], a['nom'], ph, pa, len(nh), sum(x or 0 for x in (nh[:1] + na[:1])) if nh else None, bool(r.get('neutral')), bool(r.get('conf')), r.get('tipo'),
                  (r.get('sede') or {}).get('estado'), (r.get('sede') or {}).get('id')) + c)
D = pd.DataFrame(R, columns='id t fecha h a hn an ph pa nper m1 neu conf tipo est sede e_to e_sp e_qo e_qu e_qh e_qa e_mh e_ma e_too e_spo casa'.split())
del R
# --- SBR
S = []
for f in sorted(glob.glob(f'{DS}/ncaa-basketball-*.xlsx')):
    y = int(os.path.basename(f)[16:20]); prev = None
    for i, r in enumerate(openpyxl.load_workbook(f, read_only=True).active.iter_rows(values_only=True)):
        if i == 0 or not r or r[0] is None: continue
        if prev is None: prev = r; continue
        A, B = prev, r; prev = None
        d = int(num(A[0]) or 0); m, dd = d // 100, d % 100
        try: fe = dt.date(y if m >= 8 else y + 1, m, dd)
        except ValueError: continue
        x = [0.0 if str(v).strip().lower() in ('pk', 'pick') else num(v) for v in (A[7], A[8], B[7], B[8])]
        pA, pB = num(A[6]), num(B[6])
        if pA is None or pB is None: continue

        def parte(p, q):   # la cifra grande es el total; la otra, el hándicap del favorito (en su fila)
            if p is None or q is None: return None, None
            if p > 70 and q < 70: return p, q          # total en A → favorito B (local): línea local −q
            if q > 70 and p < 70: return q, -p         # favorito A: línea de B = +p
            return None, None
        to, s = parte(x[1], x[3]); toO, sO = parte(x[0], x[2])
        S.append((fe, str(A[3]).strip(), str(B[3]).strip(), A[2] == 'N' or B[2] == 'N', pA, pB, to, None if s is None else -s, toO, None if sO is None else -sO, am(A[9]), am(B[9])))
print('SBR', len(S), 'ESPN', len(D))
# votación de nombres
K = collections.defaultdict(list)
for i, (fe, pa, ph) in enumerate(zip(D.fecha, D.pa, D.ph)): K[(fe, pa, ph)].append(i)
voto = collections.defaultdict(collections.Counter)
for s in S:
    k = K.get((s[0], s[4], s[5]), []); k2 = K.get((s[0], s[5], s[4]), []) if s[3] else []
    if len(k) == 1 and not k2: voto[s[1]][D.a[k[0]]] += 1; voto[s[2]][D.h[k[0]]] += 1
    elif len(k2) == 1 and not k: voto[s[1]][D.h[k2[0]]] += 1; voto[s[2]][D.a[k2[0]]] += 1
N = {n: c.most_common(1)[0][0] for n, c in voto.items() if c.most_common(1)[0][1] >= 3 and c.most_common(1)[0][1] / sum(c.values()) > .7}
print('nombres SBR', len({x for s in S for x in s[1:3]}), 'resueltos', len(N))
G = collections.defaultdict(list)
for i, (fe, h, a) in enumerate(zip(D.fecha, D.h, D.a)): G[(fe, frozenset((h, a)))].append(i)
col = {c: [None] * len(D) for c in 's_to s_sp s_too s_spo s_mh s_ma'.split()}; ok = mal = 0
for fe, na, nb, neu, pA, pB, to, sp, too, spo, mA, mB in S:
    if na not in N or nb not in N: continue
    for d in (0, 1, -1):
        g = G.get((fe + dt.timedelta(d), frozenset((N[na], N[nb]))))
        if g: break
    if not g: continue
    i = g[0]; gir = D.h[i] == N[na]                       # local de ESPN es el equipo A
    if (D.ph[i], D.pa[i]) != ((pA, pB) if gir else (pB, pA)): mal += 1; continue
    ok += 1; sg = -1 if gir else 1
    for c, v in zip(col, (to, None if sp is None else sg * sp, too, None if spo is None else sg * spo, mA if gir else mB, mB if gir else mA)): col[c][i] = v
print('SBR unidos', ok, 'con marcador distinto (fuera)', mal)
for c in col: D[c] = pd.to_numeric(pd.Series(col[c]))
for c in 'e_to e_sp e_qo e_qu e_qh e_qa e_mh e_ma e_too e_spo'.split(): D[c] = pd.to_numeric(D[c])
usa = D.s_to.notna() & D.s_sp.notna()
D['fuente'] = np.where(usa, 'sbr', np.where(D.e_to.notna(), 'espn', ''))
D['to'] = np.where(usa, D.s_to, D.e_to); D['sp'] = np.where(usa, D.s_sp, D.e_sp)
D['too'] = np.where(usa, D.s_too, D.e_too); D['spo'] = np.where(usa, D.s_spo, D.e_spo)
for c in ('qo', 'qu', 'qh', 'qa'): D[c] = np.where(usa, 1.909, D['e_' + c].fillna(1.909))
D['mh'] = np.where(usa, D.s_mh, D.e_mh); D['ma'] = np.where(usa, D.s_ma, D.e_ma)
D = D.sort_values('t').reset_index(drop=True); D['temp'] = [f.year if f.month >= 8 else f.year - 1 for f in D.fecha]
L = D[D.fuente != '']
print(L.groupby(['temp', 'fuente']).size().unstack(fill_value=0).to_string())
for f, g in L.groupby('fuente'): print(f, 'residuo total media', round((g.ph + g.pa - g.to).mean(), 2), 'dt', round((g.ph + g.pa - g.to).std(), 2), '· hándicap', round((g.ph - g.pa + g.sp).mean(), 2), round((g.ph - g.pa + g.sp).std(), 2))
print(L[L.fuente == 'espn'].groupby(['temp', 'casa']).size().to_string())
D.to_pickle(OUT)
