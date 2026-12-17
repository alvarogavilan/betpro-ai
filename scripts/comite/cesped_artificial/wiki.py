"""Césped artificial por estadio desde Wikipedia (en, y nl/de por enlaces entre idiomas). Solo lectura de la API pública.
Para cada (país, equipo) de football-data: busca el artículo del club (plantilla Infobox football club), toma el campo
«ground», abre el artículo del estadio y guarda: campo «surface», dimensiones, frases con palabras de superficie y años,
y lo mismo en nl/de (kunstgras/natuurgras, Kunstrasen/Naturrasen). Uso: python3 -I wiki.py equipos.json salida.jsonl
"""
import sys, json, re, time, urllib.request, urllib.parse

UA = {'User-Agent': 'research-script/1.0 (football pitch surface study; contact via repo)'}
API = 'https://{}.wikipedia.org/w/api.php'


T0 = time.time(); NREQ = [0, 0]


def api(lang, **p):
    p.update(format='json', formatversion=2, maxlag=5)
    url = API.format(lang) + '?' + urllib.parse.urlencode(p)
    for i in range(4):
        NREQ[0] += 1
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
                time.sleep(0.15)
                return json.load(r)
        except Exception as e:
            NREQ[1] += 1
            print('  error', lang, str(e)[:120], flush=True)
            time.sleep(3 * (i + 1))
    return {}


def wikitext(lang, title):
    j = api(lang, action='parse', page=title, prop='wikitext|langlinks', redirects=1)
    p = j.get('parse') or {}
    return p.get('title'), p.get('wikitext', ''), {l['lang']: l['title'] for l in p.get('langlinks', [])}


def campo(wt, nombres):
    for n in nombres:
        m = re.search(r'\|\s*' + n + r'\s*=([^\n]*(?:\n(?!\s*\|)[^\n]*)*)', wt, re.I)
        if m and m.group(1).strip():
            return m.group(1).strip()[:600]
    return ''


KW = {'en': r'artificial|synthetic|plastic|astro|3G|4G|hybrid|grass|turf|surface|pitch was',
      'nl': r'kunstgras|natuurgras|hybride|grasmat',
      'de': r'kunstrasen|naturrasen|hybridrasen|rasen'}


def frases(wt, lang):
    t = re.sub(r'<ref[^>]*/>|<ref.*?</ref>', '', wt, flags=re.S)
    t = re.sub(r'\{\{[^{}]*\}\}', '', t)
    out = []
    for s in re.split(r'(?<=[.!?])\s+|\n', t):
        if re.search(KW[lang], s, re.I) and len(s) < 600:
            out.append(s.strip())
    return out[:25]


def enlace(s):
    m = re.search(r'\[\[([^\]|#]+)', s)
    return m.group(1).strip() if m else ''


def main():
    eq = json.load(open(sys.argv[1]))
    fo = open(sys.argv[2], 'w')
    cache = {}
    for pais, team in eq:
        r = {'pais': pais, 'team': team}
        if time.time() - T0 > 85 * 60:
            print('tiempo agotado', flush=True); break
        j = api('en', action='query', generator='search', gsrsearch=f'{team} {pais} football club', gsrlimit=3,
                prop='revisions', rvprop='content', rvslots='main')
        pags = sorted(j.get('query', {}).get('pages', []), key=lambda x: x.get('index', 9))
        if not pags:
            fo.write(json.dumps(r, ensure_ascii=False) + '\n'); continue
        def wtx(pg):
            try: return pg['revisions'][0]['slots']['main']['content']
            except Exception: return ''
        elegido = next((pg for pg in pags if 'Infobox football club' in wtx(pg)), pags[0])
        club, wt = elegido['title'], wtx(elegido)
        r['club'] = club; r['club_alt'] = [x['title'] for x in pags if x is not elegido]
        g = campo(wt, ['ground', 'stadium'])
        r['ground_raw'] = g
        r['club_frases'] = frases(wt, 'en')[:12]
        est = enlace(g)
        if est:
            if est not in cache:
                st, swt, ll = wikitext('en', est)
                d = {'stadium': st, 'surface': campo(swt, ['surface']), 'dims': campo(swt, ['dimensions', 'field_size', 'size']),
                     'opened': campo(swt, ['opened']), 'renovated': campo(swt, ['renovated', 'expanded']), 'frases_en': frases(swt, 'en')}
                for lg in ('nl', 'de'):
                    if lg in ll:
                        _, lwt, _ = wikitext(lg, ll[lg])
                        d['titulo_' + lg] = ll[lg]
                        d['campo_' + lg] = campo(lwt, ['ondergrond', 'veld', 'Spielfläche', 'Belag', 'Rasen', 'oberfläche'])
                        d['frases_' + lg] = frases(lwt, lg)
                cache[est] = d
            r.update(cache[est])
        fo.write(json.dumps(r, ensure_ascii=False) + '\n'); fo.flush()
        print(f'[{NREQ[0]} req, {NREQ[1]} err, {time.time()-T0:.0f}s]', pais, team, '→', r.get('club'), '|', r.get('stadium'), '|', (r.get('surface') or '')[:80], flush=True)


if __name__ == '__main__':
    main()
