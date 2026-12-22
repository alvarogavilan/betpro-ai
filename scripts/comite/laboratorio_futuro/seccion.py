"""Sustituye en RESULTADOS.md lo que hay entre las marcas del laboratorio por la sección nueva. Uso: seccion.py <RESULTADOS.md> <seccion.md>"""
import sys
f, s = sys.argv[1], open(sys.argv[2]).read().strip()
A, B = '<!-- laboratorio-futuro:inicio -->', '<!-- laboratorio-futuro:fin -->'
t = open(f).read()
if A in t and B in t:
    t = t[:t.index(A) + len(A)] + '\n' + s + '\n' + t[t.index(B):]
else:
    t = t.rstrip() + '\n\n## Laboratorio en papel hacia delante (registro automático desde el 22/12/2026, scripts/comite/laboratorio_futuro/)\n\n' + A + '\n' + s + '\n' + B + '\n'
open(f, 'w').write(t)
