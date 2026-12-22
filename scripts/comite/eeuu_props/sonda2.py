"""Sonda 2: propBets de ESPN por liga y año (tipos, casas, forma de los precios). Uso: sonda2.py <dir_salida>"""
import sys, json, gzip, time, urllib.request, urllib.error
from collections import Counter
OUT = sys.argv[1]
C = 'https://sports.core.api.espn.com/v2/sports'


def get(u):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'comite-investigacion/1.0'}), timeout=40) as f:
                return json.loads(f.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                return {'_err': e.code}
        except Exception:
            pass
        time.sleep(1 + i)
    return {'_err': 'x'}


F = {('baseball', 'mlb'): ['20190615', '20200815', '20210615', '20220615', '20230615', '20230915', '20240415', '20240815', '20250515', '20250815', '20260515', '20260815'],
     ('hockey', 'nhl'): ['20191115', '20211115', '20221115', '20230315', '20231015', '20231215', '20240315', '20250115', '20251015', '20260115', '20261115', '20261220'],
     ('football', 'nfl'): ['20191110', '20211114', '20221113', '20230910', '20231119', '20231210', '20240908', '20241110', '20250907', '20251109', '20260913', '20261220'],
     ('football', 'college-football'): ['20231118', '20240907', '20241116', '20250906', '20251115', '20260905', '20261121']}
o = gzip.open(OUT + '/sonda2.jsonl.gz', 'wt')
for (d, l), fs in F.items():
    for f in fs:
        its = get(f'{C}/{d}/leagues/{l}/events?dates={f}&limit=300').get('items') or []
        for it in its[1:3]:
            e = it['$ref'].split('/events/')[1].split('?')[0]
            od = get(f'{C}/{d}/leagues/{l}/events/{e}/competitions/{e}/odds?limit=50')
            print('==', l, f, e, [(x.get('provider', {}).get('id'), x.get('provider', {}).get('name'), bool(x.get('propBets'))) for x in od.get('items') or []])
            for x in od.get('items') or []:
                r = (x.get('propBets') or {}).get('$ref')
                if not r:
                    continue
                r = r.replace('http://', 'https://')
                its2, pg = [], 1
                while True:
                    p = get(r + ('&' if '?' in r else '?') + f'limit=1000&page={pg}')
                    its2 += p.get('items') or []
                    if pg >= (p.get('pageCount') or 1):
                        break
                    pg += 1
                c = Counter((i.get('type', {}).get('name')) for i in its2)
                print('  ', x['provider']['id'], len(its2), dict(c.most_common(70)))
                o.write(json.dumps({'liga': l, 'f': f, 'e': e, 'prov': x['provider']['id'], 'odds': {k: v for k, v in x.items() if k != 'propBets'}, 'props': its2}) + '\n')
                time.sleep(0.2)
o.close()
