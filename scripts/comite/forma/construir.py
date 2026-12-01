"""Construye el conjunto de variables de forma (solo información anterior al partido, sin fugas).
Uso: python3 construir.py /tmp/claude-0/fd salida.pkl
- 22 ligas football-data (con 1ª parte, tiros, córners, tarjetas) + 16 ligas 'new_' (solo resultado final).
- Las actualizaciones se hacen por FECHA completa: ningún partido ve resultados del mismo día.
"""
import csv, glob, os, sys, math
from collections import defaultdict
import numpy as np, pandas as pd

FD, OUT = sys.argv[1:3]
NIVEL = {"E0": 1, "E1": 2, "E2": 3, "E3": 4, "EC": 5, "SC0": 1, "SC1": 2, "SC2": 3, "SC3": 4, "D1": 1, "D2": 2, "I1": 1, "I2": 2,
         "SP1": 1, "SP2": 2, "F1": 1, "F2": 2, "N1": 1, "B1": 1, "P1": 1, "T1": 1, "G1": 1}
def pais(div): return div.rstrip("0123456789") if not div.startswith("new") else div

def fl(r, *ks):
    for k in ks:
        v = r.get(k)
        if v not in (None, ""):
            try: return float(v)
            except: pass
    return np.nan

rows = []
for fn in sorted(glob.glob(os.path.join(FD, "*.csv"))):
    b = os.path.basename(fn)
    if b.startswith("new_"):
        lg = "new_" + b[4:7]
        for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
            try:
                d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
                f = pd.Timestamp(y, int(m), int(d))
                se = r["Season"].strip()
                tem = se[:4] if "/" in se and lg != "new_JPN" else (se[:4] if lg != "new_JPN" else str(y))
                if "Copa" in r.get("League", ""): continue
                rows.append(dict(div=lg, tem=tem, fecha=f, l=r["Home"].strip(), v=r["Away"].strip(), fh=int(float(r["HG"])), fa=int(float(r["AG"])),
                                 hh=np.nan, ha=np.nan, hs=np.nan, as_=np.nan, hst=np.nan, ast=np.nan, hc=np.nan, ac=np.nan, hy=np.nan, ay=np.nan, hr=np.nan, ar=np.nan,
                                 oH=fl(r, "B365CH"), oD=fl(r, "B365CD"), oA=fl(r, "B365CA"), oO=np.nan, oU=np.nan,
                                 mH=fl(r, "AvgCH"), mD=fl(r, "AvgCD"), mA=fl(r, "AvgCA"),
                                 bH=fl(r, "PSCH", "BFECH"), bD=fl(r, "PSCD", "BFECD"), bA=fl(r, "PSCA", "BFECA"), bO=np.nan, bU=np.nan,
                                 b2H=fl(r, "BFECH"), b2D=fl(r, "BFECD"), b2A=fl(r, "BFECA")))
            except Exception: pass
        continue
    div, tem = b.split("_")[0], b.split("_")[1][:4]
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
            rows.append(dict(div=div, tem=tem, fecha=pd.Timestamp(y, int(m), int(d)), l=r["HomeTeam"].strip(), v=r["AwayTeam"].strip(),
                             fh=int(r["FTHG"]), fa=int(r["FTAG"]), hh=fl(r, "HTHG"), ha=fl(r, "HTAG"),
                             hs=fl(r, "HS"), as_=fl(r, "AS"), hst=fl(r, "HST"), ast=fl(r, "AST"), hc=fl(r, "HC"), ac=fl(r, "AC"),
                             hy=fl(r, "HY"), ay=fl(r, "AY"), hr=fl(r, "HR"), ar=fl(r, "AR"),
                             oH=fl(r, "B365CH"), oD=fl(r, "B365CD"), oA=fl(r, "B365CA"), oO=fl(r, "B365C>2.5"), oU=fl(r, "B365C<2.5"),
                             mH=fl(r, "AvgCH"), mD=fl(r, "AvgCD"), mA=fl(r, "AvgCA"),
                             bH=fl(r, "PSCH", "BFECH"), bD=fl(r, "PSCD", "BFECD"), bA=fl(r, "PSCA", "BFECA"),
                             bO=fl(r, "PC>2.5", "BFEC>2.5"), bU=fl(r, "PC<2.5", "BFEC<2.5"),
                             b2H=fl(r, "BFECH"), b2D=fl(r, "BFECD"), b2A=fl(r, "BFECA")))
        except Exception: pass

