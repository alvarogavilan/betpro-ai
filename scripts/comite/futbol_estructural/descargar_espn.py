"""Descarga calendarios de ESPN (API pública) para el estudio de fútbol estructural.

Uso: python3 descargar_espn.py salida.jsonl.gz [año_inicio] [año_fin]
Para cada competición (UEFA, copas nacionales y ligas domésticas que cubre football-data) pide el
scoreboard por tramos de 10 días y guarda una fila por partido: fecha UTC, equipos (id y nombre),
marcador, penaltis, ganador, estado, sede (ciudad/país) y notas («X avanza…»).
Las ligas domésticas sirven para emparejar los ids de ESPN con los nombres de football-data (por fecha y
marcador) y para tener hora de inicio y sede en todas las temporadas.
"""
import datetime as dt, gzip, json, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

UEFA = ['uefa.champions', 'uefa.champions_qual', 'uefa.europa', 'uefa.europa_qual', 'uefa.europa.conf', 'uefa.europa.conf_qual']
COPAS = ['eng.fa', 'eng.league_cup', 'esp.copa_del_rey', 'ger.dfb_pokal', 'ita.coppa_italia', 'fra.coupe_de_france',
         'fra.coupe_de_la_ligue', 'ned.cup', 'por.taca.portugal', 'por.liga_cup', 'sco.tennents', 'sco.cis', 'sco.challenge',
         'tur.cup', 'bel.cup', 'gre.cup', 'rus.cup', 'bra.copa_do_brazil', 'usa.open', 'eng.trophy', 'ger.super_cup']
LIGAS = ['eng.1', 'eng.2', 'eng.3', 'eng.4', 'eng.5', 'sco.1', 'sco.2', 'sco.3', 'sco.4', 'esp.1', 'esp.2', 'ger.1', 'ger.2',
         'ita.1', 'ita.2', 'fra.1', 'fra.2', 'ned.1', 'bel.1', 'por.1', 'tur.1', 'gre.1', 'rus.1', 'bra.1', 'usa.1']
URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={a}-{b}&limit=300'
ULTIMO = {}


def pedir(url, intentos=4):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (research)'})
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            ULTIMO['err'] = f'{e.code} {e.read()[:200]!r}'
            if e.code in (400, 404):
                return None
            time.sleep(2 + 3 * i)
        except Exception as e:
            ULTIMO['err'] = repr(e)[:200]
            time.sleep(2 + 3 * i)
    return None


def fila(slug, ev):
    c = (ev.get('competitions') or [{}])[0]
    eq = {}
    for t in c.get('competitors', []):
        eq[t.get('homeAway')] = t
    if 'home' not in eq or 'away' not in eq:
        return None
    v = c.get('venue') or {}
    ad = v.get('address') or {}
    notas = [n.get('headline', '') for n in (c.get('notes') or []) + (ev.get('notes') or []) if isinstance(n, dict)]
    st = (ev.get('status') or {}).get('type') or {}

    def e(t):
        tm = t.get('team') or {}
        return {'id': tm.get('id'), 'nom': tm.get('displayName'), 'abr': tm.get('abbreviation'), 'g': t.get('score'),
                'pen': t.get('shootoutScore'), 'gana': t.get('winner')}
    return {'slug': slug, 'id': ev.get('id'), 'fecha': ev.get('date'), 'temp': (ev.get('season') or {}).get('year'),
            'h': e(eq['home']), 'a': e(eq['away']), 'fin': st.get('completed'), 'estado': st.get('name'),
            'sede': v.get('fullName'), 'ciudad': ad.get('city'), 'pais': ad.get('country'), 'neutral': c.get('neutralSite'),
            'notas': [n for n in notas if n]}


def tramo(arg):
    slug, a, b = arg
    j = pedir(URL.format(slug=slug, a=a.strftime('%Y%m%d'), b=b.strftime('%Y%m%d')))
    if j is None:
        return slug, a, b, None
    evs = j.get('events') or []
    if len(evs) >= 300 and (b - a).days > 1:  # truncado: partir
        m = a + (b - a) / 2
        r1 = tramo((slug, a, m)); r2 = tramo((slug, m + dt.timedelta(days=1), b))
        return slug, a, b, (r1[3] or []) + (r2[3] or [])
    return slug, a, b, [f for f in (fila(slug, ev) for ev in evs) if f]


def main():
    out = sys.argv[1]
    y0 = int(sys.argv[2]) if len(sys.argv) > 2 else 2005
    y1 = int(sys.argv[3]) if len(sys.argv) > 3 else 2026
    slugs = UEFA + COPAS + LIGAS
    # sondeo de formatos
    for u in ['https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=20231003',
              'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=20231001-20231010',
              'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=20231001-20231010&limit=300',
              'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20231001-20231031&limit=300',
              'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20101001-20101031&limit=300',
              'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard?dates=20071001-20071031&limit=300']:
        ULTIMO.clear(); j = pedir(u, 2)
        print('formato', u.split('soccer/')[1], '->', len((j or {}).get('events') or []) if j else None, ULTIMO.get('err', ''), flush=True)
    # sondeo: qué slugs responden
    vivos = []
    for s in slugs:
        n = 0
        for (a, b) in [('20190201', '20190228'), ('20231001', '20231031'), ('20121001', '20121031')]:
            j = pedir(URL.format(slug=s, a=a, b=b))
            n += len((j or {}).get('events') or [])
        print(f'sondeo {s}: {n} partidos {ULTIMO.get("err", "")}', flush=True)
        if n:
            vivos.append(s)
    tareas = []
    d = dt.date(y0, 7, 1)
    fin = min(dt.date(y1, 12, 31), dt.date.today())
    while d <= fin:
        b = min(d + dt.timedelta(days=9), fin)
        for s in vivos:
            tareas.append((s, d, b))
        d = b + dt.timedelta(days=1)
    print(f'{len(tareas)} peticiones', flush=True)
    vistos = set(); n = 0; fallos = 0; cuenta = {}
    with gzip.open(out, 'wt') as fo, ThreadPoolExecutor(12) as ex:
        for i, (slug, a, b, filas) in enumerate(ex.map(tramo, tareas)):
            if filas is None:
                fallos += 1
                continue
            for f in filas:
                k = (f['slug'], f['id'])
                if k in vistos:
                    continue
                vistos.add(k); n += 1; cuenta[slug] = cuenta.get(slug, 0) + 1
                fo.write(json.dumps(f, ensure_ascii=False) + '\n')
            if i % 2000 == 0:
                print(f'{i}/{len(tareas)} · {n} partidos · {fallos} fallos', flush=True)
    print(f'TOTAL {n} partidos, {fallos} tramos fallidos')
    for s in sorted(cuenta):
        print(f'  {s}: {cuenta[s]}')


if __name__ == '__main__':
    main()
