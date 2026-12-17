"""Tablas de estadios de los artículos de temporada de en.wikipedia que traen columna de superficie («Turf»/«Surface»/«Pitch»).
Guarda cada fila (equipo, estadio, superficie) con el título del artículo como fuente. Uso: python3 -I temporadas.py salida.jsonl"""
import sys, json, re, time, urllib.request, urllib.parse

UA = {'User-Agent': 'research-script/1.0 (football pitch surface study)'}


def api(**p):
    p.update(format='json', formatversion=2, maxlag=5)
    url = 'https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode(p)
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                time.sleep(0.3)
                return json.load(r)
        except Exception as e:
            print('error', str(e)[:100], flush=True); time.sleep(4 * (i + 1))
    return {}


def ws(y):  # 2012 → '2012–13'
    return f'{y}–{str(y + 1)[2:]}'


T = []
for y in range(2005, 2027):
    T += [('NOR', y, f'{y} Tippeligaen' if y <= 2016 else f'{y} Eliteserien'), ('SWE', y, f'{y} Allsvenskan'), ('FIN', y, f'{y} Veikkausliiga'),
          ('IRL', y, f'{y} League of Ireland Premier Division'), ('USA', y, f'{y} Major League Soccer season'), ('JPN', y, f'{y} J1 League'),
          ('CHN', y, f'{y} Chinese Super League'),
          ('DNK', y, f'{ws(y)} Danish Superliga'), ('SWZ', y, f'{ws(y)} Swiss Super League'), ('AUT', y, f'{ws(y)} Austrian Football Bundesliga'),
          ('RUS', y, f'{ws(y)} Russian Premier League'), ('N1', y, f'{ws(y)} Eredivisie'), ('POL', y, f'{ws(y)} Ekstraklasa'), ('ROU', y, f'{ws(y)} Liga I'),
          ('F1', y, f'{ws(y)} Ligue 1'), ('F2', y, f'{ws(y)} Ligue 2'),
          ('SC0', y, f'{ws(y)} Scottish Premiership' if y >= 2013 else f'{ws(y)} Scottish Premier League'),
          ('SC1', y, f'{ws(y)} Scottish Championship' if y >= 2013 else f'{ws(y)} Scottish First Division'),
          ('SC2', y, f'{ws(y)} Scottish League One' if y >= 2013 else f'{ws(y)} Scottish Second Division'),
          ('SC3', y, f'{ws(y)} Scottish League Two' if y >= 2013 else f'{ws(y)} Scottish Third Division'),
          ('EC', y, f'{ws(y)} National League' if y >= 2015 else f'{ws(y)} Football Conference'),
          ('E3', y, f'{ws(y)} EFL League Two' if y >= 2016 else f'{ws(y)} Football League Two'),
          ('E2', y, f'{ws(y)} EFL League One' if y >= 2016 else f'{ws(y)} Football League One')]


def limpiar(c):
    c = re.sub(r'<ref[^>]*/>|<ref.*?</ref>', '', c, flags=re.S)
    c = re.sub(r'\{\{(?:sortname\|)?([^{}|]*)[^{}]*\}\}', r'\1', c)
    c = re.sub(r'\[\[(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', c)
    c = re.sub(r"'''?|<[^>]+>", '', c)
    c = re.sub(r'^\s*(?:style|align|rowspan|colspan|class|data-sort-value)[^|]*\|', '', c)
    return c.strip()


def tablas(wt):
    for m in re.finditer(r'\{\|.*?\n\|\}', wt, flags=re.S):
        t = m.group(0)
        filas = re.split(r'\n\|-[^\n]*', t)
        cab = []
        for f in filas[:3]:
            h = re.findall(r'(?:^|\n)!([^\n]*)', f)
            for x in h:
                cab += [limpiar(z) for z in re.split(r'!!', x)]
        if not any(re.search(r'turf|surface|pitch', h, re.I) for h in cab): continue
        out = []
        for f in filas[1:]:
            celdas = []
            for linea in f.split('\n'):
                linea = linea.strip()
                if linea.startswith('|') and not linea.startswith('|}') and not linea.startswith('|+'):
                    celdas += [limpiar(z) for z in linea[1:].split('||')]
                elif linea.startswith('!'):
                    celdas += [limpiar(z) for z in linea[1:].split('!!')]
            if celdas: out.append(celdas)
        yield cab, out


fo = open(sys.argv[1], 'w')
for i in range(0, len(T), 40):
    lote = T[i:i + 40]
    j = api(action='query', titles='|'.join(t[2] for t in lote), prop='revisions', rvprop='content', rvslots='main', redirects=1)
    q = j.get('query', {})
    red = {r['from']: r['to'] for r in q.get('redirects', []) + q.get('normalized', [])}
    pags = {p['title']: p for p in q.get('pages', [])}
    for liga, y, tit in lote:
        t2 = red.get(tit, tit); t2 = red.get(t2, t2)
        p = pags.get(t2, {})
        try: wt = p['revisions'][0]['slots']['main']['content']
        except Exception: wt = ''
        n = 0
        for cab, filas in tablas(wt):
            fo.write(json.dumps({'liga': liga, 'temp': y, 'fuente': f'en.wikipedia: {t2}', 'cab': cab, 'filas': filas}, ensure_ascii=False) + '\n'); n += len(filas)
        print(liga, y, tit, '→', t2 if wt else '(no existe)', 'filas con superficie:', n, flush=True)
fo.close()
