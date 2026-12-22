"""Motor · F1 2000-2026 de Jolpica (sucesor abierto de Ergast): carreras (circuito, coordenadas, hora), resultados (parrilla,
posición, estado) y clasificación; tiempo de Open-Meteo: ERA5 horario del sábado y domingo de carrera y, desde 2024,
previsiones de 1 a 5 días antes (previous-runs). Uso: python3 motor_datos.py <dir salida>"""
import os, sys, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import js, q
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
J = 'https://api.jolpi.ca/ergast/f1'


def pag(path, clave_tabla, clave_lista):
    out, off = [], 0
    while True:
        d = js(q(f'{J}/{path}', limit=100, offset=off)); time.sleep(1)
        if not d:
            break
        mr = d['MRData']; tot = int(mr['total'])
        out += mr[clave_tabla][clave_lista]
        off += 100
        if off >= tot:
            break
    return out


carreras = []
CF = os.path.join(OUT, 'f1_carreras.json')
if os.path.exists(CF):
    carreras = json.load(open(CF))
for y in ([] if carreras else range(2000, 2027)):
    d = js(q(f'{J}/{y}.json', limit=100)); time.sleep(1)
    races = (d or {}).get('MRData', {}).get('RaceTable', {}).get('Races') or []
    for r in races:
        carreras.append({k: r.get(k) for k in ('season', 'round', 'raceName', 'date', 'time', 'Circuit')} | {'res': [], 'qual': []})
    print(y, len(races), 'carreras (calendario)', flush=True)
# resultados de 2026 (los años anteriores vienen del conjunto 3amthoughts de la release biblioteca-datos)
R = {c['round']: c for c in carreras if c['season'] == '2026'}
for r in ([] if any(c['res'] for c in R.values()) else pag('2026/results.json', 'RaceTable', 'Races')):
    if r['round'] in R:
        R[r['round']]['res'] += r.get('Results') or []
print('2026 con resultados', sum(1 for c in R.values() if c['res']), flush=True)
json.dump(carreras, open(os.path.join(OUT, 'f1_carreras.json'), 'w'))

HV = 'precipitation,cloud_cover,wind_speed_10m'
tiempo = {}
TF = os.path.join(OUT, 'f1_tiempo.json')
if os.path.exists(TF):
    tiempo = json.load(open(TF))
# de la más reciente a la más antigua, saltando las ya descargadas
for c in sorted(carreras, key=lambda c: c['date'], reverse=True):
    la, lo = c['Circuit']['Location']['lat'], c['Circuit']['Location']['long']
    k = f"{c['season']}-{c['round']}"
    if k in tiempo and (tiempo[k].get('prev') or c['date'] < '2024-01-15'):
        continue
    import datetime as dt
    d = dt.date.fromisoformat(c['date'])
    base = dict(latitude=la, longitude=lo, start_date=str(d - dt.timedelta(days=1)), end_date=str(d), timezone='UTC')
    t = {'era5': js(q('https://archive-api.open-meteo.com/v1/archive', hourly=HV, **base))}
    if d >= dt.date(2024, 1, 15):
        pv = ','.join(f'{v}_previous_day{i}' for v in ('precipitation',) for i in range(1, 6))
        t['prev'] = js(q('https://previous-runs-api.open-meteo.com/v1/forecast', hourly='precipitation,' + pv, **base))
    tiempo[k] = t; time.sleep(0.25)
    if len(tiempo) % 50 == 0:
        print('tiempo', len(tiempo), flush=True); json.dump(tiempo, open(os.path.join(OUT, 'f1_tiempo.json'), 'w'))
json.dump(tiempo, open(os.path.join(OUT, 'f1_tiempo.json'), 'w'))
print('tiempo', len(tiempo))
