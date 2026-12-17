"""Catálogo de TODOS los eventos de deportes cerrados de Polymarket desde DESDE (por defecto 2024-01-01) con sus mercados
y la liquidación oficial (outcomePrices finales). Barre gamma /events/keyset con la etiqueta Sports (tag 1) y, además,
cada serie de /sports (para no perder esports u otras series sin la etiqueta).

Salida: catalogo.jsonl.gz, una línea por evento:
  {"ev":id,"t":título,"slug":…,"dep":grupo,"serie":slug_serie,"ini":inicio_unix,"fin":fin_unix,"partido":bool,
   "m":[{"id":id_mercado,"cid":conditionId,"q":pregunta,"mt":sportsMarketType,"l":línea,"lados":[a,b],
         "res":[precio_final_a,precio_final_b],"v":volumen,"fee":[rate,exponente]|null,"neg":negRisk,"gi":inicio_partido}]}
y un resumen por mes y deporte (eventos, mercados, volumen). Uso: python3 catalogo.py <salida.jsonl.gz> [desde]
"""
import sys, os, json, gzip, re, time, urllib.parse, collections, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import G, http, arr, ts, mes

OUT = sys.argv[1]
DESDE = ts((sys.argv[2] if len(sys.argv) > 2 else '2024-01-01') + 'T00:00:00Z')
T0 = time.time()

GRUPOS = [('esports', r'cs2|csgo|counter|league-of-legends|\blol\b|lol-|dota|valorant|r6|rainbow|overwatch|call-of-duty|\bcod\b|rocket-league|mlbb|honor-of-kings|pubg|apex|starcraft|esport|fortnite|halo|deadlock|kog'),
          ('nfl', r'\bnfl\b|^nfl|nfl-|super-bowl'), ('ncaaf', r'ncaaf|cfb|college-football'), ('ncaab', r'ncaab|cbb|college-basketball|march-madness|wcbb|ncaaw'),
          ('nba', r'\bnba\b|^nba|nba-|wnba'), ('nhl', r'\bnhl\b|^nhl|nhl-|hockey|khl|shl|ahl'), ('mlb', r'\bmlb\b|^mlb|mlb-|baseball|kbo|npb|world-series'),
          ('tenis', r'tennis|atp|wta|wimbledon|roland|us-open-tennis|australian-open'), ('ufc', r'ufc|mma|boxing|boxeo|pfl|bellator|fight'),
          ('golf', r'golf|pga|masters|liv-|dp-world|ryder'), ('f1', r'\bf1\b|^f1|f1-|formula|nascar|indycar|motogp|racing'),
          ('criquet', r'cricket|ipl|t20|odi|test-match|bbl|psl'),
          ('futbol', r'soccer|football|epl|premier|la-liga|laliga|serie-a|bundesliga|ligue|mls|uefa|ucl|uel|champions|europa|fifa|world-cup|copa|liga|eredivisie|primeira|efl|fa-cup|carabao|concacaf|libertadores|sudamericana|j-league|k-league|saudi|a-league|super-lig|scottish|brasileir|argentin|mex|liga-mx|eurocopa|euro-20|nations-league|friendly|club-world|afcon|asian-cup|chn|jpn|kor|bra|arg|ned|por|tur|bel|aut|sui|den|nor|swe|pol|cze|gre|rou|cro|srb|ukr|rus|sco')]


def grupo(*txt):
    s = ' '.join(str(x or '').lower() for x in txt)
    for g, rx in GRUPOS:
        if re.search(rx, s): return g
    return 'otros'


def num(x):
    try: return float(x)
    except Exception: return None


def evento(ev):
    ini = ts(ev.get('startTime')) or ts(ev.get('startDate'))
    fin = ts(ev.get('closedTime')) or ts(ev.get('endDate'))
    if not (fin or ini) or (fin or ini) < DESDE: return None
    ser = next((s.get('slug') for s in ev.get('series') or [] if isinstance(s, dict) and s.get('slug')), None)
    tags = [t.get('slug') for t in ev.get('tags') or [] if isinstance(t, dict) and t.get('slug') not in (None, 'sports', 'games')]
    ms = []
    for m in ev.get('markets') or []:
        lados, res = arr(m.get('outcomes')), arr(m.get('outcomePrices'))
        if len(lados) != 2 or len(res) != 2 or not m.get('conditionId'): continue
        try: res = [float(x) for x in res]
        except Exception: continue
        if not (max(res) >= 0.99 or res == [0.5, 0.5]): continue          # solo liquidados (incluye 50/50 = nulo)
        fs = m.get('feeSchedule') if isinstance(m.get('feeSchedule'), dict) else None
        fee = [num(fs.get('rate')), num(fs.get('exponent')) or 1] if (m.get('feesEnabled') and fs and num(fs.get('rate'))) else None
        ms.append(dict(id=int(m['id']), cid=m['conditionId'], q=m.get('question'), mt=m.get('sportsMarketType') or None, l=num(m.get('line')),
                       lados=lados, res=res, v=round(num(m.get('volumeNum') or m.get('volume')) or 0), fee=fee, neg=bool(m.get('negRisk')),
                       gi=ts(m.get('gameStartTime')), g=m.get('groupItemTitle') or None))
    if not ms: return None
    partido = any(x['gi'] for x in ms) or bool(re.search(r'\bvs\.?\b|\bv\b| @ ', str(ev.get('title')), re.I))
    gi = min([x['gi'] for x in ms if x['gi']] or [ini or fin])
    return dict(ev=int(ev['id']), t=ev.get('title'), slug=ev.get('slug'), dep=grupo(ser, ev.get('slug'), ' '.join(tags[:4]), ev.get('title')), serie=ser,
                ini=gi if partido else ini, fin=fin, partido=partido, m=ms)


