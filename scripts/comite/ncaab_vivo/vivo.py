"""Total EN DIRECTO del universitario masculino: ritmo, faltas y árbitros que la línea viva aún no cuenta (PROTOCOLO.md, estudio en ola6/vivo_ligas).
Minutos 10, 20 (descanso) y 30. E = previsión con todo − previsión solo con el marcador. |E| en el 5 % más extremo → Más o Menos. Una por partido, la primera.
Lo llama papel_ncaab_arbitros.py en cada vuelta. Estado (sumas diarias de la liga y de cada árbitro) en <datos>/estado_vivo.json.gz; solo días anteriores."""
import gzip, json, os, time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
AQUI = os.path.dirname(os.path.abspath(__file__)); R = json.load(open(os.path.join(AQUI, 'regla.json')))
COL = ['tpm', 'tpa', 'fgm', 'fga', 'ftm', 'fta', 'pos', 'tov', 'ore', 'pf', 'q', 'u']; MIN = (10, 20, 30); K, LAM = 30.0, .985


def num(x):
    try:
        return float(x)
    except Exception:
        return None


# ------------------------------------------------------------------ jugadas de ESPN → acumulado por equipo hasta el minuto k
def jugadas(plays):
    o, ya = [], set()
    for p in plays or []:
        i = p.get('id')
        if i in ya:
            continue
        ya.add(i); per = (p.get('period') or {}).get('number'); ck = str((p.get('clock') or {}).get('displayValue') or '')
        if per not in (1, 2):
            continue
        try:
            s = sum(float(v) * 60 ** j for j, v in enumerate(reversed(ck.split(':'))))
        except ValueError:
            continue
        if not 0 <= s <= 1200:
            continue
        ty = str((p.get('type') or {}).get('text') or ''); tl = ty.lower().replace(' ', ''); tx = str(p.get('text') or '').lower(); met = bool(p.get('scoringPlay')); v = num(p.get('scoreValue')) or 0
        ft = 'freethrow' in tl; fg = bool(p.get('shootingPlay')) and not ft; fg = fg or tl in ('jumpshot', 'layupshot', 'dunkshot', 'tipshot', 'shot')
        tr = fg and (v == 3 or 'three point' in tx or '3-pt' in tx or '3pt' in tx)
        o.append(dict(el=(per - 1) * 1200 + 1200 - s, per=per, e=str((p.get('team') or {}).get('id') or ''), h=num(p.get('homeScore')) or 0, a=num(p.get('awayScore')) or 0, fga=fg, fgm=fg and met, tpa=tr, tpm=tr and met, fta=ft, ftm=ft and met,
                      ore='offensiverebound' in tl, tov='turnover' in tl, pf='foul' in tl and 'technical' not in tl and 'turnover' not in tl, pts=(1 if ft else v) if met else 0))
    return o


S = ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ore', 'tov', 'pf', 'pts']


