#!/usr/bin/env python3
"""Especialista 🎾 Tenis ATP (gran cálculo, probado a ciegas 2024-2026: +25 %, 204 apuestas, z 2,69, 3 de 3 temporadas en verde).
Cada mañana: estado de cada jugador con TODOS los partidos ATP y challenger (TML, gratis en GitHub) → Elo general y por
superficie, experiencia, % de puntos ganados al saque y al resto (12 meses), ranking, cansancio y cara a cara; precio de
Pinnacle (The Odds API, plan gratuito); la logística exportada (src/datos/tenis_modelo.json) da la probabilidad real.
Pick si la cuota mínima (1,06 / p) es ≤ 4 y no supera en más de un 8 % la cuota justa de Pinnacle (Bet365 puede pagarla).
Solo biblioteca estándar de Python. Uso: python3 tenis_vivo.py <dir_tml> <modelo.json> <buzon.json>   (env THE_ODDS_API_KEY)"""
import sys, os, csv, json, math, re, unicodedata, glob, urllib.request, urllib.parse, gzip
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

def n(s): return re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower())
def clave(nombre):
    p = str(nombre).split(); return (n(' '.join(p[1:])) + '_' + n(p[0])[:1]) if len(p) > 1 else n(nombre)
def num(x):
    try: v = float(x); return None if math.isnan(v) else v
    except Exception: return None

class Estado:
    """Mismo cálculo que scripts/comite/gran_calculo/tenis.py (paridad comprobada en los tests)."""
    def __init__(self):
        self.ELO = defaultdict(lambda: 1500.0); self.ELOS = defaultdict(lambda: 1500.0); self.NJ = defaultdict(int)
        self.SV = defaultdict(deque); self.RT = defaultdict(deque); self.REC = defaultdict(lambda: deque(maxlen=30)); self.H2H = defaultdict(int)
        self.RANK = {}; self.NOMBRE = {}
    @staticmethod
    def k(nj): return 250 / (nj + 5) ** 0.4
    def pct(self, dq, f):
        A = B = 0.0
        for d, a, b in dq:
            if (f - d).days <= 365: A += a; B += b
        return A / B if B >= 200 else None
    def rasgos(self, a, b, sup, f):
        fat = lambda j: sum(1 for d in self.REC[j] if 0 <= (f - d).days <= 14)
        sa, sb, ra, rb = self.pct(self.SV[a], f), self.pct(self.SV[b], f), self.pct(self.RT[a], f), self.pct(self.RT[b], f)
        return dict(elo=self.ELO[a] - self.ELO[b], elos=self.ELOS[(a, sup)] - self.ELOS[(b, sup)], nj=min(self.NJ[a], 300) - min(self.NJ[b], 300),
                    sv=(sa - sb) if sa is not None and sb is not None else None, rt=(ra - rb) if ra is not None and rb is not None else None,
                    fat=fat(a) - fat(b), h2h=self.H2H[(a, b)] - self.H2H[(b, a)])
    def partido(self, r):
        f = datetime.strptime(r['tourney_date'], '%Y%m%d'); w, l, sup = r['winner_name'], r['loser_name'], r['surface']
        for j, rk in ((w, r.get('winner_rank')), (l, r.get('loser_rank'))):
            self.NOMBRE[clave(j)] = j
            if num(rk): self.RANK[j] = num(rk)
        pe = 1 / (1 + 10 ** ((self.ELO[l] - self.ELO[w]) / 400)); ka, kb = self.k(self.NJ[w]), self.k(self.NJ[l])
        self.ELO[w] += ka * (1 - pe); self.ELO[l] -= kb * (1 - pe)
        ps = 1 / (1 + 10 ** ((self.ELOS[(l, sup)] - self.ELOS[(w, sup)]) / 400)); self.ELOS[(w, sup)] += ka * (1 - ps); self.ELOS[(l, sup)] -= kb * (1 - ps)
        self.NJ[w] += 1; self.NJ[l] += 1; self.H2H[(w, l)] += 1; self.REC[w].append(f); self.REC[l].append(f)
        wsp, lsp = num(r.get('w_svpt')), num(r.get('l_svpt'))
        w1, w2, l1, l2 = num(r.get('w_1stWon')), num(r.get('w_2ndWon')), num(r.get('l_1stWon')), num(r.get('l_2ndWon'))
        if wsp and lsp and None not in (w1, w2, l1, l2):
            wsw, lsw = w1 + w2, l1 + l2
            self.SV[w].append((f, wsw, wsp)); self.SV[l].append((f, lsw, lsp)); self.RT[w].append((f, lsp - lsw, lsp)); self.RT[l].append((f, wsp - wsw, wsp))
            for j in (w, l):
                while self.SV[j] and (f - self.SV[j][0][0]).days > 400: self.SV[j].popleft()
                while self.RT[j] and (f - self.RT[j][0][0]).days > 400: self.RT[j].popleft()

