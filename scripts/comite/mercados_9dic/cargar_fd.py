"""Carga football-data (22 ligas, 2005-2026) en un parquet con AH y más/menos 2,5 (apertura y cierre).
Cuota usada: Bet365 si existe; si no, precio justo de la media (sin margen) dividido por 1,05."""
import csv, glob, os, sys, math
import pandas as pd
FD, OUT = sys.argv[1], sys.argv[2]
def f(x):
    try:
        v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def g(x):
    try: return float(x)
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return pd.to_datetime(s, format=fmt)
        except Exception: pass
def con_margen(a, b):
    if not (a and b): return None, None
    pa, pb = 1/a, 1/b; s = pa+pb
    return 1/(pa/s*1.05), 1/(pb/s*1.05)
rows = []
for p in sorted(glob.glob(os.path.join(FD, "*_*.csv"))):
    lg = os.path.basename(p).split("_")[0]
    for r in csv.DictReader(open(p, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", ""))
        try: hg, ag = int(r["FTHG"]), int(r["FTAG"])
        except (KeyError, ValueError, TypeError): continue
        if d is None: continue
        try: hh, ha = int(r["HTHG"]), int(r["HTAG"])
        except (KeyError, ValueError, TypeError): hh = ha = None
        o = dict(fecha=d, liga=lg, local=r.get("HomeTeam"), visit=r.get("AwayTeam"), hg=hg, ag=ag, hth=hh, hta=ha)
        # AH apertura
        if f(r.get("B365AHH")) and g(r.get("AHh")) is not None:
            o.update(ah=g(r["AHh"]), ahH=f(r["B365AHH"]), ahA=f(r["B365AHA"]), ah_src="B365")
        elif g(r.get("BbAHh")) is not None and f(r.get("BbAvAHH")):
            hH, hA = con_margen(f(r.get("BbAvAHH")), f(r.get("BbAvAHA")))
            o.update(ah=g(r["BbAHh"]), ahH=hH, ahA=hA, ah_src="avg-5%")
        # OU apertura
        if f(r.get("B365>2.5")):
            o.update(ov=f(r["B365>2.5"]), un=f(r.get("B365<2.5")), ou_src="B365")
        elif f(r.get("BbAv>2.5")):
            a, b = con_margen(f(r.get("BbAv>2.5")), f(r.get("BbAv<2.5")))
            o.update(ov=a, un=b, ou_src="avg-5%")
        # cierre y Pinnacle (2019+)
        o.update(ahc=g(r.get("AHCh")), ahcH=f(r.get("B365CAHH")), ahcA=f(r.get("B365CAHA")),
                 ovc=f(r.get("B365C>2.5")), unc=f(r.get("B365C<2.5")),
                 pahH=f(r.get("PAHH")), pahA=f(r.get("PAHA")), pcahH=f(r.get("PCAHH")), pcahA=f(r.get("PCAHA")),
                 pov=f(r.get("P>2.5")), pun=f(r.get("P<2.5")), pcov=f(r.get("PC>2.5")), pcun=f(r.get("PC<2.5")),
                 b365H=f(r.get("B365H")), b365D=f(r.get("B365D")), b365A=f(r.get("B365A")))
        rows.append(o)
df = pd.DataFrame(rows).sort_values("fecha").reset_index(drop=True)
df.to_parquet(OUT)
print(len(df), df.fecha.min(), df.fecha.max())
print(df.groupby(df.fecha.dt.year)[["ah", "ov", "ahc", "ahcH", "pahH"]].count().to_string())