D = pd.DataFrame(rows)
D = D[D.fecha >= "2012-07-01"].drop_duplicates(["div", "fecha", "l", "v"]).sort_values(["fecha", "div"]).reset_index(drop=True)
print("partidos", len(D))

# ---- historia por equipo (clave país+equipo para seguir ascensos/descensos) ----
H = defaultdict(list)                  # lista de dicts
TAB = defaultdict(lambda: defaultdict(lambda: [0, 0, 0, 0]))  # (div,tem) -> team -> [pts, gd, gf, played]
H2H = defaultdict(list)
ELO = defaultdict(lambda: 1500.0)
NEQ = D.groupby(["div", "tem"]).apply(lambda g: len(set(g.l) | set(g.v))).to_dict()
SEASONS = {}  # (pais, team) -> {tem: (div, stats...)}
TEMS = sorted(D.tem.unique())
prev_tem = {t: (str(int(t) - 1)) for t in TEMS}

def mean(x): return float(np.mean(x)) if len(x) else np.nan
def ew(x, a=0.2):
    if not len(x): return np.nan
    x = np.asarray(x[-20:], float); w = (1 - a) ** np.arange(len(x))[::-1]
    m = ~np.isnan(x)
    return float((w[m] * x[m]).sum() / w[m].sum()) if m.any() else np.nan
def streak(x, cond):
    c = 0
    for v in reversed(x):
        if v is None or (isinstance(v, float) and np.isnan(v)): break
        if cond(v): c += 1
        else: break
    return c

KEYS = ["pts", "gf", "ga", "gd", "w", "dr", "lo", "o25", "btts", "cs", "fts", "g1", "gf1", "ga1", "sf", "sa", "stf", "sta", "cf", "ca", "yc", "rc"]

