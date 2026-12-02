"""Construye features pre-partido (solo con partidos anteriores) para ATP+WTA 2025-2026.
Uso: python3 features.py <carpeta_csv> <salida.pkl>
Cada partido se reordena en jugador A/B por hash del id (simetrico, sin fuga winner/loser)."""
import sys, hashlib, math
from collections import defaultdict, deque
import numpy as np, pandas as pd

SRC, OUT = sys.argv[1], sys.argv[2]
dfs = []
for tour in ("atp", "wta"):
    for y in (2025, 2026):
        d = pd.read_csv(f"{SRC}/{tour}_{y}.csv", low_memory=False); d["tour"] = tour; dfs.append(d)
d = pd.concat(dfs, ignore_index=True)
d["t"] = pd.to_datetime(d.start_time_utc, utc=True)
d = d.sort_values(["t", "match_num"]).reset_index(drop=True)
d["surface"] = d.surface.fillna("Hard")

def h(s): return int(hashlib.md5(s.encode()).hexdigest()[:8], 16)
lg = lambda p: math.log(p / (1 - p))

# estado por jugador
ELO = defaultdict(lambda: 1500.0); ELOS = defaultdict(lambda: 1500.0)
NM = defaultdict(int); NMS = defaultdict(int)
MKT = {}  # rating de mercado (logit) online
hist = defaultdict(lambda: deque(maxlen=30))  # (t, win, minutes, resid_mkt, spw, rpw, ret_flag, sets_played)
H2H = defaultdict(int)
EMA_DRIFT = defaultdict(float)  # media movil de (close-open) del jugador: el mercado lo "mueve" a favor?

def kf(n): return 250.0 / ((n + 5) ** 0.4)

