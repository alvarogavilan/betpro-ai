"""Biatlón · de los PDF (datos/biat/pdf) a una tabla por biatleta y carrera con su exposición al viento.
Uso: python3 -I tabla_biatlon.py <dir_datos> <salida.csv>
Exposición = viento (y racha) interpolado a la hora aproximada de cada tanda de tiro:
  sprint: salida + 0,36 y 0,70 del tiempo de esquí; individual/individual corto: + 0,21 / 0,42 / 0,62 / 0,82.
Fuentes: era5 (lo que hizo, reanálisis), hf (previsión archivada), pr1 (previsión del día anterior, 2023-06+),
med (viento medido por la IBU en el estadio: 30 min antes, salida, +30 min y final; interpolado).
"""
import os, re, sys, csv, json, gzip, glob
from datetime import datetime, timedelta

FR = {'SP': (0.36, 0.70), 'IN': (0.21, 0.42, 0.62, 0.82), 'SI': (0.21, 0.42, 0.62, 0.82)}
PEN = {'SP': 0, 'IN': 60, 'SI': 45}
FILA = re.compile(r'^\s*(\d+)\s+(\d+)\s+(\S.*?\S)\s{2,}([A-Z]{3})\s+((?:\d{1,2}\s+){2,5})(\d{1,2})\s+((?:\d{1,2}:)?\d{1,2}:\d{2}\.\d)\b')
SAL = re.compile(r'^\s*(\d+)\s+(\S.*?\S)\s{2,}([A-Z]{3})\s+(?:\d{4}\s+)?(\d{1,2}:\d{2}:\d{2})')


def segs(s):
    p = [float(x) for x in s.split(':')]
    return p[0] * 3600 + p[1] * 60 + p[2] if len(p) == 3 else p[0] * 60 + p[1]


def serie(m, fuente, var):
    if fuente == 'pr1':
        h = (m.get('pr') or {}).get('hourly') or {}
        v = h.get(f'{var}_previous_day1')
    else:
        h = (m.get(fuente) or {}).get('hourly') or {}
        v = h.get(var)
    if not v or not h.get('time'):
        return None
    return [(datetime.fromisoformat(t), x) for t, x in zip(h['time'], v)]


def interp(sr, t):
    if not sr:
        return None
    for (a, x), (b, y) in zip(sr, sr[1:]):
        if a <= t <= b:
            if x is None or y is None:
                return x if y is None else y
            f = (t - a).total_seconds() / ((b - a).total_seconds() or 1)
            return x + f * (y - x)
    return None


def viento_medido(t82, dia, hora, fin):
    i = t82.find('Wind Direction/Speed')
    if i < 0:
        return None
    lin = t82[i:].splitlines()[0]
    v = [float(x) for x in re.findall(r'([\d.]+)\s*m/s', lin)]
    if len(v) != 4 or not fin:
        return None
    t0 = datetime.fromisoformat(f'{dia}T{hora}')
    tf = datetime.fromisoformat(f'{dia}T{fin}')
    if tf < t0:
        tf += timedelta(days=1)
    return [(t0 - timedelta(minutes=30), v[0]), (t0, v[1]), (t0 + timedelta(minutes=30), v[2]), (max(tf, t0 + timedelta(minutes=31)), v[3])]


