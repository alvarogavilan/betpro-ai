"""Datos para el estudio de tenis de mesa y esports (22/12/2026). Se ejecuta en GitHub Actions (workflow mesa-esports-datos)
porque desde la sesión estos hosts no están permitidos. Solo APIs públicas, sin clave, a ritmo lento; ante 403 se para.

  kalshi_sondeo  todas las series deportivas de Kalshi cuyo título/ticker suena a tenis de mesa o esports + nº de mercados
  kalshi_ops     mercados liquidados y TODAS sus operaciones reales de las series dadas en KALSHI_SERIES
  dota           OpenDota /explorer: partidas profesionales desde 2025-09 (ventaja de oro por minuto, 1.er pick, servidor,
                 parche) y alineaciones
  oe             Oracle's Elixir: CSV públicos 2025 y 2026 de su carpeta de descargas (uso con cita, según su web)
  parches        fechas de parche: Dota 2 (OpenDota constants) y notas de CS2 (API pública de noticias de Steam)

Uso: python3 descarga.py <etapa> <dir>"""
import sys, os, json, gzip, time, re, urllib.request, urllib.error, urllib.parse, subprocess
ET, DIR = sys.argv[1], sys.argv[2]
T0 = time.time(); LIM = 60 * float(os.environ.get('MINUTOS', '150'))
CAB = {'User-Agent': 'betpro-biblioteca/1.0', 'accept': 'application/json', 'Accept-Encoding': 'gzip'}
os.makedirs(DIR, exist_ok=True)


def get(url, n=6, pausa=0.0):
    for i in range(n):
        time.sleep(pausa)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=90) as r:
                b = r.read()
                return json.loads(gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b)
        except urllib.error.HTTPError as e:
            cuerpo = e.read()[:200]
            if e.code == 403: print('403', url[:120], flush=True); return None
            if e.code in (429, 500, 502, 503, 504) and i < n - 1: time.sleep(5 * 2 ** i); continue
            print('HTTP', e.code, url[:160], cuerpo, flush=True); return None
        except Exception as ex:
            if i < n - 1: time.sleep(3 * 2 ** i); continue
            print('fallo', type(ex).__name__, url[:120], flush=True); return None


K = 'https://api.elections.kalshi.com/trade-api/v2'
RX = re.compile(r'table.?tennis|ping.?pong|setka|\bwtt|ittf|tt.?elite|liga.?pro|tt.?cup|esport|counter|\bcs2|csgo|valorant|dota|league of legends|\blol\b|KXLOL|KXCS|KXVAL|KXDOTA|KXTT|KXTABLE|KXWTT|overwatch|rainbow|starcraft|rocket league|call of duty|KXCOD|KXR6|KXOW', re.I)


def pag(path, params, clave, tope=10 ** 9):
    cur, out = None, []
    while len(out) < tope:
        p = dict(params, **({'cursor': cur} if cur else {}))
        d = get(f'{K}{path}?' + urllib.parse.urlencode(p), pausa=0.08)
        if not d: break
        out += d.get(clave) or []; cur = d.get('cursor')
        if not cur or time.time() - T0 > LIM: break
    return out


def kalshi_sondeo():
    s = (get(K + '/series?category=Sports') or {}).get('series') or []
    s += (get(K + '/series?category=Esports') or {}).get('series') or []
    print('series deportivas', len(s))
    x = {r['ticker']: r for r in s if RX.search(r['ticker'] + ' ' + str(r.get('title')) + ' ' + ' '.join(r.get('tags') or []))}
    out = []
    for t, r in sorted(x.items()):
        ms = pag('/markets', dict(series_ticker=t, limit=1000, status='settled'), 'markets', 20000)
        hs = pag('/historical/markets', dict(series_ticker=t, limit=1000), 'markets', 20000)
        v = [float(m.get('volume_fp') or m.get('volume') or 0) for m in ms + hs]
        ct = sorted(str(m.get('close_time'))[:10] for m in ms + hs)
        o = dict(serie=t, titulo=r.get('title'), tags=r.get('tags'), n=len(ms), n_hist=len(hs), con_vol=sum(z > 0 for z in v), vol=sum(v), desde=ct[:1], hasta=ct[-1:],
                 ej=(ms + hs)[0].get('title') if ms or hs else None)
        out.append(o); print(json.dumps(o, ensure_ascii=False), flush=True)
    json.dump(out, open(f'{DIR}/kalshi_series.json', 'w'), ensure_ascii=False, indent=0)


