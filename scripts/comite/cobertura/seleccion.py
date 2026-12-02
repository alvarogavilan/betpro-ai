"""Selección walk-forward de reglas de valor en Bet365 (cierre) y evaluación de cobertura diaria.
  Entrenamiento: 2019-07-01..2024-06-30 · Validación: 2024-07-01..2025-06-30 · Test ciego: 2025-07-01..2026-11-30
Familias de candidatos (todas con la misma definición: lados, referencia, umbral de valor, banda de cuota):
  A) por segmento: un solo lado (H, D, A, Más2.5, Menos2.5, AH local, AH visitante)
  B) agrupadas: conjuntos de lados (D, 1X2, D+H, D+AH, D+H+AH, todo)
Criterio único: entrenamiento n>=150, ROI>0, positivo en >=3/5 temporadas; validación n>=50 y ROI>0.
Elección final (fijada antes de mirar el test): entre los supervivientes, el de MÁS DÍAS CUBIERTOS en entrenamiento.
Uso: python3 seleccion.py <tabla.pkl> <resultados.json>"""
import sys, json, itertools
import numpy as np, pandas as pd

TAB, OUT = sys.argv[1:3]
T = pd.read_pickle(TAB)
T["temporada"] = np.where(T.fecha.dt.month >= 7, T.fecha.dt.year, T.fecha.dt.year - 1)
T["dia"] = T.fecha.dt.normalize()
TR_END, VA_END, TE_END = pd.Timestamp("2024-06-30"), pd.Timestamp("2025-06-30"), pd.Timestamp("2026-11-30")
PER = {"train": ("2019-07-01", "2024-06-30"), "val": ("2024-07-01", "2025-06-30"), "test": ("2025-07-01", "2026-11-30"),
       # ventana con datos de las 38 ligas (las 16 «new» tienen cuota B365 desde 15-08-2025; los datos acaban el 27-11-2026)
       "test_operativo": ("2025-08-15", "2026-11-27")}
VMAX = 0.30  # fijado a priori: valores > 30 % se tratan como error de datos
MERC = {"H": "1X2", "D": "1X2", "A": "1X2", "O": "OU25", "U": "OU25", "AHH": "AH", "AHA": "AH"}

FAM_A = [(l,) for l in MERC]
FAM_B = [("D",), ("H", "D", "A"), ("D", "H"), ("D", "AHH", "AHA"), ("D", "H", "AHH", "AHA"), tuple(MERC)]
GRID_A = list(itertools.product(FAM_A, ["sharp", "avg"], [0.0, 0.01, 0.02, 0.03, 0.04, 0.06],
                                [(1.2, 2.0), (2.0, 3.0), (3.0, 4.5), (1.2, 3.0), (2.0, 4.5), (1.2, 4.5)]))
GRID_B = list(itertools.product(FAM_B, ["sharp", "avg"], [-0.02, -0.01, 0.0, 0.01, 0.02, 0.03],
                                [(1.5, 4.5), (2.0, 4.5), (1.2, 6.0)]))

def periodo(df, p):
    a, b = PER[p]; return df[(df.fecha >= a) & (df.fecha <= b)]

def aplicar(df, lados, ref, t, lo, hi):
    v = df["v_" + ref]
    s = df[df.lado.isin(lados) & (v >= t) & (v <= VMAX) & (df.cuota >= lo) & (df.cuota < hi)].copy()
    s["edge"] = s["v_" + ref]
    # como mucho una apuesta por partido y mercado (la de más valor)
    return s.sort_values("edge", ascending=False).drop_duplicates(["partido", "mercado"]).sort_values(["fecha", "edge"], ascending=[True, False])

def stats(s):
    n = len(s)
    if n == 0: return dict(n=0, roi=0.0, z=0.0)
    pl = s.pl.values
    return dict(n=n, roi=round(100 * pl.mean(), 2), z=round(float(pl.mean() / max(1e-9, pl.std(ddof=1) / np.sqrt(n))), 2) if n > 2 else 0.0,
                acierto=round(100 * (pl > 0).mean(), 1), cuota=round(float(s.cuota.mean()), 2))

def ndias(p): a, b = PER[p]; return (pd.Timestamp(b) - pd.Timestamp(a)).days + 1

