"""Biblioteca (tendencias de equipo/liga en 1ª parte) + estadísticas en directo (min 10-20) + cuota prepartido.
¿Cuánto añade cada capa al "gol antes del descanso" estando 0-0 en el minuto M?

Datos (todo gratis y legal):
  · StatsBomb open-data: eventos jugada a jugada de Premier, LaLiga, Serie A y Ligue 1 2015-16 (resumen ya extraído en sb/ev/*.json).
    Es la ÚNICA fuente libre con estadísticas minuto a minuto. LIMITACIÓN: ligas top y una sola temporada; el usuario apuesta
    ligas menores, donde los mercados son menos eficientes pero también los datos son peores.
  · football-data.co.uk 2013-14, 2014-15, 2015-16 (marcador al descanso + cuotas Bet365/media prepartido) -> biblioteca.
  · NO existe histórico libre de cuotas EN DIRECTO: la cuota "justa" que se da es 1/probabilidad real; si Bet365 paga menos, no hay valor.

Biblioteca (sólo información anterior a la fecha del partido): % de partidos con gol en la 1ª parte del local en casa y del
visitante fuera, % general de cada equipo, goles 1T a favor/en contra; temporada actual + anteriores con peso decreciente
(1, 0.5, 0.25) y encogimiento (shrinkage) bayesiano hacia la media de la liga con fuerza A partidos.
Directo: remates, a puerta, córners, pases al área ("ataques peligrosos" aprox.), regates, xG, hasta el minuto M.
Validación: GroupKFold por jornada/fecha (5 bloques) — ningún partido se evalúa con un modelo que lo haya visto.
Uso: python3 biblioteca_mas_directo.py <carpeta_sb> <carpeta_fd_temporadas_previas> <salida.json>
"""
import json, os, sys, csv, math, datetime
from collections import defaultdict
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.metrics import roc_auc_score

SB, FD, OUT = sys.argv[1:4]
RNG = np.random.default_rng(7)
# fracción de goles que aún quedan en la 1ª parte a partir del minuto M (misma tabla que directo_stats.py)
RESTO = [1, .9912, .9781, .9613, .9439, .9235, .9024, .8814, .8611, .8414, .8202, .8004, .7808, .7583, .7349, .7139, .6936, .6721, .6516, .6298, .6084, .5871,
         .5658, .5448, .5236, .5019, .4824, .4601, .4387, .415, .3928, .3713, .347, .3259, .3017, .2799, .259, .2368, .2141, .1915, .1685, .1467, .1238, .1, .0749, .03, .01]
LIGA = {"2_27": "E0", "11_27": "SP1", "12_27": "I1", "7_27": "F1"}


def fecha(s):
    d, m, y = s.split("/"); y = int(y) + (2000 if len(y) == 2 else 0)
    return f"{y}-{int(m):02d}-{int(d):02d}"


# ---------- 1. histórico football-data (biblioteca) ----------
H = defaultdict(list)   # liga -> lista de partidos (fecha, temporada, local, visit, htl, htv, ftl, ftv)
FD16 = {}
for l in LIGA.values():
    for temp, path in ((2014, f"{FD}/{l}_1314.csv"), (2015, f"{FD}/{l}_1415.csv"), (2016, f"{SB}/fd_{l}_1516.csv")):
        for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="ignore")):
            try:
                f = fecha(r["Date"]); rec = (f, temp, r["HomeTeam"], r["AwayTeam"], int(r["HTHG"]), int(r["HTAG"]), int(r["FTHG"]), int(r["FTAG"]))
            except Exception:
                continue
            H[l].append(rec)
            if temp == 2016:
                try:
                    o, u = float(r.get("B365>2.5") or r["BbAv>2.5"]), float(r.get("B365<2.5") or r["BbAv<2.5"])
                    FD16.setdefault((l, f, rec[6], rec[7]), []).append(dict(pO=(1 / o) / (1 / o + 1 / u), oh=float(r["B365H"]), oa=float(r["B365A"]), loc=rec[2], vis=rec[3]))
                except Exception:
                    pass