def acumula(J, ids, k):
    """estadística de los dos equipos hasta el minuto k, como en el estudio"""
    # minuto 20 exacto: lo de la 1.ª parte; la 2.ª empieza en el 21
    def minuto(x):
        m = -(-x['el'] // 60); return min(max(m, (x['per'] - 1) * 20 + 1), x['per'] * 20)
    Q = [dict(x, k=minuto(x)) for x in J]; su = lambda a, b: [[sum(float(x[s]) for x in Q if x['e'] == e and a < x['k'] <= b) for s in S] for e in ids]
    T, U, B = su(0, k), su(k - 5, k), su(20 if k > 20 else 0, k); t = {s: T[0][i] + T[1][i] for i, s in enumerate(S)}; u = {s: U[0][i] + U[1][i] for i, s in enumerate(S)}
    h = max([x['h'] for x in Q if x['k'] <= k], default=0); a = max([x['a'] for x in Q if x['k'] <= k], default=0); q = [B[0][8], B[1][8]]
    t.update(u=u['fga'] - u['ore'] + u['tov'] + .44 * u['fta'], q=sum(q), bon=sum(x >= 7 for x in q), pt=h + a, mar=h - a, pos=t['fga'] - t['ore'] + t['tov'] + .44 * t['fta'])
    t['ok'] = t['tov'] > 0 and t['fga'] > 5 and abs(t['pts'] - t['pt']) <= 3
    return t


# ------------------------------------------------------------------ estado: liga (365 días) y árbitros
def leer(d):
    f = os.path.join(d, 'estado_vivo.json.gz')
    if not os.path.exists(f):
        f = os.path.join(AQUI, 'estado_inicial.json.gz')
    return json.load(gzip.open(f, 'rt'))


def guardar(E, d):
    c = str(date.fromisoformat(E['ultimo']) - timedelta(days=400)); E['dias'] = {k: v for k, v in E['dias'].items() if k > c}; E['tl'] = {k: v for k, v in E['tl'].items() if k > c}
    with gzip.open(os.path.join(d, 'estado_vivo.json.gz'), 'wt') as f:
        json.dump(E, f, separators=(',', ':'))


def medias(E, hoy, k):
    c = str(hoy - timedelta(days=365)); D = [v[str(k)] for d, v in E['dias'].items() if c <= d < str(hoy) and str(k) in v]; s = [sum(x) for x in zip(*D)] if D else None
    if not s or s[12] < 400:
        return None
    r = dict(zip(COL, s)); n = s[12]
    return dict(p3=r['tpm'] / r['tpa'], p2=(r['fgm'] - r['tpm']) / (r['fga'] - r['tpa']), pl=r['ftm'] / r['fta'], m_to=s[13] / s[14], **{'m_' + x: r[x] / n for x in ('tpa', 'fta', 'pos', 'tov', 'ore', 'pf', 'q', 'u')})


def trio(E, refs):
    """tendencia en tiros libres y faltas; (None, None) si alguno tiene menos de 15 partidos"""
    refs = [r for r in refs if r]
    if len(refs) < 2 or min((E['N'].get(r, 0) for r in refs), default=0) < 15:
        return None, None
    return tuple(sum(E[m].get(r, [0, 0])[0] / (E[m].get(r, [0, 0])[1] + K) for r in refs) for m in ('fta', 'fou'))


def dia(E, d, P):
    """P: partidos terminados del día d: dict(refs, fta, fou, to, J, ids). Primero se usa la media de los 120 días anteriores y después entra el día."""
    c = str(d - timedelta(days=120)); z = [v for k, v in E['tl'].items() if c <= k < str(d)]; s = [sum(x) for x in zip(*z)] if z else [0] * 4; md = (s[0] / s[1] if s[1] > 100 else None, s[2] / s[3] if s[3] > 100 else None)
    for p in P:
        for m, v, q in (('fta', p['fta'], md[0]), ('fou', p['fou'], md[1])):
            if not v or q is None:
                continue
            for r in {x for x in p['refs'] if x}:
                a = E[m].get(r, [0.0, 0.0]); E[m][r] = [round(a[0] * LAM + v - q, 4), round(a[1] * LAM + 1, 4)]
                if m == 'fta':
                    E['N'][r] = E['N'].get(r, 0) + 1
    f, u = [p['fta'] for p in P if p['fta']], [p['fou'] for p in P if p['fou']]; E['tl'][str(d)] = [sum(f), len(f), sum(u), len(u)]; o = {}
    for k in MIN:
        v = [0.0] * 15
        for p in P:
            if len(p['J']) <= 150:
                continue
            t = acumula(p['J'], p['ids'], k)
            if t['ok']:
                v = [a + b for a, b in zip(v, [*(t[x] for x in COL), 1, p['to'] or 0, 1 if p['to'] else 0])]
        o[str(k)] = [round(x, 3) for x in v]
    E['dias'][str(d)] = o; E['ultimo'] = str(d)


# ------------------------------------------------------------------ la regla
def _lin(M, x):
    return M['m'] + sum(b * ((x[f] - a) / s - c) for f, a, s, c, b in zip(M['F'], M['mu'], M['sd'], M['xm'], M['b']))


def senal(t, k, to, sp, tf, tu, m):
    """E en puntos y lado (1 Más, -1 Menos, 0 nada)"""
    Z = R['momentos'][str(k)]; am = abs(t['mar']); sp = sp or 0; x = dict(dp=t['pt'] - to * k / 40, tier=to - m['m_to'], am=am, asp=abs(sp), fvm=t['mar'] if sp < 0 else -t['mar'], adm=abs(t['mar'] + sp * k / 40))
    x.update({f'am{a}': max(am - a, 0) for a in (3, 6, 10, 15, 20, 25)})
    x.update(rit=t['pos'] - m['m_pos'] * (to / m['m_to']) ** .6, s3=3 * (t['tpm'] - m['p3'] * t['tpa']), s2=2 * (t['fgm'] - t['tpm'] - m['p2'] * (t['fga'] - t['tpa'])), sL=t['ftm'] - m['pl'] * t['fta'], d_upos=t['u'] - m['m_u'], bon=t['bon'],
             tf=Z['tf_medio'] if tf is None else tf, tu=Z['tu_medio'] if tu is None else tu, **{'d_' + c: t[c] - m['m_' + c] for c in ('tpa', 'fta', 'tov', 'ore', 'pf', 'q')})
    E = _lin(Z['pf'], x) - _lin(Z['pn'], x); return E, 1 if E >= Z['alto5'] else -1 if E <= Z['bajo5'] else 0


def justa(k):
    """total que Kalshi ve al 50 %, solo con una escalera sana (3 líneas o más, compra y venta juntas, siempre a la baja)"""
    x = sorted((L, (y + 1 - n) / 2) for L, y, n in k if L and y and n and 0 < y < 1 and 0 < n < 1 and .97 < y + n <= 1.06)
    if len(x) < 3 or any(b[1] >= a[1] for a, b in zip(x, x[1:])):
        return None
    for (a, p), (b, q) in zip(x, x[1:]):
        if p >= .5 > q:
            return a + (p - .5) / (p - q) * (b - a)
    return None


def fila(get, B, eid):
    """summary de ESPN → partido mínimo con sus jugadas"""
    j = get(f'{B}/summary?event={eid}')
    if not j:
        return None
    c = ((j.get('header') or {}).get('competitions') or [{}])[0]; eq = {t.get('homeAway'): t for t in c.get('competitors') or []}; box = {t.get('homeAway'): {s.get('name'): s.get('displayValue') for s in t.get('statistics') or []} for t in (j.get('boxscore') or {}).get('teams') or []}
    tl = [num(str((box.get(q) or {}).get('freeThrowsMade-freeThrowsAttempted')).split('-')[-1]) for q in ('home', 'away')]; fo = [num((box.get(q) or {}).get('fouls')) for q in ('home', 'away')]
    return dict(id=str(eid), refs=[o.get('displayName') or o.get('fullName') for o in (j.get('gameInfo') or {}).get('officials') or []], ids=[str(((eq.get(q) or {}).get('team') or {}).get('id')) for q in ('home', 'away')], J=jugadas(j.get('plays')),
                fta=sum(tl) if None not in tl else None, fou=sum(fo) if None not in fo else None, to=next((num(p.get('overUnder')) for p in j.get('pickcenter') or [] if num(p.get('overUnder'))), None),
                per=(c.get('status') or {}).get('period'), pts=[num((eq.get(q) or {}).get('score')) for q in ('home', 'away')], fecha=c.get('date'))


def al_dia(d, hasta, scoreboard, get, B):
    """mete los días terminados que falten"""
    E = leer(d); q = date.fromisoformat(E['ultimo']) + timedelta(days=1); n = 0
    while q < hasta:
        ids = [e['id'] for e in scoreboard(q) if ((e.get('status') or {}).get('type') or {}).get('completed')]
        with ThreadPoolExecutor(8) as ex:
            P = [p for p in ex.map(lambda i: fila(get, B, i), ids) if p]
        dia(E, q, P); guardar(E, d); n += 1; print(f'vivo al día: {q} con {len(P)} partidos', flush=True); q += timedelta(days=1)
    return E


def toca(e):
    """momento que le toca a un partido del marcador: 10 (del 10:00 al 6:00 de la 1.ª), 20 (descanso) o 30 (del 10:00 al 6:00 de la 2.ª)"""
    st = e.get('status') or {}; ty = st.get('type') or {}
    if ty.get('state') != 'in':
        return None, False
    if ty.get('name') == 'STATUS_HALFTIME':
        return 20, True
    try:
        s = sum(float(v) * 60 ** j for j, v in enumerate(reversed(str(st.get('displayClock')).split(':'))))
    except ValueError:
        return None, False
    per = st.get('period'); k = {1: 10, 2: 30}.get(per)
    return (k if k and 360 <= s < 600 else None), per in (1, 2) and s >= 360


def vuelta(dd, hoy, eventos, resumen, lineas, mercados, anexar, leer_f, get, B, avisar=None):
    """mira los partidos que pasan por los minutos 10, 20 y 30; devuelve cuántos conviene seguir de cerca"""
    E = leer(dd); hechos = {(x['id'], x['m']) for x in leer_f('vivo.jsonl')}; con = {x['id'] for x in leer_f('picks_vivo.jsonl')}; cerca, L = 0, []
    for e in {x['id']: x for x in eventos}.values():
        k, sigue = toca(e); cerca += sigue
        if k and (e['id'], k) not in hechos:
            L.append((e, k))
    if not L:
        return cerca
    M = {k: medias(E, hoy, k) for k in MIN}

    def uno(x):
        e, k = x; p = fila(get, B, e['id']); f = dict(id=e['id'], m=k, t=round(time.time()), nombre=e.get('name'))
        if not p or not p['J'] or max(j['el'] for j in p['J']) < (k * 60 if k != 20 else 1140) or M[k] is None:
            return None                                   # las jugadas aún no han llegado: se mira en la vuelta siguiente
        t = acumula(p['J'], p['ids'], k); z = lineas(e['id'], []); pre = z.get('pre') or {}; to = pre.get('total') or p['to']
        f.update(pt=t['pt'], ahora=sum(v or 0 for v in p['pts']), to=to, sp=pre.get('sp'), refs=p['refs'])
        if not t['ok'] or not to:
            return dict(f, falta='jugadas' if not t['ok'] else 'línea previa'), None
        tf, tu = trio(E, p['refs']); q, s = senal(t, k, to, pre.get('sp'), tf, tu, M[k]); f.update(E=round(q, 2), s=s, tf=tf and round(tf, 2))
        if not s:
            return f, None
        r = resumen(e['id']); mk = mercados(r) if r else []; f['kalshi'] = [[m.get('linea'), m.get('yes_ask'), m.get('no_ask')] for m in mk if m.get('f') == 'kalshi' and .1 < (m.get('no_ask') or 0) < .9]
        f['total'] = justa([x for x in f['kalshi'] if .25 < x[2] < .78]); f['vivo'] = z.get('vivo'); f['t'] = round(time.time())
        return f, r
    with ThreadPoolExecutor(6) as ex:
        for x in ex.map(lambda y: seguro(uno, y), L):
            if not x:
                continue
            f, r = x
            if f.get('s') and f['total'] is None and f['id'] not in con:
                f['falta'] = 'línea en directo'
            anexar('vivo.jsonl', [f])
            if f.get('s') and f['total'] and f['id'] not in con:   # una por partido: la primera que se pueda apostar
                con.add(f['id']); anexar('picks_vivo.jsonl', [dict({a: f[a] for a in ('id', 'm', 't', 'nombre', 's', 'E', 'ahora', 'refs', 'kalshi')}, total=round(f['total'], 1), inicio=r['fecha'], local=r['eq'].get('home'), visitante=r['eq'].get('away'))])
                if avisar:
                    avisar()
    print('directo: mirados', len(L)); return cerca


def seguro(f, x):
    try:
        return f(x)
    except Exception as ex:
        print('directo:', x[0].get('name'), repr(ex)[:200]); return None
