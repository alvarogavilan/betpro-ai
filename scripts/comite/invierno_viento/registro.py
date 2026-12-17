"""Biatlón · REGISTRO EN PAPEL hacia delante (no avisa ni apuesta).
Cada pasada (workflow cada 2 h):
  1. Sprints de Copa del Mundo de la temporada en curso con lista de salida publicada (PDF público C51A de la IBU) y sin
     resultados aún: previsión Open-Meteo (gratis) en el campo de tiro, viento y racha a la hora de tiro de cada dorsal
     (salida + 36 % y + 70 % de ~25 min hombres / ~21 min mujeres). Guarda la foto (una por carrera y hora de toma).
  2. Predicción en papel: si la racha prevista en la 2.ª mitad de dorsales difiere de la 1.ª en ≥ 0,3 m/s, «ventaja
     para la mitad tranquila» y pares cara a cara sugeridos (dorsales vecinos de grupo, uno de cada mitad) para que el
     usuario anote la cuota de Bet365 «Cara a cara» / «Top 6/10».
  3. Liquidación con el PDF de resultados (C73B): puesto medio de cada mitad y % de pares que gana la mitad tranquila.
Ficheros: datos/registro/biat/fotos/<ruta>/<AAAAmmdd_HHMM>.json · datos/registro/biat/papel.jsonl · resumen.txt
"""
import os, re, json, time
from datetime import datetime, timedelta
from comun import js
import biatlon as BI
from tabla_biatlon import FILA, SAL, interp

UMBRAL = 0.3
TEMP = os.environ.get('INV_TEMP') or '2627'