parts = {p: periodo(T, p) for p in PER}
cands = []
for fam, grid in (("A", GRID_A), ("B", GRID_B)):
    for lados, ref, t, (lo, hi) in grid:
        s = aplicar(parts["train"], lados, ref, t, lo, hi); st = stats(s)
        if st["n"] < 150: continue
        by = s.groupby("temporada").pl.mean()
        st.update(temp_pos=int((by > 0).sum()), temp_tot=int(len(by)), cobertura=round(s.dia.nunique() / ndias("train"), 3))
        sv = aplicar(parts["val"], lados, ref, t, lo, hi); stv = stats(sv); stv["cobertura"] = round(sv.dia.nunique() / ndias("val"), 3)
        cands.append(dict(familia=fam, lados="+".join(lados), ref=ref, t=t, lo=lo, hi=hi, train=st, val=stv))
pas1 = [c for c in cands if c["train"]["roi"] > 0 and c["train"]["temp_pos"] >= 3]
pas2 = [c for c in pas1 if c["val"]["n"] >= 50 and c["val"]["roi"] > 0]
print(f"Candidatos: A={len(GRID_A)} B={len(GRID_B)} total={len(GRID_A)+len(GRID_B)}; evaluables (n>=150)={len(cands)}; pasan train={len(pas1)}; pasan val={len(pas2)}")
for c in sorted(pas2, key=lambda c: -c["train"]["cobertura"]):
    print(f"  [{c['familia']}] {c['lados']:12s} {c['ref']:5s} v>={c['t']:+.2f} [{c['lo']},{c['hi']}) train roi {c['train']['roi']:5.1f} n {c['train']['n']:5d} cob {c['train']['cobertura']:.2f} {c['train']['temp_pos']}/5 | val roi {c['val']['roi']:5.1f} n {c['val']['n']} cob {c['val']['cobertura']:.2f}")
elegida = max(pas2, key=lambda c: (c["train"]["cobertura"], c["train"]["roi"]))
# alternativa "rentabilidad": máximo z en entrenamiento entre supervivientes
alt = max(pas2, key=lambda c: c["train"]["z"])
avg_surv = [c for c in pas2 if c["ref"] == "avg"]
elegida_avg = max(avg_surv, key=lambda c: (c["train"]["cobertura"], c["train"]["roi"])) if avg_surv else None

def informe(P, p):
    out = stats(P)
    if out["n"] == 0: return out
    a, b = PER[p]
    pl = P.pl.values * 100
    out["beneficio_100"] = int(round(pl.sum()))
    eq = np.r_[0, np.cumsum(pl)]; out["max_drawdown_100"] = int(round(float((np.maximum.accumulate(eq) - eq).max())))
    r = m = 0
    for x in P.pl.values: r = r + 1 if x < 0 else 0; m = max(m, r)
    out["racha_perdedora"] = m
    mes = P.groupby(P.fecha.dt.to_period("M")).pl.sum()
    out["meses_verdes"] = f"{int((mes > 0).sum())}/{len(mes)}"
    dias = pd.date_range(a, b); con = set(P.dia)
    flag = pd.Series([d in con for d in dias], index=dias)
    out["dias_con_apuesta"] = f"{int(flag.sum())}/{len(dias)}"
    r = m = 0
    for x in flag.values: r = r + 1 if not x else 0; m = max(m, r)
    out["max_dias_seguidos_sin_apuesta"] = m
    vac = (~flag).groupby(flag.index.to_period("M")).sum()
    out["dias_vacios_mes_media"] = round(float(vac.mean()), 1); out["dias_vacios_mes_peor"] = int(vac.max())
    out["dias_vacios_por_mes"] = {str(k): int(v) for k, v in vac.items()}
    out["roi_por_mes"] = {str(k): round(100 * v, 1) for k, v in P.groupby(P.fecha.dt.to_period("M")).pl.mean().items()}
    out["apuestas_por_mes"] = {str(k): int(v) for k, v in P.groupby(P.fecha.dt.to_period("M")).size().items()}
    out["por_lado"] = {k: stats(g) for k, g in P.groupby("lado")}
    out["por_region"] = {k: stats(g) for k, g in P.groupby("region")}
    out["por_referencia"] = {k: stats(g) for k, g in P.groupby("ref")}
    out["dias_vacios_por_dia_semana"] = pd.Series([d.day_name() for d in dias if d not in con]).value_counts().to_dict()
    return out

def evaluar(c):
    lados = tuple(c["lados"].split("+"))
    Pall = aplicar(T, lados, c["ref"], c["t"], c["lo"], c["hi"])
    r = dict(regla=c, por_temporada={int(k): stats(g) for k, g in Pall.groupby("temporada")})
    for p in PER: r[p] = informe(periodo(Pall, p), p)
    Pte = periodo(Pall, "test")
    r["tope_diario_test"] = {}; r["tope_diario_val"] = {}
    for N in (2, 4, 6, 10):
        for p, key in (("test", "tope_diario_test"), ("val", "tope_diario_val")):
            X = periodo(Pall, p).sort_values(["dia", "edge"], ascending=[True, False]).groupby("dia").head(N).sort_values(["fecha", "edge"], ascending=[True, False])
            ir = informe(X, p)
            r[key][N] = {k: ir[k] for k in ("n", "roi", "acierto", "cuota", "beneficio_100", "max_drawdown_100", "meses_verdes")}
    return r, Pte