def feats(r, lado, eq, sede, opp):
    key = (pais(r.div), eq)
    h = H[key]
    ht = [x for x in h if x["tem"] == r.tem and x["div"] == r.div]
    hp = [x for x in h if x["tem"] == prev_tem.get(r.tem)]
    f = {}
    col = lambda L, k: [x[k] for x in L]
    n = len(ht); f["mj"] = n
    for k in ("pts", "gf", "ga", "gd", "dr", "o25", "btts", "cs", "fts", "g1", "gf1", "ga1", "sf", "sa", "stf", "sta", "cf", "ca", "yc", "rc"):
        f[f"tem_{k}"] = mean(col(ht, k)) if n else np.nan
    hts = [x for x in ht if x["sede"] == sede]
    for k in ("pts", "gf", "ga", "dr", "o25", "g1"):
        f[f"temsede_{k}"] = mean(col(hts, k)) if hts else np.nan
    for k in ("pts", "gd", "gf", "ga", "dr", "o25", "g1"):
        f[f"prev_{k}"] = mean(col(hp, k)) if len(hp) >= 10 else np.nan
    f["prev_n"] = len(hp)
    pdivs = [x["div"] for x in hp]
    if pdivs:
        pd_ = max(set(pdivs), key=pdivs.count)
        if r.div.startswith("new"): f["ascendido"] = 0; f["descendido"] = 0
        else:
            f["ascendido"] = int(NIVEL.get(pd_, 9) > NIVEL.get(r.div, 9)); f["descendido"] = int(NIVEL.get(pd_, 9) < NIVEL.get(r.div, 9))
    else:
        f["ascendido"] = 1; f["descendido"] = 0   # sin temporada previa en datos (equipo nuevo en la liga/país)
    for N in (3, 5, 10):
        L = h[-N:]
        for k in ("pts", "gd", "gf", "ga", "dr", "o25", "btts", "g1"):
            f[f"r{N}_{k}"] = mean(col(L, k)) if L else np.nan
    for k in ("pts", "gd", "gf", "ga", "sf", "sa", "stf", "sta", "cf", "ca", "g1", "o25", "dr"):
        f[f"ew_{k}"] = ew(col(h, k))
    L5s = [x for x in h if x["sede"] == sede][-5:]
    for k in ("pts", "gd", "o25", "g1"):
        f[f"sede5_{k}"] = mean(col(L5s, k)) if L5s else np.nan
    # tendencia: últimos 5 menos 6-15
    a, b_ = col(h[-5:], "gd"), col(h[-15:-5], "gd")
    f["tend_gd"] = (mean(a) - mean(b_)) if len(a) and len(b_) else np.nan
    # rachas
    f["st_win"] = streak(col(h, "w"), lambda v: v == 1); f["st_unb"] = streak(col(h, "lo"), lambda v: v == 0)
    f["st_loss"] = streak(col(h, "lo"), lambda v: v == 1); f["st_winless"] = streak(col(h, "w"), lambda v: v == 0)
    f["st_draw"] = streak(col(h, "dr"), lambda v: v == 1)
    f["st_score"] = streak(col(h, "gf"), lambda v: v > 0); f["st_fts"] = streak(col(h, "gf"), lambda v: v == 0)
    f["st_cs"] = streak(col(h, "ga"), lambda v: v == 0); f["st_conc"] = streak(col(h, "ga"), lambda v: v > 0)
    f["st_g1"] = streak(col(h, "g1"), lambda v: v == 1); f["st_nog1"] = streak(col(h, "g1"), lambda v: v == 0)
    f["st_btts"] = streak(col(h, "btts"), lambda v: v == 1); f["st_o25"] = streak(col(h, "o25"), lambda v: v == 1)
    f["st_u25"] = streak(col(h, "o25"), lambda v: v == 0)
    # descanso y congestión (solo partidos de liga observados)
    f["desc"] = min((r.fecha - h[-1]["fecha"]).days, 60) if h else np.nan
    f["c14"] = sum(1 for x in h[-6:] if (r.fecha - x["fecha"]).days <= 14)
    f["c30"] = sum(1 for x in h[-10:] if (r.fecha - x["fecha"]).days <= 30)
    f["rojas_ult"] = h[-1]["rc"] if h else np.nan
    # tabla
    tab = TAB[(r.div, r.tem)]
    neq = NEQ[(r.div, r.tem)]; tot = 2 * (neq - 1)
    if tab:
        orden = sorted(tab.items(), key=lambda kv: (-kv[1][0], -kv[1][1], -kv[1][2]))
        pts_list = [v[0] for _, v in orden]
        me = tab.get(eq, [0, 0, 0, 0])
        pos = 1 + sum(1 for p in pts_list if p > me[0])
        rem = max(tot - me[3], 0)
        f["pos"] = pos / neq
        f["gap_lider"] = pts_list[0] - me[0]
        ke = max(1, round(neq * 0.25)); f["gap_europa"] = (pts_list[ke - 1] - me[0]) if len(pts_list) >= ke else np.nan
        kr = neq - 2
        f["gap_desc"] = (me[0] - pts_list[kr - 1]) if len(pts_list) >= kr else np.nan
        f["rest"] = rem
        mx = 3 * rem
        f["lucha_titulo"] = int(f["gap_lider"] <= mx * 0.5 and n >= 5)
        f["lucha_desc"] = int(not np.isnan(f["gap_desc"]) and f["gap_desc"] <= 6 and pos > neq / 2)
        f["sin_objetivo"] = int(n >= 0.75 * tot and f["gap_lider"] > mx and (np.isnan(f["gap_europa"]) or f["gap_europa"] > mx)
                                and (np.isnan(f["gap_desc"]) or f["gap_desc"] > mx))
    else:
        for k in ("pos", "gap_lider", "gap_europa", "gap_desc", "rest", "lucha_titulo", "lucha_desc", "sin_objetivo"): f[k] = np.nan
    f["elo"] = ELO[key]
    return {f"{lado}_{k}": v for k, v in f.items()}

