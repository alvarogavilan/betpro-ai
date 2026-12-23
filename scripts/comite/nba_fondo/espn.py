"""ESPN (API pública): partidos NBA con jugada a jugada con hora real (wallclock), acta por jugador y líneas del pickcenter.
Uso: SALIDA=dir python3 espn.py <desde AAAA-MM-DD> <hasta>. Salida: espn_<TROZO>.jsonl.gz (un partido por línea, compacto)."""
import gzip, json, os, sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from red import bajar, log, STATS
B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/'
d0, d1 = date.fromisoformat(sys.argv[1]), date.fromisoformat(sys.argv[2])
T, N = int(os.environ.get('TROZO', 0)), len(json.loads(os.environ.get('TROZOS', '[0]')))
dias = [d0 + timedelta(i) for i in range((d1 - d0).days + 1)]
ids = {}
def dia(d): return (bajar(B + f'scoreboard?dates={d:%Y%m%d}&limit=100', 6) or {}).get('events') or []
with ThreadPoolExecutor(6) as ex:
    for ev in ex.map(dia, dias):
        for e in ev:
            if ((e.get('status') or {}).get('type') or {}).get('completed'): ids[e['id']] = e
ks = sorted(ids)[T::N]; log('partidos', len(ids), 'de este trozo', len(ks))


def uno(i):
    e = ids[i]; q = bajar(B + 'summary?event=' + i, 6)
    if not q: return None
    c = e['competitions'][0]; eq = {x['homeAway']: dict(id=x['team']['id'], ab=x['team'].get('abbreviation'), n=x['team'].get('displayName'), p=x.get('score'),
                                    lin=[y.get('value') for y in x.get('linescores') or []]) for x in c['competitors']}
    J = []
    for t in (q.get('boxscore') or {}).get('players') or []:
        for st in t.get('statistics') or []:
            for a in st.get('athletes') or []:
                J.append(dict(eq=t['team']['id'], id=a['athlete']['id'], n=a['athlete'].get('displayName'), pos=((a['athlete'].get('position') or {}).get('abbreviation')),
                              tit=a.get('starter'), dnp=a.get('didNotPlay'), r=a.get('reason'), s=a.get('stats')))
        k = (t.get('statistics') or [{}])[0].get('keys')
    P = [[p.get('wallclock'), (p.get('period') or {}).get('number'), (p.get('clock') or {}).get('displayValue'), p.get('homeScore'), p.get('awayScore'),
          (p.get('type') or {}).get('text'), (p.get('team') or {}).get('id'), [((x.get('athlete') or {}).get('id')) for x in p.get('participants') or []],
          int(bool(p.get('scoringPlay'))), p.get('scoreValue')] for p in q.get('plays') or []]
    return dict(id=i, t=e['date'], nom=e.get('name'), tipo=(e.get('season') or {}).get('type'), ses=(e.get('season') or {}).get('year'), neutral=c.get('neutralSite'),
                notas=[n.get('headline') for n in c.get('notes') or []], sede=((c.get('venue') or {}).get('address') or {}), eq=eq, k=k if J else None, jug=J, pbp=P,
                pick=[{z: o.get(z) for z in ('provider', 'details', 'overUnder', 'spread', 'overOdds', 'underOdds', 'homeTeamOdds', 'awayTeamOdds', 'pointSpread', 'total', 'moneyline')} for o in q.get('pickcenter') or []])


n = 0
with gzip.open(os.path.join(os.environ['SALIDA'], f'espn_{T}.jsonl.gz'), 'wt') as f, ThreadPoolExecutor(6) as ex:
    for r in ex.map(uno, ks):
        if r: f.write(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + '\n'); n += 1
        if n % 200 == 0: log(n, dict(STATS))
log('FIN', n, dict(STATS))
