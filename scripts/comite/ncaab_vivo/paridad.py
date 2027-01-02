"""Comprueba, con partidos ya jugados, que lo leído de ESPN da el mismo E que el estudio (casos.json) y que cada momento se puede calcular."""
import json, os, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import vivo as V
B = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball'


def get(u):
    for i in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'research-client/1.0'}), timeout=30).read())
        except Exception as e:
            time.sleep(1 + i); err = e
    print(err)


E0 = V.leer('/nada'); C = json.load(open(os.path.join(V.AQUI, 'casos.json'))); ids = sorted({c['id'] for c in C})
with ThreadPoolExecutor(6) as ex:
    F = dict(zip(ids, ex.map(lambda i: V.fila(get, B, i), ids)))
D, mal, otro = [], 0, 0
for c in C:
    p = F[c['id']]; t = V.acumula(p['J'], p['ids'], c['m']) if p and p['J'] else None
    if not t or not t['ok']:
        mal += 1; print('sin datos', c['id'], c['m'], t and (t['pts'], t['pt'], len(p['J']))); continue
    tf, tu = V.trio(E0, p['refs']); e, s = V.senal(t, c['m'], c['to'], c['sp'], tf, tu, V.medias(E0, date.fromisoformat(c['f']), c['m'])); D.append((abs(e - c['E']), c['m'], c['id'], round(e, 2), c['E'])); Z = V.R['momentos'][str(c['m'])]; otro += s != (1 if c['E'] >= Z['alto5'] else -1 if c['E'] <= Z['bajo5'] else 0)
D.sort(reverse=True); print(f'casos {len(C)} sin datos {mal} · diferencia media {sum(x[0] for x in D) / len(D):.3f} puntos · mediana {D[len(D) // 2][0]:.3f} · señales distintas {otro}'); print('peores', D[:6])
