"""Un mes de apuestas ficticias (100 € cada una) con TODO lo que tiene cuota real, elegido a ciegas.

Mes de prueba: 26/10/2026 - 25/11/2026 (los últimos 30 días con resultados). Todo se elige SOLO con los datos
anteriores (2019-07 a 2026-10-25) y luego se aplica tal cual al mes.
Estrategias:
  1) Valor: Bet365 paga más que la probabilidad del mercado afilado (Pinnacle o Betfair Exchange) en 1X2,
     más/menos 2.5 y hándicap asiático. Umbral elegido en entrenamiento.
  2) Patrones: mercado (1, X, 2, más/menos 2.5, hándicap local/visitante) x liga x franja de cuota. Se quedan
     los que ganaron >= 5 % con 200+ apuestas y en la mayoría de temporadas.
  3) Lo «seguro» sin cuota (amarillas, córners, goles): solo se cuentan aciertos y fallos.
Uso: python3 -I mes_todo.py <carpeta_csv> <reglas_seguras.json> <salida.json>
"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime

DATA, SEG, OUT = sys.argv[1:4]
INI, FIN = datetime(2026, 10, 26), datetime(2026, 11, 25)

def f(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fl(x):
    try: return float(x)
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass

def ah_pago(diff, linea, cuota):
    """Beneficio por 1 € en hándicap asiático (local con línea `linea`), con líneas de cuarto repartidas."""
    def una(l):
        x = diff + l
        return (cuota - 1) if x > 0 else (0 if x == 0 else -1) if abs(x) < 1e-9 or x < 0 else 0
    def single(l):
        x = diff + l
        if x > 1e-9: return cuota - 1
        if abs(x) < 1e-9: return 0.0
        return -1.0
    if abs((linea * 4) % 2 - 1) < 1e-9:   # línea de cuarto (.25/.75)
        return (single(linea - 0.25) + single(linea + 0.25)) / 2
    return single(linea)

bets = []   # (fecha, temporada, liga, mercado, cuota_b365, prob_afilada o None, beneficio_por_100, ok)
rows_mes = []
for path in glob.glob(os.path.join(DATA, "*_*.csv")):
    b = os.path.basename(path)
    if b.startswith("new_"): continue
    season = b.split("_")[1][:4]
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError): continue
        if not d or d > FIN: continue
        if d >= INI: rows_mes.append(r | {"_d": d})
        div = r["Div"]; res = 0 if hg > ag else (1 if hg == ag else 2); g = hg + ag
        B = [f(r.get(k)) for k in ("B365H", "B365D", "B365A")]
        S = [f(r.get(k)) or f(r.get(k.replace("PS", "PP"))) for k in ("PSH", "PSD", "PSA")]
        if None in S: S = [f(r.get(k)) for k in ("BFEH", "BFED", "BFEA")]
        if None not in B:
            ps = None
            if None not in S: inv = [1 / x for x in S]; s = sum(inv); ps = [x / s for x in inv]
            for i, m in enumerate(("1 (local)", "X (empate)", "2 (visitante)")):
                ok = res == i
                bets.append((d, season, div, m, B[i], ps[i] if ps else None, (B[i] - 1) * 100 if ok else -100, ok))
        bo, bu = f(r.get("B365>2.5")), f(r.get("B365<2.5"))
        so, su = f(r.get("P>2.5")) or f(r.get("PP>2.5")), f(r.get("P<2.5")) or f(r.get("PP<2.5"))
        if not (so and su): so, su = f(r.get("BFE>2.5")), f(r.get("BFE<2.5"))
        if bo and bu:
            po = (1 / so) / (1 / so + 1 / su) if so and su else None
            bets.append((d, season, div, "Más de 2.5", bo, po, (bo - 1) * 100 if g > 2 else -100, g > 2))
            bets.append((d, season, div, "Menos de 2.5", bu, 1 - po if po else None, (bu - 1) * 100 if g < 3 else -100, g < 3))
        line, ah, aa = fl(r.get("AHh")), f(r.get("B365AHH")), f(r.get("B365AHA"))
        sh, sa = f(r.get("PAHH")), f(r.get("PAHA"))
        if not (sh and sa): sh, sa = f(r.get("BFEAHH")), f(r.get("BFEAHA"))
        if line is not None and ah and aa:
            ph = (1 / sh) / (1 / sh + 1 / sa) if sh and sa else None
            gh, ga = ah_pago(hg - ag, line, ah) * 100, ah_pago(ag - hg, -line, aa) * 100
            bets.append((d, season, div, "Hándicap asiático local", ah, ph, gh, gh > 0))
            bets.append((d, season, div, "Hándicap asiático visitante", aa, 1 - ph if ph else None, ga, ga > 0))

train = [x for x in bets if x[0] < INI]; mes = [x for x in bets if INI <= x[0] <= FIN]
def resumen(sel):
    n = len(sel); w = sum(1 for x in sel if x[7]); p = sum(x[6] for x in sel)
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, beneficio=round(p), roi=round(p / n, 2) if n else None)

# ---- 1) Valor ----
def valor(sel, u, mercados): return [x for x in sel if x[5] and x[3] in mercados and x[4] * x[5] - 1 >= u and x[4] <= 10]
valor_res = {}; elegidas = []
for nombre, mk in (("Valor 1X2", {"1 (local)", "X (empate)", "2 (visitante)"}), ("Valor más/menos 2.5", {"Más de 2.5", "Menos de 2.5"}),
                   ("Valor hándicap asiático", {"Hándicap asiático local", "Hándicap asiático visitante"})):
    tr = {u: resumen(valor(train, u, mk)) for u in (0.02, 0.03, 0.05, 0.08)}
    ok = [u for u, v in tr.items() if v["apuestas"] >= 500] or [0.05]
    u = max(ok, key=lambda u: tr[u]["roi"])
    sel = valor(mes, u, mk)
    valor_res[nombre] = dict(umbral=f"{int(u*100)} %", entreno=tr[u], mes=resumen(sel))
    elegidas += [(nombre, x) for x in sel]

# ---- 2) Patrones liga x mercado x franja ----
FR = [(1.01, 1.30), (1.30, 1.60), (1.60, 2.00), (2.00, 2.50), (2.50, 3.50), (3.50, 6.00), (6.00, 15.0)]
def franja(o):
    for lo, hi in FR:
        if lo <= o < hi: return f"{lo:.2f}-{hi:.2f}"
grupos = defaultdict(list)
for x in train:
    fr = franja(x[4])
    if fr: grupos[(x[2], x[3], fr)].append(x)
patrones = []
for k, sel in grupos.items():
    if len(sel) < 200: continue
    r = resumen(sel)
    if r["roi"] < 5: continue
    por_temp = defaultdict(float)
    for x in sel: por_temp[x[1]] += x[6]
    pos = sum(1 for v in por_temp.values() if v > 0)
    if pos / len(por_temp) < 0.6: continue
    patrones.append(dict(liga=k[0], mercado=k[1], franja=k[2], entreno=r, temporadasPositivas=f"{pos}/{len(por_temp)}"))
claves = {(p["liga"], p["mercado"], p["franja"]) for p in patrones}
sel_pat = [x for x in mes if (x[2], x[3], franja(x[4])) in claves]
elegidas += [("Patrones liga x cuota", x) for x in sel_pat]
for p in patrones:
    s = [x for x in sel_pat if (x[2], x[3], franja(x[4])) == (p["liga"], p["mercado"], p["franja"])]
    p["mes"] = resumen(s)
patrones.sort(key=lambda p: -p["entreno"]["roi"])

# ---- 3) Seguras sin cuota ----
REG = json.load(open(SEG))
def pcum(l, k):
    import math
    return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
def lam_de(O, U):
    p = (1 / O) / (1 / O + 1 / U); lo, hi = 0.1, 8.0
    for _ in range(40):
        m = (lo + hi) / 2
        if 1 - pcum(m, 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2
def banda(x, c, n):
    for a, b in zip(c, n):
        if x < a: return b
    return n[-1]
seg = defaultdict(lambda: [0, 0]); seg_dias = defaultdict(lambda: [0, 0])
for r in rows_mes:
    H, D, A, O, U = (f(r.get(k)) for k in ("B365H", "B365D", "B365A", "B365>2.5", "B365<2.5"))
    if None in (H, D, A, O, U): continue
    lam = lam_de(O, U); pfav = max(1 / H, 1 / A) / (1 / H + 1 / D + 1 / A)
    gb = banda(lam, (2.2, 2.6, 3.0, 3.4), ("goles esp. <2.2", "goles esp. 2.2-2.6", "goles esp. 2.6-3.0", "goles esp. 3.0-3.4", "goles esp. 3.4+"))
    fb = banda(pfav, (0.45, 0.55, 0.65, 0.75), ("favorito <45 %", "favorito 45-55 %", "favorito 55-65 %", "favorito 65-75 %", "favorito 75 %+"))
    rg = next((x for x in REG if x["liga"] in ("*", r["Div"]) and x["goles"] in ("*", gb) and x["favorito"] in ("*", fb)), None)
    if not rg: continue
    n = lambda k: int(r[k]) if r.get(k, "").isdigit() else None
    hg, ag, hh, ha, hc, ac, hy, ay = (n(k) for k in ("FTHG", "FTAG", "HTHG", "HTAG", "HC", "AC", "HY", "AY"))
    mk = rg["mercado"]; v = None
    if "amarillas" in mk and hy is not None: v = hy + ay < float(mk.split()[2])
    elif "córners" in mk and hc is not None: v = (hc + ac > float(mk.split()[2])) if mk.startswith("Más") else (hc + ac < float(mk.split()[2]))
    elif "goles" in mk and mk.startswith(("Más", "Menos")): x = hg + ag; v = x > float(mk.split()[2]) if mk.startswith("Más") else x < float(mk.split()[2])
    elif mk.startswith("2ª parte"): v = hg + ag - hh - ha < 3.5
    elif mk == "El favorito marca": v = (hg if H <= A else ag) > 0
    if v is None: continue
    s = seg[mk]; s[0] += 1; s[1] += v
    dd = seg_dias[r["_d"].strftime("%Y-%m-%d")]; dd[0] += 1; dd[1] += v

# ---- calendario del mes ----
dias = defaultdict(lambda: dict(apuestas=0, aciertos=0, beneficio=0.0, estrategias=defaultdict(float)))
vistas = set()
for nombre, x in elegidas:
    key = (x[0], x[2], x[3], x[4], nombre)
    if key in vistas: continue
    vistas.add(key)
    d = dias[x[0].strftime("%Y-%m-%d")]; d["apuestas"] += 1; d["aciertos"] += x[7]; d["beneficio"] += x[6]; d["estrategias"][nombre] += x[6]
cal = {k: dict(apuestas=v["apuestas"], aciertos=v["aciertos"], beneficio=round(v["beneficio"]), estrategias={a: round(b) for a, b in v["estrategias"].items()},
               seguras=dict(apuestas=seg_dias[k][0], fallos=seg_dias[k][0] - seg_dias[k][1]) if k in seg_dias else None) for k, v in sorted(dias.items())}
for k, v in seg_dias.items():
    if k not in cal: cal[k] = dict(apuestas=0, aciertos=0, beneficio=0, estrategias={}, seguras=dict(apuestas=v[0], fallos=v[0] - v[1]))
cal = dict(sorted(cal.items()))
tot = sum(v["beneficio"] for v in cal.values()); nap = sum(v["apuestas"] for v in cal.values())
por_estr = defaultdict(lambda: [0, 0, 0.0])
for nombre, x in elegidas: e = por_estr[nombre]; e[0] += 1; e[1] += x[7]; e[2] += x[6]
out = dict(mes=f"{INI.date()} a {FIN.date()}", entrenamientoHasta=str(INI.date()), apuestasEntreno=len(train), apuestasPosiblesMes=len(mes),
           total=dict(apuestas=nap, beneficio=round(tot), roi=round(tot / nap, 2) if nap else None, diasPositivos=sum(1 for v in cal.values() if v["beneficio"] > 0),
                      diasNegativos=sum(1 for v in cal.values() if v["beneficio"] < 0), diasConApuestas=sum(1 for v in cal.values() if v["apuestas"])),
           porEstrategia={k: dict(apuestas=v[0], acierto=round(100 * v[1] / v[0], 1), beneficio=round(v[2]), roi=round(v[2] / v[0], 2)) for k, v in por_estr.items()},
           valor=valor_res, patrones=patrones, seguras={k: dict(apuestas=v[0], fallos=v[0] - v[1], acierto=round(100 * v[1] / v[0], 1)) for k, v in seg.items()}, dias=cal)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(json.dumps({k: out[k] for k in ("mes", "apuestasEntreno", "apuestasPosiblesMes", "total", "porEstrategia", "valor", "seguras")}, ensure_ascii=False, indent=1))
print("patrones elegidos", len(patrones))
for p in patrones[:15]: print("  ", p["liga"], p["mercado"], p["franja"], p["entreno"], p["temporadasPositivas"], "MES", p["mes"])
for k, v in cal.items(): print(k, v["apuestas"], v["beneficio"], v["estrategias"], v["seguras"])