for l in H: H[l].sort()

PESO = {0: 1.0, 1: 0.5, 2: 0.25}   # temporada actual, anterior, dos antes


def biblioteca(l, f, temp, loc, vis, A):
    """Rasgos de biblioteca con sólo partidos anteriores a f (sin mirar el futuro)."""
    prev = [p for p in H[l] if p[0] < f and temp - p[1] in PESO]
    w = lambda p: PESO[temp - p[1]]
    W = sum(w(p) for p in prev)
    liga = sum(w(p) * (p[4] + p[5] > 0) for p in prev) / W
    liga_g1 = sum(w(p) * (p[4] + p[5]) for p in prev) / W

    def tasa(cond):
        n = k = g = 0.0
        for p in prev:
            if cond(p):
                n += w(p); k += w(p) * (p[4] + p[5] > 0); g += w(p) * (p[4] + p[5])
        return (k + A * liga) / (n + A), (g + A * liga_g1) / (n + A), n
    lc, lcg, n1 = tasa(lambda p: p[2] == loc)                  # local en casa
    vf, vfg, n2 = tasa(lambda p: p[3] == vis)                  # visitante fuera
    lt, ltg, _ = tasa(lambda p: loc in (p[2], p[3]))           # local en total
    vt, vtg, _ = tasa(lambda p: vis in (p[2], p[3]))
    # temporada actual sola (lo que mira el usuario en la app)
    cur = [p for p in prev if p[1] == temp]
    def actual(eq):
        s = [p for p in cur if eq in (p[2], p[3])]
        return (sum(p[4] + p[5] > 0 for p in s) + A * liga) / (len(s) + A)
    return dict(liga=liga, liga_g1=liga_g1, lc=lc, vf=vf, lt=lt, vt=vt, lcg=lcg, vfg=vfg, ltg=ltg, vtg=vtg,
                act_l=actual(loc), act_v=actual(vis), n_l=n1, n_v=n2)


def lam(p):
    lo, hi = 0.2, 7.0
    for _ in range(40):
        mid = (lo + hi) / 2; q = 1 - math.exp(-mid) * (1 + mid + mid * mid / 2); lo, hi = (mid, hi) if q < p else (lo, mid)
    return (lo + hi) / 2


logit = lambda p: math.log(p / (1 - p))

# ---------- 2. partidos StatsBomb cruzados ----------
def construir(A):
    P = []
    for k, l in LIGA.items():
        for m in json.load(open(f"{SB}/m/{k}.json")):
            fe = f"{SB}/ev/{m['match_id']}.json"
            if not os.path.exists(fe): continue
            o = FD16.get((l, m["match_date"], m["home_score"], m["away_score"]))
            if not o or len(o) != 1: continue
            o = o[0]
            b = biblioteca(l, m["match_date"], 2016, o["loc"], o["vis"], A)
            semana = datetime.date.fromisoformat(m["match_date"]).isocalendar()[1]
            P.append(dict(id=m["match_id"], cod=l, fecha=m["match_date"], grupo=semana % 5, ev=json.load(open(fe)), **o, **b))
    return P


def ll(y, p):
    p = np.clip(p, 1e-4, 1 - 1e-4); return float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean())


def cv_pred(X, y, g, C=1.0):
    pred = np.zeros(len(y))
    for tr, te in GroupKFold(5).split(X, y, g):
        mu, sd = X[tr].mean(0), X[tr].std(0) + 1e-9
        mdl = LogisticRegression(max_iter=3000, C=C).fit((X[tr] - mu) / sd, y[tr]); pred[te] = mdl.predict_proba((X[te] - mu) / sd)[:, 1]
    return pred