def main(D, sal):
    filas = []
    for d in sorted(glob.glob(os.path.join(D, 'biat', 'pdf', '*', 'BT', '*', '*', '*'))):
        f73 = os.path.join(d, 'C73B.txt')
        if not os.path.exists(f73):
            continue
        t = open(f73).read()
        temporada, _, nivel, ev, raza = d.split(os.sep)[-5:]
        disc = raza[2:]
        m = re.search(r'\\\s*\w{3} (\d{1,2} \w{3} \d{4})\s*\\\s*START TIME:\s*(\d{1,2}:\d{2})(?:\s*\\\s*END TIME:\s*(\d{1,2}:\d{2}))?', t)
        if not m:
            print('sin cabecera', d); continue
        dia = datetime.strptime(m.group(1).title(), '%d %b %Y').date().isoformat(); hora = m.group(2); fin = m.group(3)
        t0 = datetime.fromisoformat(f'{dia}T{hora}')
        salida = {}
        if os.path.exists(os.path.join(d, 'C51A.txt')):
            for l in open(os.path.join(d, 'C51A.txt')).read().splitlines():
                x = SAL.match(l)
                if x:
                    hs = datetime.fromisoformat(f'{dia}T{x.group(4)}')
                    salida[int(x.group(1))] = hs + (timedelta(days=1) if hs < t0 - timedelta(hours=2) else timedelta())
        met = json.load(gzip.open(os.path.join(d, 'meteo.json.gz'))) if os.path.exists(os.path.join(d, 'meteo.json.gz')) else {}
        if (met.get('era5') or {}).get('timezone') in (None, 'GMT') and met:
            met = {}  # hora UTC: no sirve (los PDF están en hora local)
        SR = {(fu, v): serie(met, fu, v) for fu in ('era5', 'hf', 'pr1') for v in ('wind_speed_10m', 'wind_gusts_10m')} if met else {}
        med = viento_medido(open(os.path.join(d, 'C82.txt')).read(), dia, hora, fin) if os.path.exists(os.path.join(d, 'C82.txt')) else None
        cuerpo = t.split('Did not')[0]
        rs = []
        for l in cuerpo.splitlines():
            x = FILA.match(l)
            if not x:
                continue
            tiros = [int(y) for y in x.group(5).split()]
            if len(tiros) != len(FR[disc]):
                continue
            rs.append(x)
        if len(rs) < 20:
            print('pocas filas', d, len(rs)); continue
        N = len(rs)
        for x in rs:
            rank, bib = int(x.group(1)), int(x.group(2))
            tiros = [int(y) for y in x.group(5).split()]
            res = segs(x.group(7)); esqui = res - PEN[disc] * sum(tiros)
            ts = salida.get(bib) or (t0 + timedelta(seconds=30 * bib))
            h_tiro = [ts + timedelta(seconds=fr * esqui) for fr in FR[disc]]
            fila = dict(ruta='/'.join(d.split(os.sep)[-5:]), temp=temporada, nivel=nivel, ev=ev, raza=raza, disc=disc, dia=dia, hora=hora,
                        N=N, rank=rank, bib=bib, nombre=x.group(3).strip(), nat=x.group(4), tiros='-'.join(map(str, tiros)),
                        fallos=sum(tiros), disparos=5 * len(tiros), res=round(res, 1), esqui=round(esqui, 1),
                        min_salida=round((ts - t0).total_seconds() / 60, 2), con_lista=int(bib in salida))
            for (fu, v), sr in SR.items():
                vals = [interp(sr, h) for h in h_tiro]
                fila[f'{fu}_{"w" if "speed" in v else "g"}'] = round(sum(vals) / len(vals), 2) if sr and None not in vals else ''
            if med:
                vals = [interp(med, h) for h in h_tiro]
                fila['med_w'] = round(sum(vals) / len(vals), 2) if None not in vals else ''
            filas.append(fila)
    campos = ['ruta', 'temp', 'nivel', 'ev', 'raza', 'disc', 'dia', 'hora', 'N', 'rank', 'bib', 'nombre', 'nat', 'tiros', 'fallos', 'disparos',
              'res', 'esqui', 'min_salida', 'con_lista', 'era5_w', 'era5_g', 'hf_w', 'hf_g', 'pr1_w', 'pr1_g', 'med_w']
    with open(sal, 'w', newline='') as fo:
        w = csv.DictWriter(fo, campos, extrasaction='ignore'); w.writeheader(); w.writerows(filas)
    print('filas', len(filas), 'carreras', len({f['ruta'] for f in filas}))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
