"""Registro en PAPEL (no avisa ni apuesta): partidos de rugby (Premiership, Top 14, URC, Champions/Challenge Cup,
Seis Naciones) y CFL de los próximos 7 días con la PREVISIÓN de viento/lluvia en la sede (Open-Meteo) y la línea de total
en directo cuando exista (Polymarket O/U con el mejor precio de compra del «Menos» en el libro; Kalshi «más de x» con el
mejor precio del «No»; Smarkets si abre un mercado de total). Guarda una foto en cada pasada (la última antes del inicio
es la que cuenta) y liquida con el marcador final de ESPN (rugby) o la resolución del mercado (CFL).
Señal en papel: aire libre y (viento previsto ≥15 mph o lluvia ≥1 mm en la hora de inicio y dos siguientes) → «Menos».
Uso: python3 -I registro.py <dir_datos>"""
import sys, os, json, time, math, urllib.request, urllib.parse, datetime as dt

D = os.path.join(sys.argv[1], 'registro'); os.makedirs(D, exist_ok=True)
F = os.path.join(D, 'registro.json'); CACHE = os.path.join(D, 'sedes.json')
UA = {'User-Agent': 'research-client', 'Accept': 'application/json'}
AHORA = dt.datetime.now(dt.timezone.utc)
def get(u, n=3):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40) as r: return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503): time.sleep(3 * (i + 1)); continue
            return None
        except Exception: time.sleep(3 * (i + 1))
    return None
REG = json.load(open(F)) if os.path.exists(F) else {}
SEDES = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
TECHO = ('principality', 'millennium stadium', 'la défense', 'la defense', 'u arena', 'bc place', 'rogers centre', 'forsyth barr', 'stade olympique', 'olympic stadium')
CFL_SEDE = {'SSK': ('Mosaic Stadium', 50.4508, -104.6339), 'WPG': ('IG Field', 49.8078, -97.1433), 'HAM': ('Tim Hortons Field', 43.2524, -79.8300),
            'TOR': ('BMO Field', 43.6332, -79.4186), 'BC': ('BC Place', 49.2768, -123.1120), 'EDM': ('Commonwealth Stadium', 53.5596, -113.4760),
            'CGY': ('McMahon Stadium', 51.0703, -114.1213), 'OTT': ('TD Place Stadium', 45.3983, -75.6838), 'MTL': ('Percival Molson Stadium', 45.5100, -73.5810)}
def eq(n):
    n = (n or '').lower()
    for k, v in (('sask', 'SSK'), ('winnipeg', 'WPG'), ('hamilton', 'HAM'), ('toronto', 'TOR'), ('ottawa', 'OTT'), ('montr', 'MTL'),
                 ('edmonton', 'EDM'), ('calgary', 'CGY'), ('british', 'BC'), ('b.c', 'BC'), ('lions', 'BC')):
        if k in n: return v
    return None

