"""Descarga (en GitHub Actions, red abierta) los datos de mercados nicho: WNBA (ESPN con líneas de apertura y cierre),
KBO y NPB (resultados de las webs oficiales + sondeo ESPN), tiempo horario de Open-Meteo en cada estadio y operaciones
reales de Polymarket (data-api v2, solo tomador = precio ejecutable) de WNBA, KBO, NPB, dardos, voleibol y balonmano.

Uso: python3 -I descarga.py <parte> <dir_salida>    parte = wnba | kbo | npb | meteo | poly | sondeo
Nunca guarda carteras ni datos personales. Todo con reintentos y ritmo bajo.
"""
import sys, os, json, gzip, time, random, urllib.request, urllib.parse, urllib.error, concurrent.futures as cf
from datetime import date, timedelta, datetime, timezone

PARTE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
AQUI = os.path.dirname(os.path.abspath(__file__))
UA = {'User-Agent': 'Mozilla/5.0 (betpro-investigacion)', 'Accept-Encoding': 'gzip'}


def get(url, data=None, cab=None, n=5, crudo=False, espera=0.0):
    h = dict(UA); h.update(cab or {})
    for i in range(n):
        if espera: time.sleep(espera)
        try:
            req = urllib.request.Request(url, data=data, headers=h)
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
                if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
                return b if crudo else json.loads(b)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < n - 1:
                time.sleep(3 * 2 ** i + random.random()); continue
            print('  HTTP', e.code, url[:140], flush=True); return None
        except Exception as e:
            if i < n - 1: time.sleep(2 * 2 ** i); continue
            print('  error', type(e).__name__, url[:140], flush=True); return None


# ---------------------------------------------------------------- WNBA (ESPN)
def limpia(x):
    if isinstance(x, dict): return {k: limpia(v) for k, v in x.items() if k not in ('$ref', 'links', 'logos', 'team', 'propBets')}
    if isinstance(x, list): return [limpia(v) for v in x]
    return x


def wnba():
    S = 'https://site.api.espn.com/apis/site/v2/sports/basketball/wnba'
    C = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/wnba'
    evs = {}
    def dia(d):
        js = get(f'{S}/scoreboard?dates={d:%Y%m%d}&limit=100', espera=0.05)
        return (js or {}).get('events') or []
    dias = [date(y, 4, 15) + timedelta(days=i) for y in range(2012, 2027) for i in range(200)]
    with cf.ThreadPoolExecutor(6) as ex:
        for lote in ex.map(dia, dias):
            for ev in lote: evs[ev['id']] = ev
    print('wnba eventos', len(evs), flush=True)

    def uno(eid):
        ev = evs[eid]
        c = (ev.get('competitions') or [{}])[0]
        eq = {t.get('homeAway'): t for t in c.get('competitors') or []}
        fila = dict(id=eid, fecha=ev.get('date'), tipo=(ev.get('season') or {}).get('type'), estado=(c.get('status') or {}).get('type', {}).get('name'),
                    sede=(c.get('venue') or {}).get('fullName'), ciudad=((c.get('venue') or {}).get('address') or {}).get('city'),
                    neutral=c.get('neutralSite'))
        for k in ('home', 'away'):
            t = eq.get(k) or {}
            fila[k] = dict(eq=(t.get('team') or {}).get('abbreviation'), nom=(t.get('team') or {}).get('displayName'), id=(t.get('team') or {}).get('id'),
                           pts=t.get('score'), gana=t.get('winner'))
        od = get(f'{C}/events/{eid}/competitions/{eid}/odds?limit=50', espera=0.05)
        lin = [limpia(it) for it in (od or {}).get('items') or []]
        fila['odds'] = lin
        if not lin:
            sm = get(f'{S}/summary?event={eid}', espera=0.05)
            fila['pick'] = [{'prov': (p.get('provider') or {}).get('name'), 'tot': p.get('overUnder'), 'spr': p.get('spread'),
                             'ovo': p.get('overOdds'), 'uno': p.get('underOdds'),
                             'mlh': (p.get('homeTeamOdds') or {}).get('moneyLine'), 'mla': (p.get('awayTeamOdds') or {}).get('moneyLine')}
                            for p in (sm or {}).get('pickcenter') or []]
        return fila

    ids = sorted(evs)
    ej = get(f'{C}/events/{ids[-200]}/competitions/{ids[-200]}/odds?limit=50') if len(ids) > 200 else None
    open(os.path.join(OUT, 'wnba_odds_ejemplo.json'), 'w').write(json.dumps(ej)[:20000])
    n = 0
    with gzip.open(os.path.join(OUT, 'wnba_partidos.jsonl.gz'), 'wt') as f, cf.ThreadPoolExecutor(6) as ex:
        for fila in ex.map(uno, ids):
            f.write(json.dumps(fila, ensure_ascii=False) + '\n'); n += 1
            if n % 500 == 0: print('wnba odds', n, '/', len(ids), flush=True)
    print('WNBA FIN', n, flush=True)


# ---------------------------------------------------------------- KBO (web oficial)
def kbo():
    U = 'https://www.koreabaseball.com/ws/Schedule.asmx/GetScheduleList'
    cab = {'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest',
           'Referer': 'https://www.koreabaseball.com/Schedule/Schedule.aspx', 'Origin': 'https://www.koreabaseball.com'}
    with gzip.open(os.path.join(OUT, 'kbo_crudo.jsonl.gz'), 'wt') as f:
        for y in range(2015, 2027):
            for m in range(3, 12):
                d = urllib.parse.urlencode(dict(leId='1', srIdList='0,9,6', seasonId=str(y), gameMonth=f'{m:02d}', teamId='')).encode()
                js = get(U, data=d, cab=cab, espera=0.3)
                n = len((js or {}).get('rows') or [])
                f.write(json.dumps(dict(y=y, m=m, js=js), ensure_ascii=False) + '\n')
                print('kbo', y, m, 'filas', n, flush=True)


