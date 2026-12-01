"""Construye una tabla por partido y mercado con oportunidades de valor en Bet365 (cierre) para las 38 ligas.
Mercados: 1X2 (H/D/A), Más/Menos 2.5 (O/U), hándicap asiático (AHH/AHA, línea AHCh).
Referencias justas (sin margen, normalizadas):
  sharp = Betfair Exchange cierre (BFEC*) si existe y su margen es razonable; si no Pinnacle cierre (PSC*/PC*/PCAH*)
  avg   = media de mercado al cierre (AvgC*)
valor = cuota_B365 x prob_justa - 1 ; ganancia por unidad apostada en 'pl'.
Uso: python3 construir_tabla.py <carpeta_fd> <salida.parquet|csv>"""
import glob, os, sys
import numpy as np, pandas as pd

FD, OUT = sys.argv[1:3]

def num(df, c):
    if c not in df.columns: return pd.Series(np.nan, index=df.index)
    v = pd.to_numeric(df[c], errors="coerce")
    return v.where(v > 1.0)

def devig(cols):
    """cols: lista de Series de cuotas -> lista de probabilidades normalizadas y overround"""
    inv = [1 / c for c in cols]
    s = sum(inv)
    return [i / s for i in inv], s

def ah_pl(margin, line, odds):
    """Ganancia por unidad apostando al lado con hándicap 'line' (margen = goles propios - rivales)."""
    def single(m, l, o):
        x = m + l
        return np.where(x > 0, o - 1, np.where(x < 0, -1.0, 0.0))
    frac = np.abs(np.mod(line * 4, 2))  # líneas de cuarto: x.25 / x.75
    q = np.isclose(np.mod(line * 4, 2), 1)
    a = single(margin, line - 0.25, odds); b = single(margin, line + 0.25, odds)
    whole = single(margin, line, odds)
    return np.where(q, (a + b) / 2, whole)

rows = []
for fn in sorted(glob.glob(os.path.join(FD, "*.csv"))):
    base = os.path.basename(fn); nuevo = base.startswith("new_")
    df = pd.read_csv(fn, encoding="utf-8-sig", encoding_errors="ignore", low_memory=False)
    df = df.loc[:, ~df.columns.str.startswith("Unnamed")]
    if nuevo:
        hg, ag = pd.to_numeric(df["HG"], errors="coerce"), pd.to_numeric(df["AG"], errors="coerce")
        liga = "N_" + base[4:7]; home, away = df["Home"], df["Away"]
    else:
        hg, ag = pd.to_numeric(df["FTHG"], errors="coerce"), pd.to_numeric(df["FTAG"], errors="coerce")
        liga = base.split("_")[0]; home, away = df["HomeTeam"], df["AwayTeam"]
    fecha = pd.to_datetime(df["Date"], dayfirst=True, errors="coerce")
    ok = hg.notna() & ag.notna() & fecha.notna()
    base_df = pd.DataFrame(dict(fecha=fecha, liga=liga, home=home, away=away, hg=hg, ag=ag))
    res = {"H": hg > ag, "D": hg == ag, "A": hg < ag}

    def add(market, sides, b365, bfe, ps, avg, pl_fn):
        b = [num(df, c) for c in b365]
        if all(x.isna().all() for x in b): return
        fb = [num(df, c) for c in bfe]; fp = [num(df, c) for c in ps]; fa = [num(df, c) for c in avg]
        pb, sb = devig(fb); pp, sp = devig(fp); pa, sa = devig(fa)
        bfe_ok = sb.between(0.98, 1.08)  # descarta mercados de exchange vacíos/rotos
        for i, side in enumerate(sides):
            sharp = np.where(bfe_ok, pb[i], pp[i])
            ref = np.where(bfe_ok, "BFE", np.where(pp[i].notna(), "PS", ""))
            d = base_df.copy()
            d["mercado"] = market; d["lado"] = side; d["cuota"] = b[i]
            d["p_sharp"] = sharp; d["ref"] = ref; d["p_ps"] = pp[i]; d["p_bfe"] = pb[i].where(bfe_ok); d["p_avg"] = pa[i]
            d["pl"] = pl_fn(i, b[i])
            d = d[ok & d["cuota"].notna() & (d["p_sharp"].notna() | d["p_avg"].notna())]
            rows.append(d)

    # 1X2
    sides = "HDA"
    add("1X2", list(sides), [f"B365C{k}" for k in sides], [f"BFEC{k}" for k in sides],
        [f"PSC{k}" for k in sides], [f"AvgC{k}" for k in sides],
        lambda i, o: np.where(res[sides[i]], o - 1, -1.0))
    # O/U 2.5
    if not nuevo:
        tot = hg + ag
        add("OU25", ["O", "U"], ["B365C>2.5", "B365C<2.5"], ["BFEC>2.5", "BFEC<2.5"], ["PC>2.5", "PC<2.5"],
            ["AvgC>2.5", "AvgC<2.5"], lambda i, o: np.where((tot > 2.5) if i == 0 else (tot < 2.5), o - 1, -1.0))
        # Hándicap asiático en la línea de cierre AHCh (línea del local)
        if "AHCh" in df.columns:
            line = pd.to_numeric(df["AHCh"], errors="coerce")
            def plah(i, o):
                m = (hg - ag) if i == 0 else (ag - hg)
                l = line if i == 0 else -line
                return ah_pl(m.values, l.values, o.values)
            add("AH", ["AHH", "AHA"], ["B365CAHH", "B365CAHA"], ["BFECAHH", "BFECAHA"], ["PCAHH", "PCAHA"],
                ["AvgCAHH", "AvgCAHA"], plah)

T = pd.concat(rows, ignore_index=True)
T = T[T["fecha"] >= "2019-07-01"]
T["v_sharp"] = T["cuota"] * T["p_sharp"] - 1
T["v_avg"] = T["cuota"] * T["p_avg"] - 1
T["v_ps"] = T["cuota"] * T["p_ps"] - 1
T["partido"] = T["liga"] + "|" + T["fecha"].dt.strftime("%Y%m%d") + "|" + T["home"].astype(str) + "|" + T["away"].astype(str)
T["region"] = np.where(T["liga"].str.startswith("N_"), "mundo", "europa")
T = T.drop_duplicates(["partido", "mercado", "lado"])
T.to_pickle(OUT)
print(T.shape)
print(T.groupby(["mercado", "lado", "ref"]).size())
print(T.groupby(T.fecha.dt.year).size())
