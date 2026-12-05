"""Gran cálculo de tenis ATP + WTA 2013-2026, todas las combinaciones.
Cuotas: tennis-data (Bet365 y Pinnacle) 2013-2023 ATP/WTA y 2020-2026 ATP; WTA 2025-26 de minmaxxxer (cierre justo de muchas casas;
la cuota de Bet365 se aproxima con un 7 % de margen). Rasgos walk-forward de Sackmann (circuito + previas + challengers/ITF):
Elo, Elo por superficie, experiencia, % saque/resto 12 meses, cansancio, cara a cara, ranking, nivel, ronda, al mejor de 5.
Protocolo: entrenar con temporadas anteriores · ELEGIR 2019-2021 · CIEGO 2022-2026, y además por segmentos (circuito, superficie,
nivel, favorito/no favorito, franja de cuota) con contracción bayesiana para no fiarse de los segmentos con suerte.
Uso: python3 -I tenis_total.py <scratchpad> <salida.json>"""
import sys, os, glob, re, unicodedata, math, json
from collections import defaultdict, deque
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'gran_calculo'))
from motor import predecir, examinar, aprueba, stats
S, OUT = sys.argv[1:3]
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)
def n(s): return re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower())
def k_full(nombre):  # "Jessica Bouzas Maneiro" → bouzasmaneiro_j
    p = str(nombre).split(); return (n(' '.join(p[1:])) + '_' + n(p[0])[:1]) if len(p) > 1 else n(nombre)
def k_td(nombre):    # "Bouzas Maneiro J." → bouzasmaneiro_j
    p = str(nombre).strip().split(); return (n(' '.join(p[:-1])) + '_' + n(p[-1])[:1]) if len(p) > 1 else n(nombre)
B = os.path.join(S, 'main_wt/biblioteca_datos/tenis')

def rasgos(tour, archivos, desde=2012):
    M = pd.concat([pd.read_parquet(os.path.join(B, f)) for f in archivos], ignore_index=True)
    M['fecha'] = pd.to_datetime(M.tourney_date, errors='coerce')
    M = M.dropna(subset=['fecha', 'winner_name', 'loser_name']).sort_values(['fecha', 'tourney_id', 'match_num']).reset_index(drop=True)
    P(f'{tour}: Sackmann {len(M)} partidos {M.fecha.min().date()}..{M.fecha.max().date()}')
    ELO = defaultdict(lambda: 1500.0); ELOS = defaultdict(lambda: 1500.0); NJ = defaultdict(int)
    SV = defaultdict(deque); RT = defaultdict(deque); REC = defaultdict(lambda: deque(maxlen=30)); H2H = defaultdict(int)
    feat = {}; kE = lambda nj: 250 / (nj + 5) ** 0.4
    nivel_peso = {'G': 1.0, 'M': 1.0, 'P': 1.0, 'PM': 1.0, 'F': 1.0, 'A': 0.9, 'I': 0.9, 'D': 0.8, 'C': 0.7, 'Q': 0.6, 'S': 0.6, 'W': 0.5, '15': 0.5, '25': 0.55}
    for r in M.itertuples():
        w, l = r.winner_name, r.loser_name; sup = str(r.surface); f = r.fecha
        if f.year >= desde:
            def pct(dq):
                x = [(a, b) for (d, a, b) in dq if (f - d).days <= 365]; A = sum(a for a, b in x); Bb = sum(b for a, b in x)
                return A / Bb if Bb >= 200 else np.nan
            fat = lambda j: sum(1 for d in REC[j] if 0 <= (f - d).days <= 14)
            for a, b in ((w, l), (l, w)):
                feat[(k_full(a), k_full(b), f)] = dict(elo=ELO[a] - ELO[b], elos=ELOS[(a, sup)] - ELOS[(b, sup)], nj=min(NJ[a], 300) - min(NJ[b], 300),
                    sv=pct(SV[a]) - pct(SV[b]), rt=pct(RT[a]) - pct(RT[b]), fat=fat(a) - fat(b), h2h=H2H[(a, b)] - H2H[(b, a)])
        kp = nivel_peso.get(str(r.tourney_level), 0.6)
        pe = 1 / (1 + 10 ** ((ELO[l] - ELO[w]) / 400)); ka, kb = kE(NJ[w]) * kp, kE(NJ[l]) * kp
        ELO[w] += ka * (1 - pe); ELO[l] -= kb * (1 - pe)
        ps = 1 / (1 + 10 ** ((ELOS[(l, sup)] - ELOS[(w, sup)]) / 400)); ELOS[(w, sup)] += ka * (1 - ps); ELOS[(l, sup)] -= kb * (1 - ps)
        NJ[w] += 1; NJ[l] += 1; H2H[(w, l)] += 1; REC[w].append(f); REC[l].append(f)
        try:
            wsp, wsw = float(r.w_svpt), float(r.w_1stWon) + float(r.w_2ndWon); lsp, lsw = float(r.l_svpt), float(r.l_1stWon) + float(r.l_2ndWon)
            if wsp > 0 and lsp > 0 and not any(map(math.isnan, (wsp, lsp, wsw, lsw))):
                SV[w].append((f, wsw, wsp)); SV[l].append((f, lsw, lsp)); RT[w].append((f, lsp - lsw, lsp)); RT[l].append((f, wsp - wsw, wsp))
                for j in (w, l):
                    while SV[j] and (f - SV[j][0][0]).days > 400: SV[j].popleft()
                    while RT[j] and (f - RT[j][0][0]).days > 400: RT[j].popleft()
        except Exception: pass
    idx = defaultdict(list)
    for (a, b, f) in feat: idx[(a, b)].append(f)
    return feat, idx

