"""Libro real (rama registro-picks) → JSON compacto para la app: [dia, tipo, partido, seleccion, cuota, importe, estado, marcador]."""
import json, sys, pathlib
base = pathlib.Path(sys.argv[1]) / 'picks'
out = []
for f in sorted(base.glob('*/*.json')):
    r = json.loads(f.read_text())
    if r.get('estado') == 'sin_resultado': continue
    out.append([f.parent.name, r['tipo'], r['partido'], r['seleccion'], r.get('cuotaTomada') or r['cuota'], r['importe'], r['estado'], r.get('marcador', '')])
print(json.dumps(out, ensure_ascii=False).replace('<', '\\u003c'))