rows = []
for r in d.itertuples(index=False):
    w, l = r.winner_id, r.loser_id
    a_is_w = h(r.match_id + w) < h(r.match_id + l)
    A, B = (w, l) if a_is_w else (l, w)
    t = r.t; s = r.surface
    pw_close = r.winner_close_prob; pw_open = r.winner_open_prob
    f = dict(match_id=r.match_id, t=t, tour=r.tour, surface=s, level=r.tourney_level, rnd=r.round, best_of=r.best_of,
             tourney=r.tourney_name, y=int(a_is_w), A=A, B=B,
             nameA=r.winner_name if a_is_w else r.loser_name, nameB=r.loser_name if a_is_w else r.winner_name)
    if pd.notna(pw_close):
        pa = pw_close if a_is_w else 1 - pw_close; po = pw_open if a_is_w else 1 - pw_open
        f.update(pA_close=pa, pA_open=po,
                 bestA=r.winner_best_close_odds if a_is_w else r.loser_best_close_odds,
                 bestB=r.loser_best_close_odds if a_is_w else r.winner_best_close_odds,
                 fairA=r.winner_close_fair_odds if a_is_w else r.loser_close_fair_odds,
                 fairB=r.loser_close_fair_odds if a_is_w else r.winner_close_fair_odds)
    for P, tag in ((A, "A"), (B, "B")):
        f[f"elo{tag}"] = ELO[P]; f[f"elos{tag}"] = ELOS[(P, s)]; f[f"n{tag}"] = NM[P]; f[f"ns{tag}"] = NMS[(P, s)]
        f[f"mkt{tag}"] = MKT.get(P, np.nan); f[f"drift{tag}"] = EMA_DRIFT[P]
        H = hist[P]
        f[f"m7{tag}"] = sum(1 for x in H if (t - x[0]).days < 7)
        f[f"m14{tag}"] = sum(1 for x in H if (t - x[0]).days < 14)
        f[f"min7{tag}"] = sum((x[2] or 0) for x in H if (t - x[0]).days < 7)
        f[f"days{tag}"] = (t - H[-1][0]).total_seconds() / 86400 if H else 60
        f[f"lastmin{tag}"] = (H[-1][2] or np.nan) if H else np.nan
        f[f"lastret{tag}"] = H[-1][6] if H else 0
        f[f"rets{tag}"] = sum(x[6] for x in H)
        last10 = list(H)[-10:]
        f[f"form10{tag}"] = np.mean([x[1] for x in last10]) if last10 else np.nan
        rs = [x[3] for x in last10 if x[3] is not None]
        f[f"resid10{tag}"] = np.mean(rs) if rs else np.nan
        sp = [x[4] for x in H if x[4] is not None]; rp = [x[5] for x in H if x[5] is not None]
        f[f"spw{tag}"] = np.mean(sp[-20:]) if len(sp) >= 3 else np.nan
        f[f"rpw{tag}"] = np.mean(rp[-20:]) if len(rp) >= 3 else np.nan
    f["ageA"], f["ageB"] = (r.winner_age, r.loser_age) if a_is_w else (r.loser_age, r.winner_age)
    f["htA"], f["htB"] = (r.winner_ht, r.loser_ht) if a_is_w else (r.loser_ht, r.winner_ht)
    f["h2h"] = H2H[(A, B)] - H2H[(B, A)]
    tn = str(r.tourney_name).lower()
    cA = str(r.winner_country if a_is_w else r.loser_country).lower(); cB = str(r.loser_country if a_is_w else r.winner_country).lower()
    f["homeA"] = int(len(cA) > 3 and cA in tn); f["homeB"] = int(len(cB) > 3 and cB in tn)
    rows.append(f)
    # ---- actualizar con el resultado ----
    sc = str(r.score); ret = int(any(k in sc for k in ("RET", "W/O", "DEF")))
    wo = "W/O" in sc
    if not wo:
        e = 1 / (1 + 10 ** ((ELO[l] - ELO[w]) / 400)); ELO[w] += kf(NM[w]) * (1 - e); ELO[l] -= kf(NM[l]) * (1 - e)
        es = 1 / (1 + 10 ** ((ELOS[(l, s)] - ELOS[(w, s)]) / 400))
        ELOS[(w, s)] += kf(NMS[(w, s)]) * (1 - es); ELOS[(l, s)] -= kf(NMS[(l, s)]) * (1 - es)
        NM[w] += 1; NM[l] += 1; NMS[(w, s)] += 1; NMS[(l, s)] += 1
        H2H[(w, l)] += 1
    if pd.notna(pw_close) and 0.01 < pw_close < 0.99:
        target = lg(pw_close); rw = MKT.get(w, 0.0); rl = MKT.get(l, 0.0)
        err = target - (rw - rl); eta = 0.35
        MKT[w] = rw + eta * err; MKT[l] = rl - eta * err
        dr = pw_close - pw_open
        EMA_DRIFT[w] = 0.8 * EMA_DRIFT[w] + 0.2 * dr; EMA_DRIFT[l] = 0.8 * EMA_DRIFT[l] - 0.2 * dr
    def sv(p):  # serve pts won, return pts won
        o = "l" if p == "w" else "w"
        try:
            spw = (getattr(r, f"{p}_1stWon") + getattr(r, f"{p}_2ndWon")) / getattr(r, f"{p}_svpt")
            rpw = 1 - (getattr(r, f"{o}_1stWon") + getattr(r, f"{o}_2ndWon")) / getattr(r, f"{o}_svpt")
            return (spw, rpw) if np.isfinite(spw) and np.isfinite(rpw) else (None, None)
        except (TypeError, ZeroDivisionError): return (None, None)
    if not wo:
        mins = r.minutes if pd.notna(r.minutes) else None
        for P, win, p in ((w, 1, "w"), (l, 0, "l")):
            res = None
            if pd.notna(pw_close): res = (win - (pw_close if win else 1 - pw_close))
            spw, rpw = sv(p)
            hist[P].append((t, win, mins, res, spw, rpw, int(ret and not win), 0))

F = pd.DataFrame(rows)
F.to_pickle(OUT); print(F.shape, F.t.min(), F.t.max())