def cargar(dir_tml):
    filas = []
    for fn in sorted(glob.glob(os.path.join(dir_tml, '*.csv'))):
        if not re.match(r'\d{4}(_challenger)?\.csv$', os.path.basename(fn)): continue
        with open(fn, encoding='utf-8', errors='replace') as fh: filas += [r for r in csv.DictReader(fh) if re.match(r'\d{8}$', r.get('tourney_date', ''))]
    filas.sort(key=lambda r: (r['tourney_date'], r['tourney_id'], int(num(r.get('match_num')) or 0)))
    E = Estado()
    for r in filas: E.partido(r)
    return E, filas

TIERRA = ('roland', 'french open', 'monte', 'madrid', 'rome', 'italian', 'barcelona', 'hamburg', 'buenos aires', 'rio', 'santiago', 'estoril',
          'munich', 'geneva', 'lyon', 'bastad', 'gstaad', 'umag', 'kitzbuhel', 'houston', 'marrakech', 'cordoba', 'bucharest', 'parma', 'cagliari')
HIERBA = ('wimbledon', 'queen', 'halle', 'hertogenbosch', 'stuttgart', 'eastbourne', 'mallorca', 'newport', 'london')
def superficie(titulo):
    t = titulo.lower()
    if any(x in t for x in TIERRA): return 'Clay', 1
    if any(x in t for x in HIERBA): return 'Grass', 2
    return 'Hard', 0

def prob(modelo, x):
    v = [x.get(k) for k in modelo['rasgos']]; z = modelo['intercepto']
    for c, val in zip(modelo['coef'], [0.0 if a is None else a for a in v] + [1.0 if a is None else 0.0 for a in v]): z += c * val
    return 1 - 1 / (1 + math.exp(-z))

def vector(E, a, b, sup, cod, f, pA):
    r = E.rasgos(a, b, sup, f); ra, rb = E.RANK.get(a), E.RANK.get(b)
    return {'logit_pinnacle_A': math.log(pA / (1 - pA)), 'X_rank': (math.log(rb) - math.log(ra)) if ra and rb else None, 'X_sup': cod,
            **{'X_' + k: v for k, v in r.items()}}

def odds_api(path, key, **q):
    u = f'https://api.the-odds-api.com/v4/{path}?' + urllib.parse.urlencode({'apiKey': key, **q})
    with urllib.request.urlopen(u, timeout=30) as r: return json.load(r), r.headers.get('x-requests-remaining')

POLY = 'https://gamma-api.polymarket.com'
def polymarket_eventos(serie=10365, fetch=None):
    """Partidos ATP abiertos de Polymarket (gratis, sin clave) con el mismo formato que The Odds API: el precio de Polymarket
    hace de «precio justo» (comprobado con oct-dic 2026: scripts/comite/tenis_poly). La cuota de Bet365 se comprueba a mano."""
    def get(u):
        if fetch: return fetch(u)
        req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (betpro-biblioteca)', 'Accept': 'application/json', 'Accept-Encoding': 'gzip'})
        with urllib.request.urlopen(req, timeout=30) as r:   # desde el 6/12/2026 Polymarket exige gzip si limit > 50 (si no: 406)
            b = r.read(); return json.loads(gzip.decompress(b) if r.headers.get('Content-Encoding') == 'gzip' else b)
    out = []
    for off in range(0, 1000, 100):
        evs = get(f'{POLY}/events?series_id={serie}&closed=false&limit=100&offset={off}')
        for ev in evs:
            m = next((x for x in ev.get('markets', []) if x.get('sportsMarketType') == 'moneyline'), None)
            if not m: continue
            try: eq, pr = json.loads(m['outcomes']) if isinstance(m['outcomes'], str) else m['outcomes'], [float(x) for x in (json.loads(m['outcomePrices']) if isinstance(m['outcomePrices'], str) else m['outcomePrices'])]
            except Exception: continue
            ini = m.get('gameStartTime') or ev.get('startTime') or ev.get('startDate')
            if len(eq) != 2 or len(pr) != 2 or not ini or not all(0.03 < x < 0.97 for x in pr): continue
            ini = str(ini).replace(' ', 'T'); ini = ini if ini.endswith('Z') or '+' in ini[10:] else ini + 'Z'
            out.append(dict(id='poly' + str(ev.get('id')), commence_time=ini.replace('+00:00', 'Z').replace('+00', 'Z'), home_team=eq[0], away_team=eq[1],
                            sport_title=(ev.get('title') or '').split(' - ', 1)[-1] or 'ATP', ref='Polymarket',
                            bookmakers=[dict(key='pinnacle', markets=[dict(key='h2h', outcomes=[dict(name=eq[0], price=1 / pr[0]), dict(name=eq[1], price=1 / pr[1])])])]))
        if len(evs) < 100: break
    return out