res = dict(candidatos=dict(familia_A=len(GRID_A), familia_B=len(GRID_B), evaluables=len(cands), pasan_train=len(pas1), pasan_val=len(pas2)),
           supervivientes=pas2)
res["elegida"], Pte = evaluar(elegida)
res["alternativa_max_z"], _ = evaluar(alt)
# Poda fijada con train+val: quitar de la elegida los lados con ROI<0 en entrenamiento Y en validación
el = res["elegida"]
quitar = [l for l in el["train"]["por_lado"] if el["train"]["por_lado"][l]["roi"] < 0 and el["val"]["por_lado"].get(l, {"roi": 0})["roi"] < 0]
ref_c = dict(elegida); ref_c["lados"] = "+".join(l for l in elegida["lados"].split("+") if l not in quitar)
res["refinada"], Pref = evaluar(ref_c); res["refinada"]["lados_quitados"] = quitar
print("Lados quitados en la poda:", quitar)
if elegida_avg: res["elegida_solo_media"], Pavg_te = evaluar(elegida_avg)
# test ciego de TODOS los supervivientes (transparencia: ¿la elegida es representativa?)
res["test_todos_supervivientes"] = []
for c in pas2:
    s = aplicar(parts["test"], tuple(c["lados"].split("+")), c["ref"], c["t"], c["lo"], c["hi"])
    res["test_todos_supervivientes"].append(dict(regla=f"{c['lados']}|{c['ref']}|{c['t']}|{c['lo']}-{c['hi']}", **stats(s), cobertura=round(s.dia.nunique() / ndias("test"), 3)))

# ---- techo de cobertura y estimación (NO resultado) con más ligas
te = parts["test"]
m1 = te[te.mercado == "1X2"]
part_dia = m1.groupby("dia").partido.nunique()
dias = pd.date_range(*PER["test"])
M = pd.Series(0, index=dias); M.loc[part_dia.index] = part_dia.values
res["test_dias_con_algun_partido"] = int((M > 0).sum())
def tasa(P, base): return P.partido.nunique() / max(1, base.partido.nunique())
est = {}
for nombre, P, base in (("sharp_BFE_o_Pinnacle", Pte, m1), ("refinada_sharp", periodo(Pref, "test"), m1), ("solo_media_mercado", Pavg_te if elegida_avg else None, m1)):
    if P is None: continue
    r = tasa(P, base)
    pred_actual = float(((1 - r) ** M).sum())
    real = int(sum(1 for d in dias if d not in set(P.dia)))
    e = dict(prob_apuesta_por_partido=round(r, 4), dias_vacios_reales=real, dias_vacios_modelo_sin_ligas_extra=round(pred_actual, 1))
    for extra in (20, 50, 100, 200):
        v = float(((1 - r) ** (M + extra)).sum())
        e[f"+{extra}_partidos_dia"] = dict(dias_vacios_esperados=round(v, 1), por_mes=round(v / 17, 2))
    est[nombre] = e
res["estimacion_mundial"] = est
res["partidos_por_dia_test"] = dict(media=round(float(M.mean()), 1), mediana=float(M.median()),
                                   por_dia_semana={k: round(float(v), 1) for k, v in M.groupby(M.index.day_name()).mean().items()})
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)

def show(k):
    r = res[k]; print(f"\n=== {k}: {r['regla']['lados']} ref={r['regla']['ref']} v>={r['regla']['t']} cuota [{r['regla']['lo']},{r['regla']['hi']})")
    for s, v in r["por_temporada"].items(): print("  temp", s, v)
    for p in PER: print(" ", p, {a: b for a, b in r[p].items() if a not in ("dias_vacios_por_mes", "roi_por_mes", "apuestas_por_mes")})
    print("  tope test", r["tope_diario_test"]); print("  tope val", r["tope_diario_val"])
for k in ("elegida", "refinada", "alternativa_max_z", "elegida_solo_media"):
    if k in res: show(k)
print("\nTest de todos los supervivientes:")
for x in sorted(res["test_todos_supervivientes"], key=lambda x: -x["cobertura"]): print(" ", x)
print("dias con partido:", res["test_dias_con_algun_partido"], res["partidos_por_dia_test"])
print("EST", json.dumps(est, indent=1))
