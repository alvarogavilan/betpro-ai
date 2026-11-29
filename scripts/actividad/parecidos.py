"""Tabla de «partidos parecidos» para el analizador: 0-0 en el minuto m con R remates (±1) y un partido de
goles parecido (franja de gol en la 1ª según el mercado) -> cuántos marcaron antes del descanso y cuántos no.
Fuente: StatsBomb (datos abiertos), 1.551 partidos de las 5 grandes ligas 2015/16, con la cuota del mercado.
Uso: python3 -I parecidos.py <sb_tiros.jsonl> <sb_fechas.json> <carpeta_fd1516> <salida.json>
"""
import contextlib, io, json, math, os, runpy, sys
SB, FE, FD, OUT = sys.argv[1:5]
old = sys.argv; sys.argv = ["actividad.py", SB, FE, FD, "/tmp/_act.json"]
with contextlib.redirect_stdout(io.StringIO()):
    ns = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "actividad.py"))
sys.argv = old
P = ns["P"]
def fp(p): return 0 if p < .60 else 1 if p < .70 else 2 if p < .80 else 3
casos = []   # (minuto, remates, a puerta, franja, gol antes del descanso)
for x in P:
    p1 = 1 - math.exp(-x["lam"] * 0.441)
    for m in range(5, 41):
        if any(g[0] == 1 and g[1] < m for g in x["goles"]): break
        t = [s for s in x["tiros"] if s[0] == 1 and s[1] < m]
        casos.append((m, len(t), sum(1 for s in t if s[3]), fp(p1), any(g[0] == 1 and g[1] >= m for g in x["goles"])))
tabla = {}
for m in range(5, 41):
    for r in range(0, 21):
        for f in range(4):
            # cada partido cuenta una sola vez: su situación exacta en el minuto m (0-0, remates ±1)
            sel = [c for c in casos if c[0] == m and abs(c[1] - r) <= 1 and c[3] == f]
            if len(sel) >= 1:
                w = sum(c[4] for c in sel); tabla[f"{m}|{r}|{f}"] = [len(sel), w]
json.dump(dict(fuente="StatsBomb open data, 5 grandes ligas 2015/16", partidos=len(P), franjas=["<60 %", "60-70 %", "70-80 %", "80 %+"], tabla=tabla),
          open(OUT, "w"), separators=(",", ":"))
print(len(tabla), os.path.getsize(OUT))
