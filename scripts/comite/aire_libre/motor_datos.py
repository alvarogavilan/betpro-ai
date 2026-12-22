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
        d = js(q(f'{J}/{path}', limit=100, offset=off)); time.sleep(0.4)
        if not d:
            break
        mr = d['MRData']; tot = int(mr['total'])
        out += mr[clave_tabla][clave_lista]
        off += 100
        if off >= tot:
            break
    return out


carreras = []
for y in range(2000, 2027):
    rs = pag(f'{y}/results.json', 'RaceTable', 'Races')
    qs = pag(f'{y}/qualifying.json', 'RaceTable', 'Races')
    # las páginas cortan carreras: se juntan por ronda
    R = {}
    for r in rs:
        R.setdefault(r['round'], {k: r.get(k) for k in ('season', 'round', 'raceName', 'date', 'time', 'Circuit')} | {'res': [], 'qual': []})
        R[r['round']]['res'] += r.get('Results') or []
    for r in qs:
        if r['round'] in R:
            R[r['round']]['qual'] += r.get('QualifyingResults') or []
    carreras += list(R.values())
    print(y, len(R), 'carreras', flush=True)
json.dump(carreras, open(os.path.join(OUT, 'f1_carreras.json'), 'w'))

HV = 'precipitation,rain,cloud_cover,wind_speed_10m,wind_gusts_10m,temperature_2m,relative_humidity_2m'
tiempo = {}
for c in carreras:
    la, lo = c['Circuit']['Location']['lat'], c['Circuit']['Location']['long']
    k = f"{c['season']}-{c['round']}"
    import datetime as dt
    d = dt.date.fromisoformat(c['date'])
    base = dict(latitude=la, longitude=lo, start_date=str(d - dt.timedelta(days=1)), end_date=str(d), timezone='UTC')
    t = {'era5': js(q('https://archive-api.open-meteo.com/v1/archive', hourly=HV, **base))}
    if d >= dt.date(2024, 1, 15):
        pv = ','.join(f'{v}_previous_day{i}' for v in ('precipitation', 'wind_speed_10m', 'cloud_cover') for i in range(1, 6))
        t['prev'] = js(q('https://previous-runs-api.open-meteo.com/v1/forecast', hourly='precipitation,' + pv, **base))
    tiempo[k] = t; time.sleep(0.25)
    if len(tiempo) % 50 == 0:
        print('tiempo', len(tiempo), flush=True); json.dump(tiempo, open(os.path.join(OUT, 'f1_tiempo.json'), 'w'))
json.dump(tiempo, open(os.path.join(OUT, 'f1_tiempo.json'), 'w'))
print('tiempo', len(tiempo))