def cuotas():
    C = pd.read_excel(os.path.join(S, 'tenis/combined.xlsx')); C['Date'] = pd.to_datetime(C.Date, errors='coerce')
    G = pd.concat([pd.read_excel(f) for f in sorted(glob.glob(os.path.join(S, 'ten/tg/gmalbert_tennis-predictions/data_files/20*.xlsx')))], ignore_index=True)
    G['Date'] = pd.to_datetime(G.Date, errors='coerce'); G['Tour'] = 'ATP'
    T = pd.concat([C[(C.Tour == 'WTA') | ((C.Tour == 'ATP') & (C.Date < '2020-01-01'))], G], ignore_index=True)
    for c in ('WRank', 'LRank', 'B365W', 'B365L', 'PSW', 'PSL', 'AvgW', 'AvgL', 'Best of'): T[c] = pd.to_numeric(T[c], errors='coerce')
    T = T.dropna(subset=['Date', 'B365W', 'B365L']); T = T[T.Comment.astype(str).str.startswith('Compl')]
    T['nivel'] = np.where(T.Tournament.astype(str).str.contains('Australian Open|French Open|Roland|Wimbledon|US Open'), 'G', '')
    T['bo'] = T['Best of'].fillna(3)
    # WTA 2025-26 (y ATP 2025-26 como comprobación cruzada no: ATP ya viene de tennis-data con Bet365 real)
    W = pd.concat([pd.read_parquet(f) for f in glob.glob(os.path.join(S, 'biblioteca_raw/hf/minmaxxxer__atp-wta-matches-with-odds/wta_matches_202*.parquet'))], ignore_index=True)
    W = W.dropna(subset=['winner_close_prob']); W = W[~W.score.astype(str).str.contains('RET|W/O|DEF', na=False)]
    pw = W.winner_close_prob.astype(float); W2 = pd.DataFrame(dict(Tour='WTA', Date=pd.to_datetime(W.start_time_utc, errors='coerce', utc=True).dt.tz_localize(None),
        Winner=W.winner_name, Loser=W.loser_name, Surface=W.surface, PSW=1 / pw, PSL=1 / (1 - pw), B365W=1 / (pw * 1.035), B365L=1 / ((1 - pw) * 1.035),
        WRank=np.nan, LRank=np.nan, **{'Best of': 3}, nivel=W.tourney_level.astype(str), bo=3, Round=W['round'].astype(str), Comment='Completed', aprox=1))
    T['aprox'] = 0
    T = pd.concat([T, W2.dropna(subset=['Date'])], ignore_index=True)
    return T

T = cuotas()
P('cuotas por circuito y año:\n' + T.groupby(['Tour', T.Date.dt.year]).size().unstack(0).fillna(0).astype(int).to_string())
F = {'ATP': rasgos('ATP', ['sackmann_atp_principal_1991_2026.parquet', 'sackmann_atp_qual_challenger_2000_2026.parquet']),
     'WTA': rasgos('WTA', ['sackmann_wta_principal_1991_2026.parquet', 'sackmann_wta_qual_itf_2010_2026.parquet'])}
