"""Golf · olas de salida y viento. Punto de entrada (ver golf-olas.yml).
Uso: python3 -I golf.py <orden> <dir_datos> [extra]
"""
import sys, os, json, gzip, time, urllib.request, urllib.error
ORDEN = sys.argv[1]; DIR = sys.argv[2]; EXTRA = sys.argv[3] if len(sys.argv) > 3 else ''
AQUI = os.path.dirname(os.path.abspath(__file__))
CAB = {'User-Agent': 'betpro-golf/1.0', 'Accept': 'application/json'}


def http(url, n=3):
    for i in range(n):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=CAB), timeout=40) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and i < n - 1:
                time.sleep(3 * (i + 1)); continue
            return e.code, b''
        except Exception as e:
            if i < n - 1:
                time.sleep(3); continue
            return 0, str(e).encode()


def sonda():
    urls = json.load(open(os.path.join(AQUI, 'sonda.json')))
    os.makedirs(os.path.join(DIR, 'sonda'), exist_ok=True)
    for nombre, u in urls.items():
        st, b = http(u)
        print(nombre, st, len(b), u)
        open(os.path.join(DIR, 'sonda', nombre + '.txt'), 'wb').write(b[:3_000_000])


if ORDEN == 'sonda':
    sonda()
else:
    import importlib.util
    if not os.path.exists(os.path.join(AQUI, ORDEN + '.py')):
        print('sin', ORDEN); sys.exit(0)
    spec = importlib.util.spec_from_file_location('m', os.path.join(AQUI, ORDEN + '.py'))
    m = importlib.util.module_from_spec(spec); sys.modules['m'] = m; spec.loader.exec_module(m)
    m.main(DIR, EXTRA)
