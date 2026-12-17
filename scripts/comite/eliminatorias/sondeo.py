"""Sondeo: ¿qué cuotas trae ESPN (API pública) para eliminatorias de UEFA y copas? Imprime proveedores y campos."""
import json, sys, time, urllib.request, urllib.error
SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/{s}/scoreboard?dates={d}&limit=300'
CORE = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/{s}/events/{e}/competitions/{e}/odds?limit=50'
SUM = 'https://site.api.espn.com/apis/site/v2/sports/soccer/{s}/summary?event={e}'


def get(u):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (research)'}), timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                return {'_err': e.code}
            time.sleep(2)
        except Exception as e:
            time.sleep(2)
    return {'_err': 'x'}


PRUEBAS = [('uefa.champions', d) for d in ('20160308', '20180313', '20210309', '20230315', '20250311', '20260317')] + \
    [('uefa.europa', d) for d in ('20170316', '20200227', '20230316', '20260319')] + \
    [('uefa.europa.conf', d) for d in ('20220310', '20250313')] + \
    [('uefa.champions_qual', d) for d in ('20190717', '20230816', '20250813')] + \
    [('uefa.europa_qual', d) for d in ('20230817', '20250814')] + \
    [('esp.copa_del_rey', d) for d in ('20230302', '20250402')] + [('ita.coppa_italia', '20250402'), ('eng.league_cup', '20250205'),
    ('eng.2', '20250513'), ('eng.2', '20220517'), ('eng.1.promotion.relegation', '20250513'), ('ned.1', '20250522'), ('ger.1', '20250529'),
    ('ger.2.promotion.relegation', '20250529'), ('fra.1.promotion.relegation', '20250529'), ('esp.2', '20250615'), ('ita.2', '20250530')]
for s, d in PRUEBAS:
    j = get(SITE.format(s=s, d=d))
    ev = j.get('events') or []
    print(f'\n### {s} {d}: {len(ev)} partidos {j.get("_err", "")}')
    for e in ev[:2]:
        c = e['competitions'][0]
        print('  ', e['id'], e.get('name'), '| notas', [n.get('headline') for n in c.get('notes') or []], '| sb odds', json.dumps(c.get('odds'))[:600])
        o = get(CORE.format(s=s, e=e['id']))
        print('   core count', o.get('count'), o.get('_err', ''))
        for it in (o.get('items') or [])[:6]:
            it = {k: v for k, v in it.items() if k not in ('$ref', 'links')}
            print('    ', json.dumps(it)[:1500])
        sm = get(SUM.format(s=s, e=e['id']))
        print('   summary keys', list(sm.keys())[:30])
        for k in ('odds', 'pickcenter', 'againstTheSpread'):
            if sm.get(k):
                print('   summary', k, json.dumps(sm[k])[:1200])
        h = sm.get('header', {}).get('competitions', [{}])[0]
        print('   header notes/series', json.dumps({k: h.get(k) for k in ('notes', 'series', 'leg', 'aggregate')})[:400])