filas = []; rng = np.random.default_rng(7); hits = defaultdict(int)
GS = ('Grand Slam',)
for r in T.itertuples():
    feat, idx = F[r.Tour]; a, b = k_td(r.Winner), k_td(r.Loser)
    fs = [f for f in idx.get((a, b), []) if -3 <= (r.Date - f).days <= 16]
    x = feat[(a, b, max(fs))] if fs else None; hits[r.Tour] += bool(fs)
    gira = rng.random() < 0.5; sg = -1 if gira else 1
    qa, qb = (r.B365L, r.B365W) if gira else (r.B365W, r.B365L)
    pa, pb = (r.PSL, r.PSW) if gira else (r.PSW, r.PSL)
    if not (pa > 1 and pb > 1): pa, pb = (r.AvgL, r.AvgW) if gira else (r.AvgW, r.AvgL)
    ia, ib = 1 / pa, 1 / pb; s = ia + ib
    niv = str(r.nivel)
    d = dict(f=r.Date, t=r.Date.year, y=1 if gira else 0, q_A=qa, q_B=qb, p_A=ia / s, p_B=ib / s, tour=r.Tour, sup=str(r.Surface), aprox=r.aprox,
             gs=int('Grand Slam' in niv or niv == 'G'), X_wta=int(r.Tour == 'WTA'),
             X_rank=(np.log(r.LRank) - np.log(r.WRank)) * sg if (r.WRank > 0 and r.LRank > 0) else np.nan,
             X_bo5=int(r.bo == 5))
    for k in ('elo', 'elos', 'nj', 'sv', 'rt', 'fat', 'h2h'): d['X_' + k] = (x[k] * sg) if x else np.nan
    filas.append(d)
X = pd.DataFrame(filas).dropna(subset=['p_A', 'q_A', 'q_B']); X = X[(X.q_A > 1) & (X.q_B > 1)].sort_values('f').reset_index(drop=True)
X = X[X.t >= 2013]
P(f'partidos con cuotas: {len(X)} · con rasgos ATP {hits["ATP"]} WTA {hits["WTA"]}')
feats = [c for c in X.columns if c.startswith('X_')]
Pr = predecir(X, ['A', 'B'], feats, t_min_train=2, min_train=4000, log=P, nombre='tenis')
Pr['sel'] = 'jugador'
# atributos del partido para segmentar
meta = X[['f', 'tour', 'sup', 'gs', 'aprox']].drop_duplicates('f')
Pr = Pr.merge(X[['f', 'tour', 'sup', 'gs', 'aprox']].groupby('f').first().reset_index(), on='f', how='left')
Pr.to_pickle(OUT.replace('.json', '_pred.pkl'))
res = {}
P('\n=== Todo junto (ATP + WTA) ===')
res.update(examinar(Pr, (2019, 2021), 2022, 'tenis todo', log=P))
for tour in ('ATP', 'WTA'):
    P(f'\n=== {tour} ==='); res.update(examinar(Pr[Pr.tour == tour], (2019, 2021), 2022, f'{tour}', log=P))
for sup in ('Hard', 'Clay', 'Grass'):
    for tour in ('ATP', 'WTA'):
        g = Pr[(Pr.tour == tour) & (Pr.sup == sup)]
        res.update(examinar(g, (2019, 2021), 2022, f'{tour} {sup}', log=P, nmin=80))
for tour in ('ATP', 'WTA'):
    res.update(examinar(Pr[(Pr.tour == tour) & (Pr.gs == 1)], (2019, 2021), 2022, f'{tour} Grand Slam', log=P, nmin=60))
    res.update(examinar(Pr[(Pr.tour == tour) & (Pr.q < 2)], (2019, 2021), 2022, f'{tour} favorito', log=P))
    res.update(examinar(Pr[(Pr.tour == tour) & (Pr.q >= 2)], (2019, 2021), 2022, f'{tour} no favorito', log=P))
ap = {k: v for k, v in res.items() if aprueba(v)}
P('\nAPRUEBAN (ciego z≥2, elegir z≥1,5, mayoría de temporadas verdes):', list(ap) or 'ninguna')
# contracción: cuántas combinaciones se probaron → umbral de Bonferroni aproximado
P(f'combinaciones examinadas: {len(res)} · z que exigiría Bonferroni al 5 %: {abs(__import__("statistics").NormalDist().inv_cdf(0.05 / max(1, len(res)))):.2f}')
json.dump(dict(familias=res, aprueban=ap, log=LOG), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