def barrer(base):
    cur, out, pag = None, [], 0
    while True:
        js = http(base + (f'&after_cursor={urllib.parse.quote(str(cur))}' if cur else ''), ritmo=False)
        if js is None: print('  fallo en', base[:90], 'página', pag, flush=True); break
        lote = js.get('events') if isinstance(js, dict) else js
        cur = js.get('next_cursor') if isinstance(js, dict) else None
        pag += 1
        for ev in lote or []:
            e = evento(ev)
            if e: out.append(e)
        if not cur or not lote: break
    return out, pag


eventos = {}
FILTRO = f"&end_date_min={os.environ['FIN_DESDE']}T00:00:00Z" if os.environ.get('FIN_DESDE') else ''
lote, pag = barrer(f'{G}/events/keyset?tag_id=1&closed=true&limit=100{FILTRO}')
for e in lote: eventos[e['ev']] = e
print(f'tag Sports: {len(lote)} eventos desde {sys.argv[2] if len(sys.argv) > 2 else "2024-01-01"} · {pag} páginas · {time.time()-T0:.0f}s', flush=True)
sports = http(f'{G}/sports', ritmo=False) or []
series = sorted({x.strip() for sp in sports for x in str(sp.get('series') or '').split(',') if x.strip()})
print('series en /sports:', len(series), flush=True)
nuevas = collections.Counter()
with cf.ThreadPoolExecutor(8) as ex:
    for s, (lote, pag) in zip(series, ex.map(lambda s: barrer(f'{G}/events/keyset?series_id={s}&closed=true&limit=100{FILTRO}'), series)):
        for e in lote:
            if e['ev'] not in eventos: eventos[e['ev']] = e; nuevas[e['dep']] += 1
print('eventos añadidos por las series (no tenían la etiqueta Sports):', dict(nuevas), '·', f'{time.time()-T0:.0f}s', flush=True)

evs = sorted(eventos.values(), key=lambda e: e['ini'] or e['fin'] or 0)
with gzip.open(OUT, 'wt') as f:
    for e in evs: f.write(json.dumps(e, ensure_ascii=False, separators=(',', ':')) + '\n')
res = collections.defaultdict(lambda: [0, 0, 0.0, 0])
for e in evs:
    k = (mes(e['ini'] or e['fin']), e['dep'] if e['partido'] else 'futuros')
    r = res[k]; r[0] += 1; r[1] += len(e['m']); r[2] += sum(m['v'] for m in e['m']); r[3] += sum(1 for m in e['m'] if m['fee'])
print(f'\nTOTAL: {len(evs)} eventos · {sum(len(e["m"]) for e in evs)} mercados · volumen {sum(m["v"] for e in evs for m in e["m"])/1e9:.2f} mil M$', flush=True)
pm = collections.defaultdict(lambda: [0, 0, 0.0, 0])
pd = collections.defaultdict(lambda: [0, 0, 0.0, 0])
for (m_, d), r in res.items():
    for agg, k in ((pm, m_), (pd, d)):
        for i in range(4): agg[k][i] += r[i]
print('\nPor mes: eventos · mercados · volumen (M$) · mercados con comisión')
for k in sorted(pm): print(f'  {k} {pm[k][0]:7d} {pm[k][1]:8d} {pm[k][2]/1e6:10.1f} {pm[k][3]:7d}')
print('\nPor deporte:')
for k, r in sorted(pd.items(), key=lambda x: -x[1][2]): print(f'  {k:10s} {r[0]:7d} {r[1]:8d} {r[2]/1e6:10.1f} {r[3]:7d}')
print('\nTipos de mercado (top 40):')
tc = collections.Counter(m['mt'] for e in evs for m in e['m'])
print('  ', tc.most_common(40))
print('\nseries sin grupo (otros, top 40):', collections.Counter(e['serie'] or (e['slug'] or '')[:20] for e in evs if e['dep'] == 'otros').most_common(40))
