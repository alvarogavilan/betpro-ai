"""1X2 con valor (local, empate y visitante) en 38 ligas, una apuesta por partido (la de más ventaja): rentabilidad y días con apuesta.
Uso: python3 valor_1x2.py <carpeta_fd>"""
import runpy, sys, io, contextlib, datetime
from collections import defaultdict
sys.argv = ["x", sys.argv[1], "/dev/null"]
with contextlib.redirect_stdout(io.StringIO()): g = runpy.run_path(__file__.replace("valor_1x2.py", "valor_mundo.py"))
C = g["C"]
def ok(c, eH, eD):
    return (c["k"] == "D" and c["v"] >= eD and 2.0 <= c["o"] < 4.5) or (c["k"] in "HA" and c["v"] >= eH and 1.5 <= c["o"] < 4.5)
for eH, eD in ((0.02, 0.0), (0.01, 0.0), (0.03, 0.0), (0.02, 0.02)):
    best = {}
    for c in C:
        if not ok(c, eH, eD): continue
        k = (c["liga"], c["f"], c["o"] if False else None)
    # agrupar por partido: liga+fecha+cuotas no identifican; usamos índice de 3 en 3 (H,D,A consecutivos)
    sel = []
    for i in range(0, len(C) - 2, 3):
        trio = [c for c in C[i:i + 3] if ok(c, eH, eD)]
        if trio: sel.append(max(trio, key=lambda c: c["v"]))
    for desde in (20190101, 20250101):
        s = [c for c in sel if c["f"] >= desde]
        n = len(s); gan = sum((c["o"] - 1) if c["ok"] else -1 for c in s)
        dias = len(set(c["f"] for c in s))
        tot = (datetime.date(2026, 11, 30) - datetime.date(desde // 10000, 1, 1)).days + 1
        print(f"local/visit ≥{int(eH*100)} %, empate ≥{int(eD*100)} %, desde {desde//10000}: {n} ap · acierto {100*sum(c['ok'] for c in s)/n:.1f} % · rentab. {100*gan/n:+.1f} % · días con apuesta {dias}/{tot}")