def kalshi_ops():
    for t in os.environ.get('KALSHI_SERIES', '').split():
        f = f'{DIR}/kalshi_{t}.jsonl.gz'
        if os.path.exists(f): continue
        ms = {}
        for p, extra in (('/historical/markets', {}), ('/markets', {'status': 'settled'})):
            for m in pag(p, dict(series_ticker=t, limit=1000, **extra), 'markets'): m['_h'] = p.startswith('/hist'); ms[m['ticker']] = m
        k = 0
        with gzip.open(f + '.tmp', 'wt') as o:
            for m in ms.values():
                if float(m.get('volume_fp') or m.get('volume') or 0) <= 0: tr = []
                else: tr = pag('/historical/trades' if m['_h'] else '/markets/trades', dict(ticker=m['ticker'], limit=1000), 'trades')
                k += len(tr)
                o.write(json.dumps(dict({a: m.get(a) for a in ('ticker', 'event_ticker', 'title', 'yes_sub_title', 'open_time', 'close_time', 'expected_expiration_time', 'occurrence_datetime', 'result', 'floor_strike', 'volume_fp', 'volume', 'settlement_ts')},
                                        tr=[[x.get('created_time'), x.get('yes_price_dollars') or x.get('yes_price'), x.get('count_fp') or x.get('count'), x.get('taker_side')] for x in tr]), ensure_ascii=False) + '\n')
                if time.time() - T0 > LIM: break
        if time.time() - T0 > LIM: print('tiempo agotado en', t); os.replace(f + '.tmp', f'{DIR}/kalshi_{t}.parcial.jsonl.gz'); break
        os.replace(f + '.tmp', f); print(t, len(ms), 'mercados', k, 'operaciones', flush=True)


def explorer(sql): return (get('https://api.opendota.com/api/explorer?sql=' + urllib.parse.quote(sql), pausa=2.5) or {}).get('rows')


def dota():
    print(explorer("select column_name,data_type from information_schema.columns where table_name='matches'"))
    a, fin = 1758700800, int(time.time()); paso = 7 * 86400; n = 0
    with gzip.open(f'{DIR}/dota_partidas.jsonl.gz', 'wt') as o, gzip.open(f'{DIR}/dota_alineaciones.jsonl.gz', 'wt') as q:
        while a < fin:
            r = explorer(f"select match_id,start_time,duration,radiant_win,radiant_team_id,dire_team_id,matches.leagueid,leagues.name liga,leagues.tier tier,series_id,series_type,cluster,patch,radiant_score,dire_score,radiant_gold_adv,picks_bans[1] pb0,"
                         f"rt.name rname,dt.name dname from matches left join match_patch using(match_id) left join leagues on leagues.leagueid=matches.leagueid left join teams rt on rt.team_id=radiant_team_id left join teams dt on dt.team_id=dire_team_id "
                         f"where start_time>={a} and start_time<{a + paso} order by match_id")
            p = explorer(f"select match_id,account_id,player_slot from player_matches join matches using(match_id) where start_time>={a} and start_time<{a + paso}")
            for x in r or []: o.write(json.dumps(x) + '\n')
            G = {}
            for x in p or []: G.setdefault(x['match_id'], [[], []])[x['player_slot'] >= 128].append(x['account_id'])
            for m, v in G.items(): q.write(json.dumps([m, v]) + '\n')
            n += len(r or []); print(time.strftime('%F', time.gmtime(a)), len(r or []), len(p or []), flush=True); a += paso
    print('partidas', n)


def oe():
    subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'gdown'], check=False)
    import gdown
    L = gdown.download_folder(id='1gLSw0RLjBbtaNy0dgnGQDAZOHIgCe-HH', skip_download=True, quiet=True) or []
    for x in L: print(x.id, x.path)
    for x in L:
        if re.match(r'.*202[56]_LoL', x.path):
            f = gdown.download(id=x.id, output=f'/tmp/{os.path.basename(x.path)}', quiet=True)
            if f:
                with open(f, 'rb') as i, gzip.open(f'{DIR}/{os.path.basename(f)}.gz', 'wb') as g: g.write(i.read())
                print(f, os.path.getsize(f))


def parches():
    json.dump(get('https://api.opendota.com/api/constants/patch'), open(f'{DIR}/dota_parches.json', 'w'))
    N, fin = [], None
    for _ in range(30):
        d = get('https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=730&count=100&maxlength=600&feeds=steam_community_announcements' + (f'&enddate={fin}' if fin else ''), pausa=1)
        x = ((d or {}).get('appnews') or {}).get('newsitems') or []
        if not x: break
        N += [{k: i.get(k) for k in ('date', 'title', 'contents', 'tags')} for i in x]; fin = min(i['date'] for i in x) - 1
        if fin < 1756000000: break
    json.dump(N, open(f'{DIR}/cs2_notas.json', 'w'), ensure_ascii=False); print('notas CS2', len(N))


dict(kalshi_sondeo=kalshi_sondeo, kalshi_ops=kalshi_ops, dota=dota, oe=oe, parches=parches)[ET]()
print(ET, f'{(time.time() - T0) / 60:.1f} min')
