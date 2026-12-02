"""Construye el dataset partido a partido con rasgos de APERTURA (lo que hay en fixtures.csv
de football-data el martes/viernes) y objetivo de CIERRE justo (Pinnacle cierre sin margen
hasta ene-2026, Betfair Exchange cierre sin margen después).

Salida: <scratch>/sinapi/base.pkl
Uso: python3 -I construir.py
"""
import math, os, sys
import numpy as np, pandas as pd

SRC = "/home/user/betpro-ai/biblioteca_datos/futbol/fd_europa_2005_2027.parquet"
OUT = os.environ.get("SINAPI_DIR", "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/sinapi")

# --- parámetros de Elo / forma (se replican EXACTAMENTE en picks_gratis_borrador.mjs) ---
ELO_K, ELO_HFA, ELO_INIT, ELO_NEW = 20.0, 60.0, 1500.0, 1450.0
EW = 0.15          # peso EWMA de forma (goles, tiros a puerta, deriva de mercado)


def devig(*odds):
    inv = [1.0 / np.asarray(o, float) for o in odds]
    s = sum(inv)
    return [i / s for i in inv], s


def lg(p):
    p = np.clip(np.asarray(p, float), 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def historia(d):
    """Rasgos pre-partido por equipo, sólo con partidos anteriores (orden por fecha)."""
    elo, ew, last, nseas, seas_of = {}, {}, {}, {}, {}
    rows = []
    for r in d.itertuples(index=False):
        h, a, dt, se = r.HomeTeam, r.AwayTeam, r.Date, r.Season
        out = {}
        for side, t in (("h", h), ("a", a)):
            e = elo.get(t, ELO_NEW if elo else ELO_INIT)
            w = ew.get(t)
            out[f"elo_{side}"] = e
            out[f"rest_{side}"] = (dt - last[t]).days if t in last else np.nan
            out[f"np_{side}"] = nseas.get(t, 0) if seas_of.get(t) == se else 0
            for k in ("gf", "ga", "sf", "sa", "pts", "drift"):
                out[f"{k}_{side}"] = w[k] if (w is not None and k in w and w[k] is not None) else np.nan
        rows.append(out)
        # ---- actualizar con el resultado ----
        if pd.isna(r.FTHG) or pd.isna(r.FTAG):
            continue
        gh, ga = int(r.FTHG), int(r.FTAG)
        eh, ea = elo.get(h, ELO_NEW if elo else ELO_INIT), elo.get(a, ELO_NEW if elo else ELO_INIT)
        exp_h = 1 / (1 + 10 ** (-(eh + ELO_HFA - ea) / 400))
        s_h = 1.0 if gh > ga else (0.5 if gh == ga else 0.0)
        mult = math.log(abs(gh - ga) + 1) + 1 if gh != ga else 1.0
        delta = ELO_K * mult * (s_h - exp_h)
        elo[h], elo[a] = eh + delta, ea - delta
        # deriva de mercado del equipo (cierre medio vs apertura media), si existe
        dr_h = dr_a = None
        if not any(pd.isna(x) for x in (r.AvgH, r.AvgD, r.AvgA, r.AvgCH, r.AvgCD, r.AvgCA)):
            (o_h, _, o_a), _ = devig(r.AvgH, r.AvgD, r.AvgA)
            (c_h, _, c_a), _ = devig(r.AvgCH, r.AvgCD, r.AvgCA)
            dr_h = float(lg(c_h) - lg(o_h)); dr_a = float(lg(c_a) - lg(o_a))
        sh = r.HST if not pd.isna(r.HST) else None
        sa = r.AST if not pd.isna(r.AST) else None
        for t, gf, gA, sf, sA, pts, dr in ((h, gh, ga, sh, sa, 3 if gh > ga else (1 if gh == ga else 0), dr_h),
                                            (a, ga, gh, sa, sh, 3 if ga > gh else (1 if gh == ga else 0), dr_a)):
            w = ew.get(t)
            new = {"gf": gf, "ga": gA, "sf": sf, "sa": sA, "pts": pts, "drift": dr}
            if w is None:
                ew[t] = dict(new)
            else:
                for k, v in new.items():
                    if v is None:
                        continue
                    w[k] = v if w.get(k) is None else (1 - EW) * w[k] + EW * v
            last[t] = dt
            if seas_of.get(t) != se:
                seas_of[t] = se; nseas[t] = 0
            nseas[t] += 1
    return pd.DataFrame(rows, index=d.index)


def main():
    d = pd.read_parquet(SRC)
    d = d.sort_values(["Date", "Time", "Div", "HomeTeam"], na_position="first").reset_index(drop=True)
    # Avg/Max de apertura: Betbrain (2012-2019) -> Avg/Max (2019+)
    for s in ("H", "D", "A"):
        d[f"AvgO{s}"] = d[f"Avg{s}"].fillna(d[f"BbAv{s}"])
        d[f"MaxO{s}"] = d[f"Max{s}"].fillna(d[f"BbMx{s}"])
    d["AvgO>2.5"] = d["Avg>2.5"].fillna(d["BbAv>2.5"]); d["AvgO<2.5"] = d["Avg<2.5"].fillna(d["BbAv<2.5"])
    d["MaxO>2.5"] = d["Max>2.5"].fillna(d["BbMx>2.5"]); d["MaxO<2.5"] = d["Max<2.5"].fillna(d["BbMx<2.5"])
    H = historia(d)
    d = pd.concat([d, H], axis=1)
    d = d[d.Season >= "2012-2013"].copy()

    f = pd.DataFrame(index=d.index)
    f["div"] = d.Div; f["season"] = d.Season; f["date"] = d.Date; f["time"] = d.Time
    f["home"] = d.HomeTeam; f["away"] = d.AwayTeam; f["fthg"] = d.FTHG; f["ftag"] = d.FTAG
    f["dow"] = d.Date.dt.dayofweek; f["month"] = d.Date.dt.month
    f["hour"] = pd.to_numeric(d.Time.str[:2], errors="coerce")
    # ---- 1X2 apertura ----
    (b_h, b_d, b_a), b_or = devig(d.B365H, d.B365D, d.B365A)
    (v_h, v_d, v_a), v_or = devig(d.AvgOH, d.AvgOD, d.AvgOA)
    (m_h, m_d, m_a), m_or = devig(d.MaxOH, d.MaxOD, d.MaxOA)
    (p_h, p_d, p_a), p_or = devig(d.PSH, d.PSD, d.PSA)
    (e_h, e_d, e_a), e_or = devig(d.BFEH, d.BFED, d.BFEA)
    for s, b, v, m, p, e in (("H", b_h, v_h, m_h, p_h, e_h), ("D", b_d, v_d, m_d, p_d, e_d), ("A", b_a, v_a, m_a, p_a, e_a)):
        f[f"o365{s}"] = d[f"B365{s}"]; f[f"oavg{s}"] = d[f"AvgO{s}"]; f[f"omax{s}"] = d[f"MaxO{s}"]
        f[f"ops{s}"] = d[f"PS{s}"]; f[f"obfe{s}"] = d[f"BFE{s}"]
        f[f"q365{s}"] = b; f[f"qavg{s}"] = v; f[f"qmax{s}"] = m; f[f"qps{s}"] = p; f[f"qbfe{s}"] = e
    f["or365"] = b_or; f["oravg"] = v_or; f["ormax"] = m_or
    # bfe sanity
    bad = (e_or < 0.97) | (e_or > 1.08)
    for s in "HDA":
        f.loc[bad, f"qbfe{s}"] = np.nan
    # ---- O/U 2.5 apertura ----
    (bo, bu), bou = devig(d["B365>2.5"], d["B365<2.5"])
    (vo, vu), vou = devig(d["AvgO>2.5"], d["AvgO<2.5"])
    (mo, mu), mou = devig(d["MaxO>2.5"], d["MaxO<2.5"])
    (po, pu), _ = devig(d["P>2.5"], d["P<2.5"])
    (eo, eu), eou = devig(d["BFE>2.5"], d["BFE<2.5"])
    f["o365O"] = d["B365>2.5"]; f["o365U"] = d["B365<2.5"]; f["omaxO"] = d["MaxO>2.5"]; f["omaxU"] = d["MaxO<2.5"]
    f["q365O"] = bo; f["qavgO"] = vo; f["qmaxO"] = mo; f["qpsO"] = po
    f["qbfeO"] = np.where((eou > 0.97) & (eou < 1.08), eo, np.nan)
    f["or365ou"] = bou; f["oravgou"] = vou
    # ---- AH apertura ----
    f["ahl"] = d.AHh
    (bah, baa), bahor = devig(d.B365AHH, d.B365AHA)
    (vah, vaa), _ = devig(d.AvgAHH, d.AvgAHA)
    (pah, paa), _ = devig(d.PAHH, d.PAHA)
    (eah, eaa), eahor = devig(d.BFEAHH, d.BFEAHA)
    f["o365AHH"] = d.B365AHH; f["o365AHA"] = d.B365AHA; f["omaxAHH"] = d.MaxAHH; f["omaxAHA"] = d.MaxAHA
    f["q365AHH"] = bah; f["qavgAHH"] = vah; f["qpsAHH"] = pah
    f["qbfeAHH"] = np.where((eahor > 0.97) & (eahor < 1.08), eah, np.nan)
    # ---- historia ----
    for c in H.columns:
        f[c] = d[c]
    # ---- objetivos de cierre justo ----
    (ph, pd_, pa), por_ = devig(d.PSCH, d.PSCD, d.PSCA)
    (eh, ed, ea), eor_ = devig(d.BFECH, d.BFECD, d.BFECA)
    okp = (por_ > 0.99) & (por_ < 1.10)
    oke = (eor_ > 0.97) & (eor_ < 1.06)
    for s, pp, ee in (("H", ph, eh), ("D", pd_, ed), ("A", pa, ea)):
        f[f"cps{s}"] = np.where(okp, pp, np.nan)
        f[f"cbfe{s}"] = np.where(oke, ee, np.nan)
        f[f"c{s}"] = np.where(okp, pp, np.where(oke, ee, np.nan))   # objetivo: PS si hay, si no BFE
    f["csrc"] = np.where(okp, "PS", np.where(oke, "BFE", ""))
    (pco, _), pcor = devig(d["PC>2.5"], d["PC<2.5"])
    (eco, _), ecor = devig(d["BFEC>2.5"], d["BFEC<2.5"])
    f["cpsO"] = np.where((pcor > 0.99) & (pcor < 1.10), pco, np.nan)
    f["cbfeO"] = np.where((ecor > 0.97) & (ecor < 1.06), eco, np.nan)
    f["cO"] = f.cpsO.fillna(f.cbfeO)
    (pcah, _), pcahor = devig(d.PCAHH, d.PCAHA)
    (ecah, _), ecahor = devig(d.BFECAHH, d.BFECAHA)
    same = d.AHCh == d.AHh
    f["ahcl"] = d.AHCh
    f["cpsAHH"] = np.where(same & (pcahor > 0.99) & (pcahor < 1.10), pcah, np.nan)
    f["cbfeAHH"] = np.where(same & (ecahor > 0.97) & (ecahor < 1.06), ecah, np.nan)
    f["cAHH"] = f.cpsAHH.fillna(f.cbfeAHH)
    # cierre B365 (para CLV propio)
    for s in "HDA":
        f[f"c365{s}"] = d[f"B365C{s}"]
    os.makedirs(OUT, exist_ok=True)
    f.reset_index(drop=True).to_pickle(f"{OUT}/base.pkl")
    print(f.shape, f.groupby("season")[["q365H", "qavgH", "cH", "cO", "cAHH", "elo_h", "drift_h"]].count())


if __name__ == "__main__":
    main()
