"""Tenis: biblioteca de saque/resto + estado del partido (resultado del 1er set) -> ¿quién gana el partido? y ¿total de juegos?
Datos: /tmp/claude-0/hf/tenis (Sackmann/Tennis Abstract + cuotas de cierre; CC BY-NC-SA). Sólo hay estadísticas por PARTIDO
(no por set ni punto a punto) y NO hay cuotas en directo: el "en juego" se aproxima con el marcador del 1er set.
Biblioteca (sólo partidos anteriores): % de puntos ganados al saque (SPW) y al resto (RPW), encogidos hacia la media del circuito.
Validación temporal: se ajusta con 2025 y se evalúa en 2026.
Uso: python3 tenis_biblioteca_en_juego.py <carpeta_tenis> <salida.json>
"""
import sys, json, math, re
from collections import defaultdict
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression, LinearRegression

D, OUT = sys.argv[1:3]
RNG = np.random.default_rng(3)
res = {}
for tour in ("atp", "wta"):
    df = pd.concat([pd.read_csv(f"{D}/{tour}_{y}.csv", low_memory=False) for y in (2025, 2026)])
    df["t"] = pd.to_datetime(df.start_time_utc, errors="coerce", utc=True)
    df = df.sort_values(["t", "match_num"]).reset_index(drop=True)
    sv = defaultdict(lambda: [0.0, 0.0, 0.0, 0.0, 0])   # jugador -> saque ganados, saque jugados, resto ganados, resto jugados, partidos
    tot = [0.0, 0.0]
    rows = []
    for r in df.itertuples():
        ok_stats = all(pd.notna(getattr(r, c)) for c in ("w_svpt", "w_1stWon", "w_2ndWon", "l_svpt", "l_1stWon", "l_2ndWon")) and r.w_svpt > 0 and r.l_svpt > 0
        sc = str(r.score)
        sets = re.findall(r"(\d+)-(\d+)", re.sub(r"\(\d+\)", "", sc))
        limpio = ok_stats and r.best_of == 3 and not re.search(r"RET|W/O|DEF|ABD|Def", sc, re.I) and len(sets) >= 2 and pd.notna(r.winner_close_prob)
        if limpio and tot[1] > 0:
            mu = tot[0] / tot[1]; A = 400.0   # 400 puntos ficticios de saque ~ 5-6 partidos
            def lib(pid):
                s = sv[pid]; return (s[0] + A * mu) / (s[1] + A), (s[2] + A * (1 - mu)) / (s[3] + A), s[4]
            sw, rw, nw = lib(r.winner_id); sl, rl, nl = lib(r.loser_id)
            g1w, g1l = int(sets[0][0]), int(sets[0][1])
            juegos = sum(int(a) + int(b) for a, b in sets)
            flip = RNG.random() < 0.5    # orientar al azar: A = ganador o perdedor
            pA = r.winner_close_prob if not flip else 1 - r.winner_close_prob
            s1 = (1 if g1w > g1l else -1) * (-1 if flip else 1)
            marg = (g1w - g1l) * (-1 if flip else 1)
            tb = 1 if max(g1w, g1l) == 7 and min(g1w, g1l) == 6 else 0
            dsv = (sw - sl) * (-1 if flip else 1); drw = (rw - rl) * (-1 if flip else 1)
            rows.append(dict(t=r.t, y=0 if flip else 1, pA=min(max(pA, .01), .99), s1=s1, marg=marg, tb=tb, dsv=dsv, drw=drw, n=min(nw, nl),
                             juegos=juegos, hold=sw + sl - 2 * mu, fav=abs(pA - 0.5)))
        if ok_stats:
            for pid, a, b, opp_pts, opp_won in ((r.winner_id, r.w_1stWon + r.w_2ndWon, r.w_svpt, r.l_svpt, r.l_1stWon + r.l_2ndWon),
                                                (r.loser_id, r.l_1stWon + r.l_2ndWon, r.l_svpt, r.w_svpt, r.w_1stWon + r.w_2ndWon)):
                s = sv[pid]; s[0] += a; s[1] += b; s[2] += opp_pts - opp_won; s[3] += opp_pts; s[4] += 1
            tot[0] += r.w_1stWon + r.w_2ndWon + r.l_1stWon + r.l_2ndWon; tot[1] += r.w_svpt + r.l_svpt
    R = pd.DataFrame(rows); R = R[R.n >= 8]
    R["L"] = np.log(R.pA / (1 - R.pA))
    tr, te = R.t < pd.Timestamp("2026-01-01", tz="UTC"), R.t >= pd.Timestamp("2026-01-01", tz="UTC")
    ll = lambda y, p: float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean())
    out = dict(partidos_train=int(tr.sum()), partidos_test=int(te.sum()), logloss_test={})
    out["logloss_test"]["cierre prepartido (sin set)"] = round(ll(R.y[te], R.pA[te]), 4)
    for nombre, cols in {"cierre + 1er set": ["L", "s1"], "cierre + 1er set + margen/tiebreak": ["L", "s1", "marg", "tb"],
                         "cierre + 1er set + margen + biblioteca saque/resto": ["L", "s1", "marg", "tb", "dsv", "drw"],
                         "biblioteca + 1er set (sin cuota)": ["dsv", "drw", "s1", "marg", "tb"]}.items():
        m = LogisticRegression(max_iter=2000, C=10).fit(R.loc[tr, cols], R.y[tr]); p = m.predict_proba(R.loc[te, cols])[:, 1]
        out["logloss_test"][nombre] = round(ll(R.y[te], p), 4)
        R.loc[te, "p_" + nombre] = p
    # remontadas: favorito (≥65 % prepartido) que pierde el 1er set
    T = R[te].copy(); T["favA"] = T.pA >= 0.5
    T["pfav"] = np.where(T.favA, T.pA, 1 - T.pA); T["fav_gana"] = np.where(T.favA, T.y, 1 - T.y)
    T["fav_s1"] = np.where(T.favA, T.s1, -T.s1); T["fav_dsv"] = np.where(T.favA, T.dsv + T.drw, -(T.dsv + T.drw))
    k = "cierre + 1er set + margen/tiebreak"; T["pmod_fav"] = np.where(T.favA, T["p_" + k], 1 - T["p_" + k])
    rem = {}
    for etiqueta, sub in (("favorito ≥65 % pierde 1er set", T[(T.pfav >= .65) & (T.fav_s1 < 0)]),
                          ("… y además domina en biblioteca (tercio alto saque+resto)", T[(T.pfav >= .65) & (T.fav_s1 < 0) & (T.fav_dsv >= T.fav_dsv.quantile(2 / 3))]),
                          ("favorito ≥65 % gana 1er set", T[(T.pfav >= .65) & (T.fav_s1 > 0)])):
        if len(sub) >= 20:
            ac = sub.fav_gana.mean()
            rem[etiqueta] = dict(n=int(len(sub)), favorito_gana=round(100 * ac, 1), modelo_sin_biblioteca=round(100 * sub.pmod_fav.mean(), 1), cuota_justa=round(1 / ac, 2))
    out["remontadas_test"] = rem
    # total de juegos: ¿la biblioteca (dos buenos sacadores) explica juegos más allá de lo igualado que está el partido?
    lr = LinearRegression().fit(R.loc[tr, ["fav"]], R.juegos[tr]); res_te = R.juegos[te] - lr.predict(R.loc[te, ["fav"]])
    out["total_juegos"] = dict(media=round(float(R.juegos.mean()), 2), corr_residuo_vs_saque_combinado=round(float(np.corrcoef(res_te, R.hold[te])[0, 1]), 3))
    q = R.loc[te, "hold"].quantile([1 / 3, 2 / 3]).values
    out["total_juegos"]["por_tercio_saque"] = {n: round(float(R.loc[te & s, "juegos"].mean()), 2) for n, s in
                                               (("bajo", R.hold <= q[0]), ("medio", (R.hold > q[0]) & (R.hold <= q[1])), ("alto", R.hold > q[1]))}
    out["total_juegos"]["pct_mas_de_22.5_por_tercio"] = {n: round(100 * float((R.loc[te & s, "juegos"] > 22.5).mean()), 1) for n, s in
                                                        (("bajo", R.hold <= q[0]), ("alto", R.hold > q[1]))}
    res[tour] = out
    print(tour, json.dumps(out, ensure_ascii=False, indent=1))
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
