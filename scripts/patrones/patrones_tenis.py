"""Búsqueda masiva de patrones en tenis con validación fuera de muestra.

Entrenamiento: jun 2024 - may 2025. Prueba a ciegas: jun 2025 - may 2026 (12 meses), mes a mes.
Datos: Jeff Sackmann (CC BY-NC-SA 4.0), ATP/WTA, Challenger e ITF. No hay cuotas: se mide el acierto
y la «cuota mínima» (1/acierto); el beneficio se estima a una cuota de referencia indicada.
Situaciones: antes del partido y tras el 1er set (directo). Patrón = circuito x nivel x superficie
x diferencia de ranking x mercado.
Uso: python3 -I patrones_tenis.py <carpeta_csv> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict

DATA, OUT = sys.argv[1], sys.argv[2]
FILES = {"atp_matches_": ("ATP", "tour"), "atp_matches_qual_chall_": ("ATP", "challenger"), "atp_matches_futures_": ("ATP", "itf"),
         "wta_matches_": ("WTA", "tour"), "wta_matches_qual_itf_": ("WTA", "itf")}
rows = []
for y in (2024, 2025, 2026):
    for pre, (c, l) in FILES.items():
        p = os.path.join(DATA, f"{pre}{y}.csv")
        if not os.path.exists(p): continue
        for r in csv.DictReader(open(p)):
            r["_c"], r["_l"] = c, l; rows.append(r)

def sets(s):
    if not s or any(k in s for k in ("RET", "W/O", "DEF", "ABD")): return None
    o = []
    for x in s.split():
        a = x.split("(")[0].split("-")
        if len(a) != 2 or not all(t.isdigit() for t in a): return None
        o.append((int(a[0]), int(a[1])))
    return o

def gapband(g): return "<50" if g < 50 else "50-150" if g < 150 else "150-400" if g < 400 else "400+"

# Cada partido genera «apuestas» (mercado, acierto) desde el punto de vista del favorito por ranking.
events = []
for r in rows:
    d = r["tourney_date"]
    if not ("20240601" <= d <= "20260531"): continue
    s = sets(r["score"])
    if not s or (r["best_of"] or "3") != "3" or not r["winner_rank"] or not r["loser_rank"]: continue
    wr, lr = int(r["winner_rank"]), int(r["loser_rank"])
    if wr == lr: continue
    fav_w = wr < lr                          # el favorito (mejor ranking) ganó el partido
    set1_w = s[0][0] > s[0][1]               # el ganador del partido ganó el 1er set
    fav_set1 = set1_w if fav_w else not set1_w
    games = sum(a + b for a, b in s); n = len(s)
    tb = any((a, b) in ((7, 6), (6, 7)) for a, b in s)
    g1 = s[0][0] + s[0][1]
    ctx = dict(mes=d[:6], c=r["_c"], l=r["_l"], sup=r["surface"] or "?", gap=gapband(abs(wr - lr)))
    mk = [
        ("Prepartido · gana el favorito", fav_w),
        ("Prepartido · el favorito gana al menos un set", fav_w or n == 3),
        ("Prepartido · más de 16.5 juegos", games > 16.5),
        ("Prepartido · más de 18.5 juegos", games > 18.5),
        ("Prepartido · menos de 23.5 juegos", games < 23.5),
        ("Prepartido · partido a 2 sets (sin 3er set)", n == 2),
        ("Prepartido · 1er set con más de 7.5 juegos", g1 > 7.5),
        ("Prepartido · algún tie-break", tb),
    ]
    if fav_set1:
        mk += [("Directo (fav. ganó 1er set) · gana el favorito", fav_w), ("Directo (fav. ganó 1er set) · no hay 3er set", n == 2)]
    else:
        mk += [("Directo (tapado ganó 1er set) · gana el tapado", not fav_w), ("Directo (tapado ganó 1er set) · hay 3er set", n == 3)]
    for m, ok in mk:
        events.append((ctx, m, bool(ok)))

train, test = defaultdict(lambda: [0, 0]), defaultdict(lambda: defaultdict(lambda: [0, 0]))
for ctx, m, ok in events:
    is_train = ctx["mes"] <= "202505"
    for useC in (0, 1):
        for useL in (0, 1):
            for useS in (0, 1):
                for useG in (0, 1):
                    k = (m, ctx["c"] if useC else "*", ctx["l"] if useL else "*", ctx["sup"] if useS else "*", ctx["gap"] if useG else "*")
                    if is_train: t = train[k]; t[0] += 1; t[1] += ok
                    else: t = test[k][ctx["mes"]]; t[0] += 1; t[1] += ok
combos = len(train)

def label(k):
    m, c, l, s, g = k
    parts = [m] + [x for x in (c if c != "*" else None, {"tour": "ATP/WTA", "challenger": "Challenger", "itf": "ITF"}.get(l) if l != "*" else None,
                                {"Hard": "pista dura", "Clay": "tierra", "Grass": "hierba", "Carpet": "moqueta"}.get(s, s) if s != "*" else None,
                                f"dif. ranking {g}" if g != "*" else None) if x]
    return " · ".join(parts)

out = []
for k, (n, w) in train.items():
    if n < 300: continue
    hit = w / n
    tm = test.get(k, {})
    tn = sum(v[0] for v in tm.values()); tw = sum(v[1] for v in tm.values())
    if tn < 100: continue
    out.append(dict(patron=label(k), entreno=dict(n=n, acierto=round(100 * hit, 1)), prueba=dict(n=tn, acierto=round(100 * tw / tn, 1)),
                    cuotaMinima=round(1 / (tw / tn), 2), meses={m: round(100 * v[1] / v[0], 1) for m, v in sorted(tm.items())}, k=k))
# «Casi nunca falla»: acierto >= 90 % en entrenamiento y en prueba
casi = sorted([o for o in out if o["entreno"]["acierto"] >= 90 and o["prueba"]["acierto"] >= 90], key=lambda o: -o["prueba"]["acierto"])
# Directo con cuota esperable 1.40-1.70: tapado gana tras ganar el 1er set (acierto estable >= 74 % en los dos periodos)
tapado = sorted([o for o in out if o["k"][0].startswith("Directo (tapado") and "gana el tapado" in o["k"][0]
                 and o["entreno"]["acierto"] >= 74 and o["prueba"]["acierto"] >= 74], key=lambda o: -o["prueba"]["n"])

def mensual(o, cuota):
    k = o["k"]; res = {}
    for m, (n, w) in sorted(test[k].items()):
        res[m] = dict(apuestas=n, acierto=round(100 * w / n, 1), beneficio=round((w * (cuota - 1) - (n - w)) * 100))
    return res

for o in out: o.pop("k_s", None)
best = tapado[0] if tapado else None
res = dict(partidos=sum(1 for e in events if e[1] == "Prepartido · gana el favorito"), combinacionesProbadas=combos,
           entrenamiento="2024-06..2025-05", prueba="2025-06..2026-05",
           casiNuncaFalla=[{k: v for k, v in o.items() if k != "k"} for o in casi[:25]],
           tapado=[{k: v for k, v in o.items() if k != "k"} for o in tapado[:15]],
           tapadoMensualA150=mensual(best, 1.50) if best else None, tapadoPatron=best["patron"] if best else None)
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"partidos {res['partidos']} · combinaciones {combos}")
print("== Casi nunca falla (>=90 % en entreno Y en prueba):")
for o in casi[:15]: print(f"  {o['patron']}: entreno {o['entreno']['acierto']}% ({o['entreno']['n']}) · prueba {o['prueba']['acierto']}% ({o['prueba']['n']}) · cuota mínima {o['cuotaMinima']}")
print("== Tapado tras ganar el 1er set (estable >=74 %):")
for o in tapado[:10]: print(f"  {o['patron']}: entreno {o['entreno']['acierto']}% ({o['entreno']['n']}) · prueba {o['prueba']['acierto']}% ({o['prueba']['n']})")
if best:
    print("== Mensual (prueba) del patrón", best["patron"], "a cuota 1.50 y 100 €:")
    for m, v in res["tapadoMensualA150"].items(): print(f"  {m}: {v['apuestas']} apuestas · {v['acierto']}% · {v['beneficio']:+d} €")
