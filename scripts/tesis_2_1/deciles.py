"""¿La cuota 2/1 aporta algo más allá de «partido de muchos goles»? Compara, por tramos, la 1ª parte real con lo esperado,
ordenando por la probabilidad del 2/1 y ordenando por el total de goles esperado. Uso: python3 -I deciles.py <carpeta fd> <salida.json>"""
import runpy, sys, io, contextlib, json
sys.argv = ["tesis.py", sys.argv[1], "/dev/null"]; out = sys.argv
with contextlib.redirect_stdout(io.StringIO()): g = runpy.run_path("tesis.py")
rows = g["rows"]; R = {}
for clave, nombre in (("p21", "por cuota 2/1"), ("o15_1", "por goles esperados en la 1ª parte")):
    s = sorted(rows, key=lambda r: -r[clave]); n = len(s); R[nombre] = []
    for k in range(10):
        t = s[k * n // 10:(k + 1) * n // 10] if k < 9 else s[9 * n // 10:]
        if k == 0: t = s[:n // 100]                      # el 1 % más extremo
        real = sum(r["hh"] + r["ha"] >= 2 for r in t) / len(t); esp = sum(r["o15_1"] for r in t) / len(t)
        cuota = sum(r["cuota21"] for r in t) / len(t)
        R[nombre].append(dict(tramo="1 % top" if k == 0 else f"decil {k+1}", partidos=len(t), cuota21Media=round(cuota, 1),
                              real=round(100 * real, 1), esperado=round(100 * esp, 1), cuotaJusta=round(1 / real, 2)))
    print(nombre); [print("  ", x) for x in R[nombre]]
json.dump(R, open(sys.argv[2] if len(sys.argv) > 2 else "deciles.json", "w"), ensure_ascii=False, indent=1)
