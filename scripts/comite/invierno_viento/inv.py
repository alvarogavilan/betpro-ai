"""Invierno · viento (biatlón y saltos). Punto de entrada del workflow invierno-viento.yml.
Uso: python3 -I inv.py <orden> <dir_datos> [extra]   orden = nombre de un módulo de esta carpeta con main(DIR, extra).
"""
import sys, os, importlib.util
ORDEN, DIR = sys.argv[1], sys.argv[2]; EXTRA = sys.argv[3] if len(sys.argv) > 3 else ''
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQUI)
os.environ.setdefault('INV_T0', str(__import__('time').time()))
for o in ORDEN.split(','):
    if not os.path.exists(os.path.join(AQUI, o + '.py')):
        print('sin', o); continue
    spec = importlib.util.spec_from_file_location(o, os.path.join(AQUI, o + '.py'))
    m = importlib.util.module_from_spec(spec); sys.modules[o] = m; spec.loader.exec_module(m)
    print('=====', o, flush=True)
    m.main(DIR, EXTRA)