def picks(E, eventos, modelo, ahora):
    out = []
    for ev in eventos:
        bk = next((b for b in ev.get('bookmakers', []) if b['key'] == 'pinnacle'), None); mk = next((m for m in (bk or {}).get('markets', []) if m['key'] == 'h2h'), None)
        if not mk: continue
        pr = {o['name']: o['price'] for o in mk['outcomes']}; A, B = ev['home_team'], ev['away_team']
        if not (pr.get(A, 0) > 1 and pr.get(B, 0) > 1): continue
        ini = datetime.fromisoformat(ev['commence_time'].replace('Z', '+00:00'))
        if not (ahora < ini < ahora + timedelta(hours=36)): continue
        a, b = E.NOMBRE.get(clave(A)), E.NOMBRE.get(clave(B))
        if not a or not b: continue
        ia, ib = 1 / pr[A], 1 / pr[B]; pA = ia / (ia + ib)
        sup, cod = superficie(ev.get('sport_title', ''))
        f = ini.replace(tzinfo=None)
        p1 = prob(modelo, vector(E, a, b, sup, cod, f, pA)); p2 = 1 - prob(modelo, vector(E, b, a, sup, cod, f, 1 - pA))
        p = (p1 + p2) / 2
        for jug, riv, pj, pp, nom in ((a, b, p, pA, A), (b, a, 1 - p, 1 - pA, B)):
            qmin = math.ceil((1 + modelo['umbral']) / pj * 100) / 100
            # Regla probada (scripts/comite/tenis_poly): solo si Bet365, que suele pagar ≈ 6 % menos que el precio justo de
            # referencia, llega a la cuota mínima. Sin esto salían decenas de picks imposibles de cobrar (6/12/2026: 52, ninguno válido).
            margen = float(os.environ.get('TENIS_MARGEN_CASA', '0.06'))
            if qmin <= modelo['cuota_max'] and qmin <= modelo['ratio_max_pinnacle'] / pp and (1 - margen) / pp >= qmin:
                r = E.rasgos(jug, riv, sup, f)
                out.append(dict(tipo='tenis', id=ev['id'], torneo=ev.get('sport_title', 'ATP'), inicio=ev['commence_time'], jugador=nom, rival=riv,
                                cuotaMinima=qmin, p=round(pj, 4), pPinnacle=round(pp, 4), cuotaPinnacle=round(1 / pp, 2), valor=round(pj / pp - 1, 4),
                                superficie=sup, elo=round(r['elo']), partidos=E.NJ[jug], rank=E.RANK.get(jug), rankRival=E.RANK.get(riv), ref=ev.get('ref', 'Pinnacle')))
    return out

def main():
    dir_tml, fmod, buzon = sys.argv[1:4]
    key = os.environ.get('THE_ODDS_API_KEY', '')
    modelo = json.load(open(fmod)); E, filas = cargar(dir_tml); print(f'tenis: {len(filas)} partidos de TML, {len(E.NJ)} jugadores')
    if not key:  # gratis y sin clave: precio de Polymarket como referencia
        try: eventos = polymarket_eventos()
        except Exception as e: print(f'tenis Polymarket: {e}'); eventos = []
        ps = picks(E, eventos, modelo, datetime.now(timezone.utc))
        print(f'tenis (Polymarket, sin clave): {len(eventos)} partidos ATP abiertos, {len(ps)} picks')
        try: b = json.load(open(buzon))
        except Exception: b = []
        json.dump(b + ps, open(buzon, 'w'), ensure_ascii=False); return
    deportes, _ = odds_api('sports', key)   # gratis: no gasta créditos
    activos = [d['key'] for d in deportes if d['key'].startswith('tennis_atp') and d.get('active')]
    eventos = []
    for s in activos:
        try:
            evs, quedan = odds_api(f'sports/{s}/odds', key, regions='eu', markets='h2h', bookmakers='pinnacle', oddsFormat='decimal')
            for e in evs: e['sport_title'] = e.get('sport_title') or s
            eventos += evs; print(f'tenis {s}: {len(evs)} partidos · quedan {quedan} créditos')
            if quedan and int(quedan) < 60: print('tenis: pocos créditos, se para'); break
        except Exception as e: print(f'tenis {s}: {e}')
    ps = picks(E, eventos, modelo, datetime.now(timezone.utc))
    print(f'tenis: {len(activos)} torneos ATP activos, {len(eventos)} partidos con Pinnacle, {len(ps)} picks')
    try: b = json.load(open(buzon))
    except Exception: b = []
    json.dump(b + ps, open(buzon, 'w'), ensure_ascii=False)

if __name__ == '__main__': main()