def boot_delta(y, pa, pb, B=2000):
    """IC 90 % de la mejora de log-loss de b sobre a (positivo = b mejor)."""
    pa, pb = np.clip(pa, 1e-4, 1 - 1e-4), np.clip(pb, 1e-4, 1 - 1e-4)
    la = -(y * np.log(pa) + (1 - y) * np.log(1 - pa)); lb = -(y * np.log(pb) + (1 - y) * np.log(1 - pb))
    d = la - lb; idx = RNG.integers(0, len(y), (B, len(y))); bs = d[idx].mean(1)
    return round(float(d.mean()), 4), [round(float(np.percentile(bs, 5)), 4), round(float(np.percentile(bs, 95)), 4)]


res = {"limitacion": "StatsBomb open-data 2015-16, sólo Premier/LaLiga/Serie A/Ligue 1; cuota prepartido = media mercado/Bet365 O/U 2.5 convertida a 'gol 1T'; NO hay histórico de cuotas en directo"}

# ---------- 3. elegir la fuerza del encogimiento A por validación (prepartido, objetivo: gol en 1T) ----------
res["encogimiento"] = {}
mejorA, mejor = None, 9
for A in (5, 10, 20, 40):
    P = construir(A)
    y = np.array([1 if p["ev"]["goles1"] else 0 for p in P]); g = np.array([p["grupo"] for p in P])
    X = np.array([[logit(p["lc"]), logit(p["vf"]), logit(p["lt"]), logit(p["vt"]), logit(p["liga"])] for p in P])
    s = ll(y, cv_pred(X, y, g)); res["encogimiento"][A] = round(s, 4)
    if s < mejor: mejor, mejorA = s, A
print("encogimiento (log-loss CV):", res["encogimiento"], "-> A =", mejorA)
P = construir(mejorA)
print("partidos cruzados:", len(P))
lams = np.array([lam(p["pO"]) for p in P]); g1 = np.array([1 if p["ev"]["goles1"] else 0 for p in P])
lo, hi = .2, .7
for _ in range(40):
    K = (lo + hi) / 2; lo, hi = (K, hi) if (1 - np.exp(-K * lams)).mean() < g1.mean() else (lo, K)
res["K_fraccion_goles_1T"] = round(K, 3)