def main(DIR, extra):
    B = os.path.join(DIR, 'registro', 'biat'); os.makedirs(B, exist_ok=True)
    pf = os.path.join(B, 'papel.jsonl')
    papel = [json.loads(l) for l in open(pf)] if os.path.exists(pf) else []
    hechas = {p['ruta'] for p in papel}
    cache = {}
    ahora = datetime.utcnow()
    for ev in [f'CP{i:02d}' for i in range(1, 13)] + ['CH01']:
        for raza in ('SMSP', 'SWSP'):
            ruta = f'{TEMP}/BT/SWRL/{ev}/{raza}'
            liq = [p for p in papel if p['ruta'] == ruta and 'liquidada' not in p]
            if ruta in hechas and not liq:
                continue
            if ruta not in hechas:
                t51 = BI.doc(ruta, 'C51A')
                if not t51:
                    continue
                dia, hora = BI.fecha(t51)
                if not dia or datetime.fromisoformat(dia) < ahora - timedelta(days=1):
                    continue
                g = BI.sede(t51, cache)
                if not g:
                    print('sin sede', ruta); continue
                f = js(f'https://api.open-meteo.com/v1/forecast?latitude={g["lat"]}&longitude={g["lon"]}&hourly=wind_speed_10m,'
                       f'wind_gusts_10m,wind_direction_10m&wind_speed_unit=ms&timezone=auto&start_date={dia}&end_date={dia}')
                if not f:
                    continue
                h = f['hourly']; sr = {k: [(datetime.fromisoformat(a), x) for a, x in zip(h['time'], h[k])] for k in ('wind_speed_10m', 'wind_gusts_10m')}
                esqui = 25 * 60 if raza == 'SMSP' else 21 * 60
                dors = []
                for l in t51.splitlines():
                    x = SAL.match(l)
                    if x:
                        ts = datetime.fromisoformat(f'{dia}T{x.group(4)}')
                        hs = [ts + timedelta(seconds=fr * esqui) for fr in (0.36, 0.70)]
                        w = [interp(sr['wind_speed_10m'], y) for y in hs]; gg = [interp(sr['wind_gusts_10m'], y) for y in hs]
                        if None in w or None in gg:
                            continue
                        dors.append({'bib': int(x.group(1)), 'nombre': x.group(2).strip(), 'nat': x.group(3), 'salida': x.group(4),
                                     'w': round(sum(w) / 2, 2), 'g': round(sum(gg) / 2, 2)})
                if len(dors) < 30:
                    print('lista corta', ruta, len(dors)); continue
                dors.sort(key=lambda d: d['bib']); med = dors[len(dors) // 2]['bib']
                a = [d['g'] for d in dors if d['bib'] <= med]; b = [d['g'] for d in dors if d['bib'] > med]
                delta = sum(b) / len(b) - sum(a) / len(a)
                foto = {'ruta': ruta, 'dia': dia, 'hora': hora, 'tomada': ahora.isoformat(timespec='minutes'), 'geo': g, 'dorsales': dors,
                        'delta_racha_2a_menos_1a': round(delta, 2)}
                fd = os.path.join(B, 'fotos', ruta.replace('/', '_')); os.makedirs(fd, exist_ok=True)
                json.dump(foto, open(os.path.join(fd, ahora.strftime('%Y%m%d_%H%M') + '.json'), 'w'))
                horas = (datetime.fromisoformat(f'{dia}T{hora}') - (ahora + timedelta(hours=1))).total_seconds() / 3600
                if horas > 30 or horas < 0:
                    print('foto', ruta, dia, hora, 'Δ', round(delta, 2), '(aún no se anota: se anota entre 30 h y la salida)'); continue
                tranquila = None if abs(delta) < UMBRAL else ('1.ª mitad (dorsales bajos)' if delta > 0 else '2.ª mitad (dorsales altos)')
                pares = []
                if tranquila:
                    for d in dors:
                        if d['bib'] <= med and d['bib'] + med <= dors[-1]['bib'] and len(pares) < 10 and d['bib'] % 5 == 0:
                            otro = next((e for e in dors if e['bib'] == d['bib'] + med), None)
                            if otro:
                                pares.append([d['nombre'], otro['nombre']] if delta > 0 else [otro['nombre'], d['nombre']])
                p = {'ruta': ruta, 'dia': dia, 'hora': hora, 'anotada': ahora.isoformat(timespec='minutes'), 'mediana_dorsal': med,
                     'delta_racha': round(delta, 2), 'senal': bool(tranquila), 'mitad_tranquila': tranquila,
                     'pares_sugeridos_(tranquilo_primero)': pares}
                papel.append(p); hechas.add(ruta)
                print('PAPEL', json.dumps(p, ensure_ascii=False))
            else:
                p = liq[0]
                t73 = BI.doc(ruta, 'C73B')
                if not t73:
                    continue
                rk = {}
                for l in t73.split('Did not')[0].splitlines():
                    x = FILA.match(l)
                    if x:
                        rk[x.group(3).strip()] = int(x.group(1))
                n = len(rk); med = p['mediana_dorsal']
                p['liquidada'] = ahora.isoformat(timespec='minutes'); p['n'] = n
                if p['senal']:
                    gana = [rk[a] < rk[b] for a, b in p['pares_sugeridos_(tranquilo_primero)'] if a in rk and b in rk]
                    p['pares_gana_tranquilo'] = f'{sum(gana)}/{len(gana)}'
                print('LIQUIDADA', json.dumps(p, ensure_ascii=False))
    with open(pf, 'w') as fo:
        for p in papel:
            fo.write(json.dumps(p, ensure_ascii=False) + '\n')
    sen = [p for p in papel if p.get('senal')]
    g = sum(int(p['pares_gana_tranquilo'].split('/')[0]) for p in sen if 'pares_gana_tranquilo' in p)
    t = sum(int(p['pares_gana_tranquilo'].split('/')[1]) for p in sen if 'pares_gana_tranquilo' in p)
    res = (f'Biatlón · registro en papel ({ahora:%Y-%m-%d %H:%M} UTC)\nCarreras anotadas: {len(papel)} · con señal (|Δracha| ≥ {UMBRAL} m/s): '
           f'{len(sen)} · liquidadas: {sum(1 for p in papel if "liquidada" in p)}\nPares sugeridos liquidados: {t}, gana el de la mitad tranquila: {g}'
           + (f' ({100 * g / t:.1f} %)' if t else '') + '\n')
    open(os.path.join(B, 'resumen.txt'), 'w').write(res); print(res)
    try:
        import registro_saltos
        registro_saltos.main(DIR, extra)
    except Exception as e:
        print('saltos falló', repr(e))
