"""Sondeo de fuentes gratis y permitidas para líneas de total en CFL, rugby union, rugby league (Super League) y GAA.
ESPN (scoreboard, summary/pickcenter, core odds), Polymarket (gamma búsqueda + data-api trades), Kalshi (series), Smarkets.
Uso: python3 -I sondeo.py <salida_dir>"""
import sys, os, json, time, urllib.request, urllib.parse

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'research-client'}


def get(u, t=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t)
        return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:
        return str(e)[:80], None


def p(*a): print(*a, flush=True)


# 1) ESPN: ligas de rugby y rugby league
for dep in ('rugby', 'rugby-league', 'australian-football', 'football'):
    s, j = get(f'https://sports.core.api.espn.com/v2/sports/{dep}/leagues?limit=200')
    p('== ligas', dep, s, (j or {}).get('count'))
    for it in (j or {}).get('items', [])[:200]:
        s2, l = get(it['$ref'])
        if l: p('   ', dep, l.get('id'), l.get('slug'), '|', l.get('name'), '|', l.get('abbreviation'))
        time.sleep(0.1)

# 2) ESPN: un partido por liga y año -> ¿cuotas en scoreboard, summary (pickcenter/odds) y core odds?
LIGAS = {'cfl': ('football', 'cfl'), 'premiership': ('rugby', '267979'), 'top14': ('rugby', '270559'),
         'urc': ('rugby', '270557'), 'seis_naciones': ('rugby', '180659'), 'champions_cup': ('rugby', '271937'),
         'super_rugby': ('rugby', '242041'), 'nrl': ('rugby-league', '3')}
FECHAS = {'cfl': ['20120915', '20160910', '20190914', '20220917', '20240914', '20250913', '20251025'],
          'premiership': ['20160312', '20190316', '20230311', '20250315', '20251122', '20261205'],
          'top14': ['20160312', '20190316', '20230311', '20250315', '20251122', '20261205'],
          'urc': ['20190316', '20230311', '20250315', '20251122', '20261205'],
          'seis_naciones': ['20190316', '20230311', '20250315', '20260314'],
          'champions_cup': ['20231209', '20251213', '20261212'],
          'super_rugby': ['20250315'], 'nrl': ['20250510']}
for lg, (dep, cod) in LIGAS.items():
    for f in FECHAS[lg]:
        d0 = f; 
        s, j = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{cod}/scoreboard?dates={f}')
        evs = (j or {}).get('events', [])
        if not evs:
            # ventana de una semana
            s, j = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{cod}/scoreboard?dates={f}-{f[:6]}{min(28, int(f[6:]) + 7):02d}&limit=100')
            evs = (j or {}).get('events', [])
        p(f'== {lg} {f} scoreboard {s} eventos {len(evs)}')
        if not evs: continue
        e = evs[0]; c = e['competitions'][0]
        v = c.get('venue') or {}
        p('   ', e.get('name'), e.get('date'), '| sede', v.get('fullName'), (v.get('address') or {}), 'indoor', v.get('indoor'))
        p('    scoreboard odds:', json.dumps(c.get('odds'))[:600])
        s, sm = get(f'https://site.api.espn.com/apis/site/v2/sports/{dep}/{cod}/summary?event={e["id"]}')
        if sm:
            p('    summary claves:', sorted(sm.keys()))
            p('    pickcenter:', json.dumps(sm.get('pickcenter'))[:700])
            p('    odds:', json.dumps(sm.get('odds'))[:500])
            gi = sm.get('gameInfo') or {}
            p('    gameInfo:', json.dumps(gi)[:400])
        s, co = get(f'https://sports.core.api.espn.com/v2/sports/{dep}/leagues/{cod}/events/{e["id"]}/competitions/{e["id"]}/odds')
        p('    core odds:', s, json.dumps(co)[:700])
        time.sleep(0.3)

# 3) Polymarket: búsqueda de mercados
for q in ('CFL', 'Grey Cup', 'Roughriders', 'Blue Bombers', 'Tiger-Cats', 'rugby', 'Six Nations', 'Premiership Rugby',
          'Top 14', 'Super League', 'URC', 'Champions Cup', 'Leinster', 'Toulouse', 'GAA', 'hurling', 'All-Ireland'):
    s, j = get('https://gamma-api.polymarket.com/public-search?' + urllib.parse.urlencode({'q': q, 'limit_per_type': 25, 'events_status': 'all'}))
    evs = (j or {}).get('events', []) or []
    p(f'== poly "{q}" {s} eventos {len(evs)}')
    for e in evs[:25]:
        ms = e.get('markets') or []
        p('   ', (e.get('endDate') or '')[:10], e.get('title'), '| mercados', len(ms), '|', '; '.join((m.get('question') or '')[:60] for m in ms[:4]), '| vol', e.get('volume'))
    time.sleep(0.3)
for tag in ('cfl', 'rugby', 'six-nations', 'super-league', 'premiership-rugby', 'gaa'):
    s, j = get(f'https://gamma-api.polymarket.com/events?tag_slug={tag}&limit=50&closed=true')
    p(f'== poly tag {tag} {s}', len(j or []) if isinstance(j, list) else j)
    for e in (j or [])[:15] if isinstance(j, list) else []:
        p('   ', (e.get('endDate') or '')[:10], e.get('title'), len(e.get('markets') or []))

# 4) Kalshi
cur = ''; n = 0
while True:
    s, j = get('https://api.elections.kalshi.com/trade-api/v2/series?limit=1000' + (f'&cursor={cur}' if cur else ''))
    if not j: p('kalshi', s); break
    for x in j.get('series', []) or []:
        n += 1
        t = (x.get('title', '') + ' ' + x.get('ticker', '')).upper()
        if any(k in t for k in ('CFL', 'GREY CUP', 'RUGBY', 'SIX NATIONS', 'SUPER LEAGUE', 'GAA', 'HURLING', 'CANADIAN')):
            p('   kalshi', x.get('ticker'), '|', x.get('title'), '|', x.get('category'))
    cur = j.get('cursor')
    if not cur: break
p('kalshi series vistas', n)

# 5) Smarkets: tipos de evento y mercados de rugby / CFL
for tipo in ('rugby_union_match', 'rugby_league_match', 'american_football_match', 'gaelic_football_match', 'hurling_match'):
    s, j = get(f'https://api.smarkets.com/v3/events/?type={tipo}&state=upcoming&limit=20&sort=start_datetime,id')
    evs = (j or {}).get('events', [])
    p(f'== smarkets {tipo} {s} eventos {len(evs)}')
    for e in evs[:8]:
        s2, m = get(f'https://api.smarkets.com/v3/events/{e["id"]}/markets/')
        ms = (m or {}).get('markets', [])
        p('   ', e.get('start_datetime'), e.get('name'), '|', e.get('full_slug', '')[:70], '| mercados:', '; '.join(x.get('name', '') for x in ms[:12]))
        time.sleep(0.2)
for dom in ('rugby_union', 'rugby_league', 'american_football', 'gaelic_games'):
    s, j = get(f'https://api.smarkets.com/v3/events/?type_domain={dom}&limit=20&state=upcoming')
    evs = (j or {}).get('events', [])
    p(f'== smarkets dominio {dom} {s} eventos {len(evs)}', '; '.join(f"{e.get('type')}:{e.get('name')}" for e in evs[:10]))