# ---------- 4. modelos por minuto ----------
CAPAS = {
    "biblioteca": ["lib"],
    "mercado": ["mkt"],
    "biblioteca+mercado": ["lib", "mkt"],
    "biblioteca+directo": ["lib", "live"],
    "mercado+directo": ["mkt", "live"],
    "biblioteca+mercado+directo": ["lib", "mkt", "live"],
    # versiones parsimoniosas (1 número de biblioteca, 3 de directo) para evitar sobreajuste con ~900 casos
    "P: mercado+bib1": ["mkt1", "lib1"],
    "P: mercado+bib1+directo3": ["mkt1", "lib1", "live3"],
    "P: bib1+directo3": ["lib1", "live3"],
}
for M in (0, 10, 12, 15, 20):
    rows = []
    for p, L in zip(P, lams):
        gs = p["ev"]["goles1"]
        if any(t < M for t in gs): continue          # sólo 0-0 en el minuto M
        x = [e for e in p["ev"]["x"] if e[0] < M]
        c = lambda tipo, t=None: sum(1 for e in x if e[2].startswith(tipo) and (t is None or e[1] == t))
        pm = 1 - math.exp(-K * L * RESTO[M])
        # biblioteca "relativa": lo que sabemos del partido convertido a probabilidad desde el minuto M
        lib_pre = np.clip(0.5 * (p["lc"] + p["vf"]), .05, .95)
        lam_lib = -math.log(1 - lib_pre); lib_m = 1 - math.exp(-lam_lib * RESTO[M])
        feats = dict(
            lib=[logit(lib_m), logit(p["lc"]) - logit(p["liga"]), logit(p["vf"]) - logit(p["liga"]), logit(p["lt"]) - logit(p["liga"]),
                 logit(p["vt"]) - logit(p["liga"]), p["lcg"] + p["vfg"], logit(0.5 * (p["act_l"] + p["act_v"]))],
            mkt=[logit(pm), abs(math.log(p["oh"] / p["oa"]))],
            live=[c("tiro"), c("tiroP"), c("corner"), c("area"), c("regate"), sum(e[3] for e in x if e[2].startswith("tiro")),
                  max(c("tiro", 0), c("tiro", 1))],
            mkt1=[logit(pm)], lib1=[logit(lib_pre) - logit(p["liga"])], live3=[c("tiro"), c("tiroP"), c("corner")])
        rows.append(dict(f=feats, y=1 if gs else 0, g=p["grupo"], pm=pm, lib_m=lib_m, lib_pre=lib_pre, liga=p["liga"],
                         tiros=c("tiro"), puerta=c("tiroP"), corner=c("corner"), area=c("area"), xg=sum(e[3] for e in x if e[2].startswith("tiro"))))
    y = np.array([r["y"] for r in rows]); g = np.array([r["g"] for r in rows]); pm = np.array([r["pm"] for r in rows])
    out = dict(casos=len(y), real=round(100 * y.mean(), 1), mercado_esperaba=round(100 * pm.mean(), 1), modelos={})
    preds = {"mercado_crudo": pm}
    for nombre, capas in CAPAS.items():
        if M == 0 and any(c.startswith("live") for c in capas): continue
        X = np.array([sum((r["f"][c] for c in capas), []) for r in rows])
        pr = cv_pred(X, y, g, C=0.5); preds[nombre] = pr
        out["modelos"][nombre] = dict(logloss=round(ll(y, pr), 4), auc=round(roc_auc_score(y, pr), 3))
    out["modelos"]["mercado_crudo"] = dict(logloss=round(ll(y, pm), 4), auc=round(roc_auc_score(y, pm), 3))
    # mejoras incrementales (log-loss, IC 90 % bootstrap)
    inc = {}
    comp = [("biblioteca", "biblioteca+directo", "directo sobre biblioteca (lo que hace el usuario)"),
            ("mercado", "biblioteca+mercado", "biblioteca sobre la cuota"),
            ("biblioteca+mercado", "biblioteca+mercado+directo", "directo sobre biblioteca+cuota"),
            ("mercado", "mercado+directo", "directo sobre la cuota"),
            ("mercado_crudo", "P: mercado+bib1", "P: biblioteca(1 número) sobre cuota cruda"),
            ("P: mercado+bib1", "P: mercado+bib1+directo3", "P: directo(3 números) sobre cuota+biblioteca")]
    for a, b, txt in comp:
        if a in preds and b in preds:
            d, ic = boot_delta(y, preds[a], preds[b]); inc[txt] = dict(mejora_logloss=d, ic90=ic)
    out["incremental"] = inc
    # selecciones: los más claros según cada modelo -> acierto real, lo que decía el mercado, cuota justa
    sel = {}
    for nombre in preds:
        pr = preds[nombre]; orden = np.argsort(-pr)
        for frac in (0.05, 0.10, 0.20):
            k = max(1, int(len(y) * frac)); i = orden[:k]; ac = y[i].mean()
            se = math.sqrt(ac * (1 - ac) / k)
            sel[f"{nombre} top{int(frac*100)}%"] = dict(n=int(k), acierto=round(100 * ac, 1), ic90=[round(100 * (ac - 1.645 * se), 1), round(100 * (ac + 1.645 * se), 1)],
                                                         modelo=round(100 * pr[i].mean(), 1), mercado=round(100 * pm[i].mean(), 1), cuota_justa=round(1 / max(ac, 1e-3), 2))
    out["selecciones"] = sel
    # reglas "tipo usuario": biblioteca fuerte (tercio superior) + directo vivo
    q_lib = np.quantile([r["lib_pre"] for r in rows], [2 / 3, 0.9])
    reglas = {
        "biblioteca tercio alto": lambda r: r["lib_pre"] >= q_lib[0],
        "biblioteca 10 % alto": lambda r: r["lib_pre"] >= q_lib[1],
        "biblioteca tercio alto + ≥3 remates (≥1 a puerta)": lambda r: r["lib_pre"] >= q_lib[0] and r["tiros"] >= 3 and r["puerta"] >= 1,
        "biblioteca tercio alto + ≥5 remates": lambda r: r["lib_pre"] >= q_lib[0] and r["tiros"] >= 5,
        "biblioteca tercio alto + ≥2 córners + ≥3 remates": lambda r: r["lib_pre"] >= q_lib[0] and r["corner"] >= 2 and r["tiros"] >= 3,
        "biblioteca 10 % alto + ≥3 remates": lambda r: r["lib_pre"] >= q_lib[1] and r["tiros"] >= 3,
        "biblioteca tercio alto + mercado ≥ 65 % + ≥3 remates": lambda r: r["lib_pre"] >= q_lib[0] and r["pm"] >= .65 and r["tiros"] >= 3,
        "mercado ≥ 70 %": lambda r: r["pm"] >= .70,
        "mercado ≥ 70 % + biblioteca tercio alto + ≥3 remates": lambda r: r["pm"] >= .70 and r["lib_pre"] >= q_lib[0] and r["tiros"] >= 3,
        "0 remates (control)": lambda r: r["tiros"] == 0,
    }
    if M == 0:
        reglas = {k: v for k, v in reglas.items() if "remates" not in k}
    out["reglas"] = {}
    for n, fn in reglas.items():
        s = [r for r in rows if fn(r)]
        if len(s) < 8: continue
        ac = sum(r["y"] for r in s) / len(s); se = math.sqrt(ac * (1 - ac) / len(s))
        out["reglas"][n] = dict(n=len(s), acierto=round(100 * ac, 1), ic90=[round(100 * (ac - 1.645 * se), 1), round(100 * min(1, ac + 1.645 * se), 1)],
                                mercado=round(100 * np.mean([r["pm"] for r in s]), 1), cuota_justa=round(1 / ac, 2))
    if M > 0:
        from scipy.stats import fisher_exact
        base70 = [r for r in rows if r["pm"] >= .70]
        si = [r["y"] for r in base70 if r["lib_pre"] >= q_lib[0] and r["tiros"] >= 3]; no = [r["y"] for r in base70 if not (r["lib_pre"] >= q_lib[0] and r["tiros"] >= 3)]
        if si and no:
            pv = fisher_exact([[sum(si), len(si) - sum(si)], [sum(no), len(no) - sum(no)]], alternative="greater")[1]
            out["test_subgrupo_mercado70"] = dict(con_filtro=[len(si), round(100 * np.mean(si), 1)], resto=[len(no), round(100 * np.mean(no), 1)], p_valor_fisher=round(float(pv), 3),
                                                  nota="10 reglas x 4 minutos probadas: con Bonferroni haría falta p < 0.00125")
    # calibración por deciles del modelo completo (o biblioteca+mercado en M=0)
    best = "biblioteca+mercado+directo" if M > 0 else "biblioteca+mercado"
    pr = preds[best]; qs = np.quantile(pr, np.linspace(0, 1, 6)); cal = []
    for a, b in zip(qs[:-1], qs[1:]):
        i = (pr >= a) & (pr <= b)
        cal.append(dict(rango=f"{100*a:.0f}-{100*b:.0f}", n=int(i.sum()), predicho=round(100 * pr[i].mean(), 1), real=round(100 * y[i].mean(), 1)))
    out["calibracion_" + best] = cal
    out["max_prob_real_observada_top5"] = max(v["acierto"] for k, v in sel.items() if "top5%" in k)
    res[f"min{M}"] = out
    print(f"\n== Minuto {M} (0-0) · {len(y)} casos · real {out['real']} % · mercado {out['mercado_esperaba']} %")
    for n, v in out["modelos"].items(): print(f"   {n:30s} logloss {v['logloss']}  AUC {v['auc']}")
    for n, v in inc.items(): print(f"   + {n}: {v}")
    for n, v in out["reglas"].items(): print(f"   [{n}] {v}")

json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print("guardado", OUT)
