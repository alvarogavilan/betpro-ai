"""Genera sedes.json sin red: geonamescache (pip) + ciudades.py. Uso: python3 -I sedes_local.py <dir geonamescache> <partidos.pkl de datos.baja_fd> <salida.json>
Luego se fusiona con las listas del repo (sedes_conocidas de datos.py), que tienen prioridad."""
import sys, json, re, unicodedata, pickle
sys.path.insert(0, sys.argv[1]); sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import geonamescache, pandas as pd, importlib.util as iu
gc = geonamescache.GeonamesCache(min_city_population=500) if 'min_city_population' in geonamescache.GeonamesCache.__init__.__code__.co_varnames else geonamescache.GeonamesCache()
C = gc.get_cities()
def n(s): return re.sub(r'[^a-z ]', '', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()).strip()
idx = {}
for c in C.values():
    for nm in [c['name']] + list(c.get('alternatenames') or []):
        k = (c['countrycode'], n(nm))
        if k not in idx or c['population'] > idx[k]['population']: idx[k] = c
import ciudades as CI
sp = iu.spec_from_file_location('d', __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), 'datos.py'))
src = open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), 'datos.py')).read()
ns = {}; exec(src[src.index("DIVS = "):src.index("COLS = ")], ns)
CC = ns['CC']
F = pd.read_pickle(sys.argv[2])
out, falta = {}, []
for k, v in CI.FIJAS.items(): out[k] = (*v, 'fija')
for pais, eq in sorted(set(zip(F.pais, F.local))):
    if (pais, eq) in out: continue
    cc = CC[pais]
    if cc == 'GB' and pais == 'Wales': pass
    cands = []
    if (pais, eq) in CI.CIUDAD: cands.append(CI.CIUDAD[(pais, eq)])
    limpio = re.sub(r"\b(FC|AFC|SC|SK|IF|FF|BK|United|Utd|City|Town|Rovers|Rvs|Athletic|County|Club|Real)\b", ' ', eq).strip()
    cands += [eq, limpio, eq.split()[0] if eq.split() else eq, ' '.join(eq.split()[:2])]
    got = None
    for c in cands:
        x = idx.get((cc, n(c)))
        if x: got = (x['latitude'], x['longitude'], 'geonames:' + x['name']); break
    if got: out[(pais, eq)] = got
    else: falta.append((pais, eq))
print(len(out), 'con sede;', len(falta), 'sin:', falta)
json.dump({'||'.join(k): v for k, v in out.items()}, open(sys.argv[3], 'w'), ensure_ascii=False, indent=0)