# ---------------------------------------------------------------- NPB (web oficial)
def npb():
    with gzip.open(os.path.join(OUT, 'npb_crudo.jsonl.gz'), 'wt') as f:
        for y in range(2015, 2027):
            for m in range(3, 12):
                for url in (f'https://npb.jp/games/{y}/schedule_{m:02d}_detail.html',):
                    b = get(url, crudo=True, espera=0.5)
                    html = b.decode('utf-8', 'replace') if b else None
                    f.write(json.dumps(dict(y=y, m=m, url=url, html=html), ensure_ascii=False) + '\n')
                    print('npb', y, m, len(html or ''), flush=True)


# ---------------------------------------------------------------- Open-Meteo (estadios)
ESTADIOS = json.load(open(os.path.join(AQUI, 'estadios.json')))


def meteo():
    V = 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover'
    for nom, e in ESTADIOS.items():
        ruta = os.path.join(OUT, f'meteo_{nom}.json.gz')
        if os.path.exists(ruta) and os.path.getsize(ruta) > 1000: continue
        todo = {}
        for a, b in (('2015-01-01', '2016-12-31'), ('2017-01-01', '2018-12-31'), ('2019-01-01', '2020-12-31'), ('2021-01-01', '2022-12-31'),
                     ('2023-01-01', '2024-12-31'), ('2025-01-01', '2026-12-10')):
            js = None
            for k in range(6):
                js = get(f'https://archive-api.open-meteo.com/v1/archive?latitude={e["lat"]}&longitude={e["lon"]}&start_date={a}&end_date={b}'
                         f'&hourly={V}&timezone=UTC&wind_speed_unit=ms', espera=8.0, n=2)
                if js: break
                time.sleep(90)
            h = (js or {}).get('hourly') or {}
            for k, v in h.items(): todo.setdefault(k, []).extend(v)
        with gzip.open(ruta, 'wt') as f: json.dump(todo, f)
        print('meteo', nom, len(todo.get('time', [])), flush=True)


# ---------------------------------------------------------------- Polymarket (operaciones reales)
def poly():
    D = 'https://data-api.polymarket.com'
    evs = [json.loads(l) for l in gzip.open(os.path.join(AQUI, 'catalogo_poly_nicho.jsonl.gz'), 'rt')]
    cid2 = {m['cid'].lower(): m['id'] for e in evs for m in e['m']}

    def bajar(e):
        filas, cursor = [], None
        for _ in range(400):
            q = dict(event_id=e['ev'], limit=1000, taker_only='true')
            if cursor: q['cursor'] = cursor
            js = get(f'{D}/v2/trades?' + urllib.parse.urlencode(q), espera=0.08)
            if js is None: return e['ev'], filas, False
            for r in js.get('data') or []:
                mid = cid2.get(str(r.get('condition_id')).lower())
                if mid is None: continue
                filas.append(f"{r['timestamp']}\t{mid}\t{r.get('outcome_index')}\t{'B' if r.get('side') == 'BUY' else 'S'}\t{r['price']}\t{r['size']}")
            cursor = (js.get('pagination') or {}).get('next_cursor')
            if not cursor: return e['ev'], filas, True
        return e['ev'], filas, False

    ok = n = 0
    with gzip.open(os.path.join(OUT, 'poly_ops.tsv.gz'), 'wt') as f, cf.ThreadPoolExecutor(6) as ex:
        for ev, filas, bien in ex.map(bajar, evs):
            for x in filas: f.write(x + '\n')
            ok += bien; n += 1
            if n % 300 == 0: print('poly', n, '/', len(evs), 'completos', ok, flush=True)
    print('POLY FIN', n, ok, flush=True)


# ---------------------------------------------------------------- sondeo de líneas gratis (KBO/NPB en ESPN, etc.)
def sondeo():
    pr = ['https://site.api.espn.com/apis/site/v2/sports/baseball/kbo/scoreboard?dates=20240702',
          'https://site.api.espn.com/apis/site/v2/sports/baseball/npb/scoreboard?dates=20240702',
          'https://site.api.espn.com/apis/site/v2/sports/baseball/japan/scoreboard?dates=20240702',
          'https://sports.core.api.espn.com/v2/sports/baseball/leagues?limit=100',
          'https://sports.core.api.espn.com/v2/sports/handball/leagues?limit=100',
          'https://sports.core.api.espn.com/v2/sports/volleyball/leagues?limit=100',
          'https://api.smarkets.com/v3/events/?type_domain=handball&state=upcoming&limit=5',
          'https://api.smarkets.com/v3/events/?type_domain=baseball&state=upcoming&limit=5']
    with open(os.path.join(OUT, 'sondeo.txt'), 'w') as f:
        for u in pr:
            b = get(u, crudo=True, n=2)
            f.write(f'== {u}\n{(b or b"<nada>")[:3000].decode("utf-8", "replace")}\n\n')
            print('sondeo', u, len(b or b''), flush=True)


{'wnba': wnba, 'kbo': kbo, 'npb': npb, 'meteo': meteo, 'poly': poly, 'sondeo': sondeo}[PARTE]()
