"""Features pre-partido (solo información de fechas ANTERIORES) para NHL 2025-26 y MLB 2025.
Salida: features_nhl.parquet / features_mlb.parquet en este directorio.
Todas las estadísticas de equipo se calculan con partidos de fechas estrictamente anteriores (date_et < fecha del partido);
la línea de apertura del propio partido sí se usa (se conoce al apostar en apertura)."""
import numpy as np, pandas as pd, os
from collections import defaultdict, deque

OUT = os.path.dirname(os.path.abspath(__file__))
SRC = {"nhl": "/tmp/claude-0/hf/nhl-closing-odds-2025-26/nhl_2025_26_closing_odds.csv",
       "mlb": "/tmp/claude-0/hf/mlb-closing-odds-2025/mlb_2025_closing_odds.csv",
       # validación extra fuera de muestra (temporada siguiente, oct-nov 2026), solo para aplicar reglas congeladas
       "nhl2627": "/tmp/claude-0/hf/nhl-odds-2026-27/nhl_2026_27_odds.csv"}
logit = lambda p: np.log(p / (1 - p))


def build(sport):
    d = pd.read_csv(SRC[sport]).sort_values(["start_time_utc", "game_id"]).reset_index(drop=True)
    d["date"] = pd.to_datetime(d.date_et)
    K, HFA, MOVK = (8.0, 30.0, 1.0) if sport.startswith("nhl") else (4.0, 20.0, 0.5)
    elo = defaultdict(lambda: 1500.0)
    hist = defaultdict(list)  # team -> list of dicts (past games, team perspective)
    rows = []
    for day, g in d.groupby("date", sort=True):
        feats = []
        for _, r in g.iterrows():
            f = {}
            for side, t, o in (("h", r.home_team, r.away_team), ("a", r.away_team, r.home_team)):
                H = hist[t]
                f[f"{side}_gp"] = len(H)
                last = H[-1] if H else None
                rest = (day - last["date"]).days if last else 5
                f[f"{side}_rest"] = min(rest, 5)
                f[f"{side}_b2b"] = int(rest == 1)
                # 3 en 4 noches
                f[f"{side}_3in4"] = int(sum((day - x["date"]).days <= 3 for x in H[-3:]) >= 2) if H else 0
                # viaje: sede (equipo local) del último partido distinta a la sede actual
                f[f"{side}_travel"] = int(last is not None and last["venue"] != r.home_team)
                # partido nº de la serie (mismo rival, días consecutivos)
                s = 1
                for x in reversed(H):
                    if x["opp"] == o and x["venue"] == r.home_team and (day - x["date"]).days <= s + 1:
                        s += 1
                    else:
                        break
                f[f"{side}_series_g"] = min(s, 4)
                # streak de carretera / casa
                st = 0
                for x in reversed(H):
                    if x["home"] == (side == "h"):
                        st += 1
                    else:
                        break
                f[f"{side}_homeaway_streak"] = min(st, 10)
                for n in (5, 10, 20):
                    W = H[-n:]
                    f[f"{side}_gf{n}"] = np.mean([x["gf"] for x in W]) if W else np.nan
                    f[f"{side}_ga{n}"] = np.mean([x["ga"] for x in W]) if W else np.nan
                    f[f"{side}_res{n}"] = np.mean([x["win"] - x["pclose"] for x in W]) if W else 0.0  # suerte vs mercado
                    f[f"{side}_mv{n}"] = np.mean([x["mv"] for x in W]) if W else 0.0  # mov. apertura->cierre a favor del equipo
                    f[f"{side}_totres{n}"] = np.mean([x["tot"] - x["ctot"] for x in W]) if W else 0.0  # goles/carreras vs total cierre
                    f[f"{side}_totmv{n}"] = np.mean([x["tmv"] for x in W]) if W else 0.0
                    f[f"{side}_marg_vs_mkt{n}"] = np.mean([x["gf"] - x["ga"] - x["exp_m"] for x in W]) if W else 0.0
                # splits casa/fuera
                Hs = [x for x in H if x["home"] == (side == "h")][-15:]
                f[f"{side}_split_gd"] = np.mean([x["gf"] - x["ga"] for x in Hs]) if Hs else 0.0
                f[f"{side}_split_win"] = np.mean([x["win"] for x in Hs]) if Hs else 0.5
                f[f"{side}_elo"] = elo[t]
                f[f"{side}_mkt"] = np.mean([logit(x["pclose"]) - (0.15 if x["home"] else -0.15) for x in H[-20:]]) if H else 0.0
            f["elo_diff"] = f["h_elo"] - f["a_elo"] + HFA
            f["elo_p"] = 1 / (1 + 10 ** (-f["elo_diff"] / 400))
            f["mkt_diff"] = f["h_mkt"] - f["a_mkt"]
            feats.append(f)
        for (_, r), f in zip(g.iterrows(), feats):
            rows.append({**r.to_dict(), **f})
        # actualizar tras el día
        for _, r in g.iterrows():
            hs, as_ = r.home_score, r.away_score
            hw = 1.0 if r.moneyline_winner == "home" else 0.0
            ea = 1 / (1 + 10 ** (-(elo[r.home_team] - elo[r.away_team] + HFA) / 400))
            mult = np.log1p(abs(hs - as_)) * MOVK + 1
            delta = K * mult * (hw - ea)
            elo[r.home_team] += delta; elo[r.away_team] -= delta
            pc, po = r.close_home_win_prob, r.open_home_win_prob
            tot, ctot = hs + as_, r.close_total
            exp_m = (pc - 0.5) * (2.5 if sport.startswith("nhl") else 3.0)
            hist[r.home_team].append(dict(date=day, opp=r.away_team, venue=r.home_team, home=True, gf=hs, ga=as_, win=hw, pclose=pc,
                                          mv=pc - po, tot=tot, ctot=ctot, tmv=r.close_total - r.open_total, exp_m=exp_m))
            hist[r.away_team].append(dict(date=day, opp=r.home_team, venue=r.home_team, home=False, gf=as_, ga=hs, win=1 - hw, pclose=1 - pc,
                                          mv=po - pc, tot=tot, ctot=ctot, tmv=r.close_total - r.open_total, exp_m=-exp_m))
    F = pd.DataFrame(rows)
    F["sport"] = "nhl" if sport.startswith("nhl") else sport
    F["doubleheader"] = F.groupby(["date", "home_team"]).game_id.transform("size").gt(1).astype(int)
    F["hour_utc"] = pd.to_datetime(F.start_time_utc).dt.hour
    F["season_frac"] = (F.date - F.date.min()).dt.days / (F.date.max() - F.date.min()).days
    F["playoffs"] = (F.season_type == "postseason").astype(int)
    F["open_logit"] = logit(F.open_home_win_prob)
    F["mv_prob"] = F.close_home_win_prob - F.open_home_win_prob
    F["mv_total"] = F.close_total - F.open_total
    F["home_win"] = (F.moneyline_winner == "home").astype(int)
    F["pts"] = F.home_score + F.away_score
    for c in ("rest", "b2b", "3in4", "travel", "gp", "series_g"):
        F[f"d_{c}"] = F[f"h_{c}"] - F[f"a_{c}"]
    for n in (5, 10, 20):
        F[f"sum_gf{n}"] = F[f"h_gf{n}"] + F[f"a_gf{n}"]
        F[f"sum_ga{n}"] = F[f"h_ga{n}"] + F[f"a_ga{n}"]
        F[f"exp_tot{n}"] = (F[f"h_gf{n}"] + F[f"a_ga{n}"] + F[f"a_gf{n}"] + F[f"h_ga{n}"]) / 2
        F[f"exp_tot_minus_open{n}"] = F[f"exp_tot{n}"] - F.open_total
        F[f"d_res{n}"] = F[f"h_res{n}"] - F[f"a_res{n}"]
        F[f"d_mv{n}"] = F[f"h_mv{n}"] - F[f"a_mv{n}"]
        F[f"sum_totres{n}"] = F[f"h_totres{n}"] + F[f"a_totres{n}"]
        F[f"sum_totmv{n}"] = F[f"h_totmv{n}"] + F[f"a_totmv{n}"]
        F[f"d_gd{n}"] = (F[f"h_gf{n}"] - F[f"h_ga{n}"]) - (F[f"a_gf{n}"] - F[f"a_ga{n}"])
        F[f"d_mvm{n}"] = F[f"h_marg_vs_mkt{n}"] - F[f"a_marg_vs_mkt{n}"]
    F["elo_vs_open"] = logit(F.elo_p) - F.open_logit
    F["mkt_vs_open"] = F.mkt_diff + 0.3 - F.open_logit
    F.to_parquet(f"{OUT}/features_{sport}.parquet", index=False)
    return F


if __name__ == "__main__":
    for s in ("nhl", "mlb", "nhl2627"):
        F = build(s)
        print(s, F.shape)