FEATS = []
for fecha, grp in D.groupby("fecha", sort=True):
    for r in grp.itertuples():
        f = {}
        f.update(feats(r, "l", r.l, "H", r.v)); f.update(feats(r, "v", r.v, "A", r.l))
        hh = H2H[(pais(r.div), frozenset((r.l, r.v)))][-5:]
        f["h2h_n"] = len(hh)
        f["h2h_ptsL"] = mean([3 if (x[0] == r.l and x[2] > x[3]) or (x[1] == r.l and x[3] > x[2]) else 1 if x[2] == x[3] else 0 for x in hh]) if hh else np.nan
        f["h2h_tg"] = mean([x[2] + x[3] for x in hh]) if hh else np.nan
        f["h2h_dr"] = mean([int(x[2] == x[3]) for x in hh]) if hh else np.nan
        same = [x for x in hh if x[0] == r.l]
        f["h2h_misma_gd"] = (same[-1][2] - same[-1][3]) if same else np.nan
        neq = NEQ[(r.div, r.tem)]
        f["jornada"] = max(f["l_mj"], f["v_mj"]) + 1
        f["fase"] = f["jornada"] / (2 * (neq - 1))
        f["mes"] = r.fecha.month
        f["neq"] = neq
        FEATS.append(f)
    # actualizar después del día completo
    for r in grp.itertuples():
        tot = r.fh + r.fa
        g1 = int((r.hh + r.ha) > 0) if not np.isnan(r.hh) else np.nan
        for eq, sede, gf, ga, gf1, ga1, sf, sa, stf, sta, cf, ca, yc, rc in (
                (r.l, "H", r.fh, r.fa, r.hh, r.ha, r.hs, r.as_, r.hst, r.ast, r.hc, r.ac, r.hy, r.hr),
                (r.v, "A", r.fa, r.fh, r.ha, r.hh, r.as_, r.hs, r.ast, r.hst, r.ac, r.hc, r.ay, r.ar)):
            pts = 3 if gf > ga else 1 if gf == ga else 0
            H[(pais(r.div), eq)].append(dict(div=r.div, tem=r.tem, fecha=r.fecha, sede=sede, pts=pts, gf=gf, ga=ga, gd=gf - ga, w=int(gf > ga), dr=int(gf == ga),
                                             lo=int(gf < ga), o25=int(tot > 2), btts=int(gf > 0 and ga > 0), cs=int(ga == 0), fts=int(gf == 0), g1=g1,
                                             gf1=gf1, ga1=ga1, sf=sf, sa=sa, stf=stf, sta=sta, cf=cf, ca=ca, yc=yc, rc=rc))
            t = TAB[(r.div, r.tem)][eq]; t[0] += pts; t[1] += gf - ga; t[2] += gf; t[3] += 1
        H2H[(pais(r.div), frozenset((r.l, r.v)))].append((r.l, r.v, r.fh, r.fa))
        kl, kv = (pais(r.div), r.l), (pais(r.div), r.v)
        e = 1 / (1 + 10 ** ((ELO[kv] - ELO[kl] - 60) / 400)); s = 1 if r.fh > r.fa else .5 if r.fh == r.fa else 0
        k = 20 * (1 + abs(r.fh - r.fa)) ** 0.5
        ELO[kl] += k * (s - e); ELO[kv] -= k * (s - e)

F = pd.DataFrame(FEATS)
D = pd.concat([D, F], axis=1)
for k in ("pts", "gd", "gf", "ga", "dr", "o25", "g1"):
    D[f"d_tem_{k}"] = D[f"l_tem_{k}"] - D[f"v_tem_{k}"]
    D[f"d_prev_{k}"] = D[f"l_prev_{k}"] - D[f"v_prev_{k}"]
    D[f"d_r5_{k}"] = D[f"l_r5_{k}"] - D[f"v_r5_{k}"]
D["d_elo"] = D.l_elo - D.v_elo; D["d_pos"] = D.l_pos - D.v_pos; D["d_desc"] = D.l_desc - D.v_desc
D.to_pickle(OUT)
print("ok", D.shape)
