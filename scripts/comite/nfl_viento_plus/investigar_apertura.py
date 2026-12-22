"""Investigación de la variante «sospechosa» (ROI ciego >30 %): previsión a −6 días ≥12 → menos a la APERTURA (ESPN 2023-26).
Por temporada y casa, frente al «menos» a la apertura en TODOS los partidos (efecto general de apertura alta). Uso: python3 -I investigar_apertura.py <dir_datos>"""
import sys, os, io, runpy, contextlib, statistics as st
a = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'analisis.py'); sys.argv = ['x', sys.argv[1]]
with contextlib.redirect_stdout(io.StringIO()): g = runpy.run_path(a)
G, uo, zr, txt = g['G'], g['uo'], g['zr'], g['txt']
A = [r for r in G if r['ap'] and r['season'] >= '2024' and r['dk'][6] is not None]
ap = lambda xs: zr([p for r in xs for p in [uo(r, r['ap']['to'], r['ap']['qo'])] if p is not None], 5)
ci = lambda xs: zr([p for r in xs for p in [uo(r, r['ap']['tc'], r['ap']['qc'])] if p is not None], 5)
for s in ('2024', '2025', '2026'):
    t = [r for r in A if r['season'] == s]; v = [r for r in t if r['dk'][6] >= 12]
    print(f'{s} casas {sorted(set(r["ap"]["casa"] for r in t))}: TODOS apertura {txt(ap(t))} cierre {txt(ci(t))} mov {st.mean(r["ap"]["tc"] - r["ap"]["to"] for r in t):+.2f}'
          f' | −6 días ≥12 apertura {txt(ap(v))} cierre {txt(ci(v))} mov {st.mean(r["ap"]["tc"] - r["ap"]["to"] for r in v):+.2f}')
v = [r for r in A if r['dk'][6] >= 12]
print(f'de los {len(v)} con −6 días ≥12, la previsión final ≥10 en {sum(1 for r in v if r["p"] and r["p"]["v0"] >= 10)}; con final <10: apertura {txt(ap([r for r in v if r["p"] and r["p"]["v0"] < 10]))}')
