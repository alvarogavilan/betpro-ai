"""Descarga (API pública de ESPN) los partidos de eliminatorias y sus cuotas previas para scripts/comite/eliminatorias.

Uso: python3 descarga.py salida.jsonl.gz [desde=2017-07-01] [hasta=hoy]
- UEFA (Champions con previas, Europa, Conference y sus previas), copas nacionales, Libertadores/Sudamericana,
  Concachampions y Copa de Brasil: todos los días; ligas (playoffs de ascenso/descenso y liguilla de México): solo
  se guardan los partidos con nota de eliminatoria («1st Leg», «2nd Leg», «Playoff», «Final»…).
- Por partido: fecha, equipos, marcador, estado (FINAL/AET/PEN), notas, goles con minuto (para el marcador a 90'),
  y las cuotas del endpoint core de ESPN de cada proveedor (sin enlaces). El proveedor 2000 «Bet 365» y los «Live»
  son cuotas EN DIRECTO/finales: se guardan pero el análisis no los usa.
"""
import datetime as dt, gzip, json, os, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

COPAS = ['uefa.champions', 'uefa.champions_qual', 'uefa.europa', 'uefa.europa_qual', 'uefa.europa.conf', 'uefa.europa.conf_qual',
         'eng.fa', 'eng.league_cup', 'esp.copa_del_rey', 'ger.dfb_pokal', 'ita.coppa_italia', 'fra.coupe_de_france', 'ned.cup',
         'por.taca.portugal', 'por.liga_cup', 'sco.tennents', 'sco.cis', 'bel.cup', 'tur.cup', 'gre.cup',
         'bra.copa_do_brazil', 'conmebol.libertadores', 'conmebol.sudamericana', 'concacaf.champions']
LIGAS = ['eng.2', 'eng.3', 'eng.4', 'eng.5', 'sco.1', 'sco.2', 'sco.3', 'sco.4', 'esp.2', 'ita.1', 'ita.2', 'fra.1', 'fra.2',
         'ger.1', 'ger.2', 'ned.1', 'ned.2', 'bel.1', 'gre.1', 'tur.1', 'por.1', 'mex.1', 'usa.1', 'arg.1', 'bra.1']
SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/{s}/scoreboard?dates={d}&limit=300'
CORE = 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/{s}/events/{e}/competitions/{e}/odds?limit=50'
CLAVE = ('leg', 'playoff', 'play-off', 'final', 'semifinal', 'quarterfinal', 'aggregate', 'promotion', 'relegation', 'liguilla')


def get(u, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (research)'}), timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                return {'_err': e.code}
            time.sleep(2 + 3 * i)
        except Exception:
            time.sleep(2 + 3 * i)
    return None


def limpia(o):
    if isinstance(o, dict):
        return {k: limpia(v) for k, v in o.items() if k not in ('$ref', 'links', 'bettingOdds', 'team', 'propBets')}
    if isinstance(o, list):
        return [limpia(x) for x in o]
    return o


def fila(slug, ev):
    c = (ev.get('competitions') or [{}])[0]
    eq = {t.get('homeAway'): t for t in c.get('competitors', [])}
    if 'home' not in eq or 'away' not in eq:
        return None
    notas = [n.get('headline', '') for n in (c.get('notes') or []) + (ev.get('notes') or []) if isinstance(n, dict)]
    st = (ev.get('status') or {}).get('type') or {}

    def e(t):
        tm = t.get('team') or {}
        return {'id': tm.get('id'), 'nom': tm.get('displayName'), 'g': t.get('score'), 'pen': t.get('shootoutScore'),
                'gana': t.get('winner')}
    goles = []
    for d in c.get('details') or []:
        if d.get('scoringPlay'):
            goles.append({'eq': (d.get('team') or {}).get('id'), 'min': (d.get('clock') or {}).get('displayValue'),
                          'og': d.get('ownGoal'), 'so': d.get('shootout')})
    ser = c.get('series')
    return {'slug': slug, 'id': ev.get('id'), 'fecha': ev.get('date'), 'temp': (ev.get('season') or {}).get('year'),
            'h': e(eq['home']), 'a': e(eq['away']), 'fin': st.get('completed'), 'estado': st.get('name'),
            'neutral': c.get('neutralSite'), 'notas': [n for n in notas if n], 'goles': goles,
            'serie': limpia(ser) if ser else None}


def dia(arg):
    slug, d = arg
    j = get(SITE.format(s=slug, d=d.strftime('%Y%m%d')))
    if j is None or '_err' in j:
        return slug, d, None
    return slug, d, [f for f in (fila(slug, ev) for ev in (j.get('events') or [])) if f]


def odds(f):
    o = get(CORE.format(s=f['slug'], e=f['id']), tries=3)
    f['odds'] = [limpia(it) for it in (o or {}).get('items') or []]
    return f


def main():
    out = sys.argv[1]
    d0 = dt.date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else dt.date(2017, 7, 1)
    d1 = dt.date.fromisoformat(sys.argv[3]) if len(sys.argv) > 3 else dt.date.today() - dt.timedelta(days=1)
    dias = [d0 + dt.timedelta(days=i) for i in range((d1 - d0).days + 1)]
    filas = {}
    t0 = time.time()
    for grupo, liga in ((COPAS, False), (LIGAS, True)):
        for slug in grupo:
            dd = [d for d in dias if (not liga) or slug in ('mex.1', 'arg.1', 'bra.1', 'usa.1') or d.month in (5, 6, 7)]
            prueba = [dia((slug, d)) for d in dd[-400::40]]
            if all(r[2] is None for r in prueba):
                print(f'{slug}: no responde (400/404), se omite', flush=True)
                continue
            n0 = len(filas); vacios = 0
            with ThreadPoolExecutor(12) as ex:
                for s_, d, rows in ex.map(dia, [(slug, d) for d in dd]):
                    if rows is None:
                        vacios += 1
                        continue
                    for r in rows:
                        if liga and not any(k in ' '.join(r['notas']).lower() for k in CLAVE):
                            continue
                        if r['fin']:
                            filas[(slug, r['id'])] = r
            print(f'{slug}: {len(filas) - n0} partidos ({len(dd)} días, {vacios} sin respuesta) · {time.time() - t0:.0f}s', flush=True)
    todas = list(filas.values())
    print(f'Total partidos: {len(todas)}; pidiendo cuotas…', flush=True)
    with ThreadPoolExecutor(12) as ex, gzip.open(out, 'wt') as fo:
        for i, f in enumerate(ex.map(odds, todas)):
            fo.write(json.dumps(f, ensure_ascii=False) + '\n')
            if i % 2000 == 0:
                print(f'  cuotas {i}/{len(todas)} · {time.time() - t0:.0f}s', flush=True)
    print('hecho', time.time() - t0)


if __name__ == '__main__':
    main()