def coords(sede, ciudad, pais):
    k = f'{sede}|{ciudad}'
    if k in SEDES: return SEDES[k]
    for q in (sede, ciudad):
        if not q: continue
        j = get('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + urllib.parse.quote(q)) or {}
        r = j.get('results') or []
        if r: SEDES[k] = [r[0]['latitude'], r[0]['longitude']]; return SEDES[k]
    SEDES[k] = None; return None

def prevision(lat, lon, ko):
    j = get(f'https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&hourly=wind_speed_10m,wind_gusts_10m,precipitation,temperature_2m'
            f'&wind_speed_unit=mph&timezone=GMT&forecast_days=7')
    if not j or 'hourly' not in j: return None
    h = j['hourly']; idx = {t[:13]: i for i, t in enumerate(h['time'])}
    ii = [idx.get((ko + dt.timedelta(hours=k)).strftime('%Y-%m-%dT%H')) for k in range(3)]
    ii = [i for i in ii if i is not None]
    if not ii: return None
    return dict(viento=round(sum(h['wind_speed_10m'][i] for i in ii) / len(ii), 1), racha=max(h['wind_gusts_10m'][i] for i in ii),
                lluvia=round(sum(h['precipitation'][i] or 0 for i in ii), 1), temp=round(sum(h['temperature_2m'][i] for i in ii) / len(ii), 1))

partidos = []
# ---- rugby (ESPN)
RUG = {'premiership': '267979', 'top14': '270559', 'urc': '270557', 'seis_naciones': '180659', 'champions_cup': '271937', 'challenge_cup': '272073'}
for lg, cod in RUG.items():
    for k in range(-3, 8):
        d = (AHORA + dt.timedelta(days=k)).strftime('%Y%m%d')
        j = get(f'https://site.api.espn.com/apis/site/v2/sports/rugby/{cod}/scoreboard?dates={d}') or {}
        for e in j.get('events', []):
            c = e['competitions'][0]; cs = c.get('competitors', [])
            h = next((x for x in cs if x.get('homeAway') == 'home'), {}); a = next((x for x in cs if x.get('homeAway') == 'away'), {})
            v = c.get('venue') or {}; ad = v.get('address') or {}
            st = (c.get('status') or e.get('status') or {}).get('type') or {}
            partidos.append(dict(id=f'rugby:{e["id"]}', liga=lg, ko=e['date'][:16] + 'Z', local=(h.get('team') or {}).get('displayName'),
                                 visit=(a.get('team') or {}).get('displayName'), sede=v.get('fullName', ''), ciudad=ad.get('city', ''),
                                 pais=ad.get('country', '') or ad.get('state', ''), indoor=v.get('indoor'), terminado=bool(st.get('completed')),
                                 gl=h.get('score'), gv=a.get('score')))
        time.sleep(0.1)
# ---- CFL (Polymarket y Kalshi: la CFL no está en ESPN desde 2023)
poly = {}
for closed in ('false', 'true'):
    j = get(f'https://gamma-api.polymarket.com/events?tag_slug=cfl&limit=50&closed={closed}&order=startTime&ascending=false') or []
    for e in j if isinstance(j, list) else []:
        st = e.get('startTime') or ''
        if not st: continue
        ko = dt.datetime.fromisoformat(st.replace('Z', '+00:00'))
        if not (AHORA - dt.timedelta(days=4) < ko < AHORA + dt.timedelta(days=5)): continue
        t = (e.get('title') or '').split(' vs')
        if len(t) < 2: continue
        a_, h_ = eq(t[0]), eq(t[1])   # Polymarket: «visitante vs. local» (se comprueba con Kalshi/la sede cuando haya temporada)
        if not a_ or not h_: continue
        sede = CFL_SEDE[h_]
        partidos.append(dict(id=f'cfl:{e["id"]}', liga='cfl', ko=ko.strftime('%Y-%m-%dT%H:%MZ'), local=h_, visit=a_, sede=sede[0], lat=sede[1], lon=sede[2],
                             indoor=h_ == 'BC', terminado=bool(e.get('closed')), score=e.get('score'), poly=e))

def libro_poly(m):
    """Mejor precio de compra del «Menos» (ask del token Under) en el libro real de Polymarket."""
    try:
        outs = json.loads(m['outcomes']) if isinstance(m['outcomes'], str) else m['outcomes']
        toks = json.loads(m['clobTokenIds']) if isinstance(m['clobTokenIds'], str) else m['clobTokenIds']
        tok = toks[outs.index('Under')]
        b = get(f'https://clob.polymarket.com/book?token_id={tok}') or {}
        asks = sorted(float(x['price']) for x in b.get('asks', []))
        bids = sorted((float(x['price']) for x in b.get('bids', [])), reverse=True)
        return dict(linea=float(m.get('line') or m['question'].split('O/U')[1]), menos_ask=asks[0] if asks else None, menos_bid=bids[0] if bids else None)
    except Exception: return None

def kalshi_cfl(p):
    j = get('https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker=KXCFLTOTAL&status=open&limit=200') or {}
    out = []
    for m in j.get('markets', []):
        cod = m['event_ticker'].split('-')[1][7:].replace('CAL', 'CGY').replace('SAS', 'SSK')
        if p['local'] in cod and p['visit'] in cod:
            out.append(dict(linea=m.get('floor_strike'), no_ask=m.get('no_ask_dollars') or m.get('no_ask'), yes_ask=m.get('yes_ask_dollars') or m.get('yes_ask')))
    return out

def smarkets_total(p):
    """Busca un mercado de total de puntos en Smarkets para el partido (rugby suele tener solo ganador y hándicap)."""
    j = get('https://api.smarkets.com/v3/events/?type=rugby_union_match&state=upcoming&limit=200&sort=start_datetime,id') or {}
    for e in j.get('events', []):
        if p['local'] and p['local'].split()[0].lower() in e.get('name', '').lower() and e.get('start_datetime', '')[:10] == p['ko'][:10]:
            m = get(f'https://api.smarkets.com/v3/events/{e["id"]}/markets/') or {}
            tot = [x for x in m.get('markets', []) if 'over' in x.get('name', '').lower() or 'total' in x.get('name', '').lower()]
            return dict(evento=e['id'], mercados=[x.get('name') for x in m.get('markets', [])][:15], total=[x.get('name') for x in tot])
    return None

# Kalshi: a 22/12/2026 solo tiene GANADOR de rugby (Prem, Top 14, URC, Champions, NRL...). Si algún día abre una serie de
# TOTAL de rugby, se detecta sola aquí y se guarda su libro (así la prueba de mercado no depende de anotar nada a mano).
_ser = (get('https://api.elections.kalshi.com/trade-api/v2/series?limit=20000') or {}).get('series', [])
KALSHI_RUGBY_TOTAL = [x['ticker'] for x in _ser if 'TOTAL' in (x.get('ticker') or '')
                      and any(w in ((x.get('title') or '') + ' ' + x['ticker']).lower() for w in ('rugby', 'nrl', 'six nations', 'top 14', 'urc'))]
print('Kalshi series de total de rugby:', KALSHI_RUGBY_TOTAL, flush=True)

def kalshi_rugby_total(p):
    out = []
    for t in KALSHI_RUGBY_TOTAL:
        j = get(f'https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker={t}&status=open&limit=500') or {}
        for m in j.get('markets', []):
            tit = (m.get('title') or '') + ' ' + (m.get('subtitle') or '')
            if p['local'] and p['local'].split()[0].lower() in tit.lower():
                out.append(dict(serie=t, ticker=m.get('ticker'), linea=m.get('floor_strike'), titulo=tit[:120],
                                no_ask=m.get('no_ask_dollars') or m.get('no_ask'), yes_ask=m.get('yes_ask_dollars') or m.get('yes_ask')))
    return out

nuevos = 0
for p in partidos:
    r = REG.setdefault(p['id'], dict(id=p['id'], liga=p['liga'], ko=p['ko'], local=p['local'], visit=p['visit'], sede=p.get('sede'), fotos=[]))
    ko = dt.datetime.strptime(p['ko'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)
    techo = bool(p.get('indoor')) or any(t in (p.get('sede') or '').lower() for t in TECHO)
    r['techo'] = techo
    if p['terminado'] and r.get('total') is None:
        try:
            if p['liga'] == 'cfl':
                sc = p.get('score') or ''
                if '-' in str(sc): r['total'] = sum(float(x) for x in str(sc).split('-')[:2])
                for m in p['poly'].get('markets', []):
                    if 'O/U' in (m.get('question') or '') and m.get('closed'):
                        outs = json.loads(m['outcomes']); fin = json.loads(m['outcomePrices'])
                        r['menos_gana'] = float(fin[outs.index('Under')]) > 0.9
            else:
                r['total'] = float(p['gl']) + float(p['gv'])
        except Exception: pass
        continue
    if ko <= AHORA or ko > AHORA + dt.timedelta(days=7): continue
    if p['liga'] == 'cfl': ll = (p['lat'], p['lon'])
    else: ll = coords(p['sede'], p['ciudad'], p['pais'])
    if not ll: continue
    pv = prevision(ll[0], ll[1], ko)
    foto = dict(t=AHORA.strftime('%Y-%m-%dT%H:%MZ'), horas_antes=round((ko - AHORA).total_seconds() / 3600, 1), prev=pv)
    if p['liga'] == 'cfl':
        foto['poly'] = [libro_poly(m) for m in p['poly'].get('markets', []) if 'O/U' in (m.get('question') or '')]
        foto['kalshi'] = kalshi_cfl(p)
    elif (ko - AHORA) < dt.timedelta(hours=30):
        foto['smarkets'] = smarkets_total(p)
        if KALSHI_RUGBY_TOTAL: foto['kalshi_total'] = kalshi_rugby_total(p)
    foto['senal'] = bool(pv and not techo and (pv['viento'] >= 15 or pv['lluvia'] >= 1))
    r['fotos'].append(foto); nuevos += 1
    r['senal_ultima'] = foto['senal']; r['prev_ultima'] = pv
json.dump(REG, open(F, 'w'), ensure_ascii=False)
json.dump(SEDES, open(CACHE, 'w'), ensure_ascii=False)

# ---- resumen en papel
L = ['REGISTRO EN PAPEL · viento/lluvia → «Menos» (CFL y rugby) · ' + AHORA.strftime('%Y-%m-%d %H:%M UTC'),
     'Señal: aire libre y previsión (inicio + 2 h) viento ≥15 mph o lluvia ≥1 mm. Solo papel: no avisa ni apuesta.', '']
fin = [r for r in REG.values() if r.get('total') is not None and r.get('fotos')]
sen = [r for r in fin if r.get('senal_ultima')]
nos = [r for r in fin if not r.get('senal_ultima') and not r.get('techo')]
import statistics as stt
for lg in sorted({r['liga'] for r in fin}):
    a = [r['total'] for r in sen if r['liga'] == lg]; b = [r['total'] for r in nos if r['liga'] == lg]
    if a or b:
        L.append(f'{lg:15s} con señal n {len(a):3d} total medio {stt.mean(a) if a else float("nan"):5.1f} | sin señal n {len(b):4d} total medio {stt.mean(b) if b else float("nan"):5.1f}')
cfl = [r for r in sen if r['liga'] == 'cfl' and r.get('menos_gana') is not None]
if cfl:
    pnl = []
    for r in cfl:
        ult = [f for f in r['fotos'] if f.get('poly')][-1:] or [{}]
        pq = [x for x in (ult[0].get('poly') or []) if x and x.get('menos_ask')]
        if pq: pnl.append((1 / pq[0]['menos_ask'] - 1) if r['menos_gana'] else -1)
    if pnl: L.append(f'CFL «Menos» en papel con el ask real de Polymarket: n {len(pnl)} ROI {100*sum(pnl)/len(pnl):+.1f} %')
L.append(''); L.append('Próximos con previsión:')
for r in sorted(REG.values(), key=lambda r: r['ko']):
    if r.get('total') is None and r['fotos'] and r['ko'] > AHORA.strftime('%Y-%m-%dT%H:%MZ'):
        f = r['fotos'][-1]; pv = f.get('prev') or {}
        lin = ''
        if f.get('poly'): lin = ' · Polymarket ' + ', '.join(f"O/U {x['linea']} menos {x['menos_ask']}" for x in f['poly'] if x)
        if f.get('smarkets') and f['smarkets'].get('total'): lin += ' · Smarkets total ' + ', '.join(f['smarkets']['total'])
        if f.get('kalshi_total'): lin += ' · Kalshi total ' + ', '.join(f"{x['linea']} no {x['no_ask']}" for x in f['kalshi_total'])
        L.append(f"  {'SEÑAL ' if f.get('senal') else '      '}{r['ko']} {r['liga']:13s} {r['local']} - {r['visit']} @ {r.get('sede')}{' (techo)' if r.get('techo') else ''}: "
                 f"viento {pv.get('viento')} mph, rachas {pv.get('racha')}, lluvia {pv.get('lluvia')} mm, {pv.get('temp')} °C{lin}")
open(os.path.join(D, 'resumen.txt'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L[:60])); print('fotos nuevas', nuevos, 'partidos en registro', len(REG))
