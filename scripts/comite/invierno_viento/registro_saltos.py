"""Saltos · REGISTRO EN PAPEL (no avisa ni apuesta). Regla: la FIS compensa de menos el viento (cara +0,45 y cola +0,07 del
factor, estimado 2025-26), y el viento de un salto no se repite en el siguiente (correlación 0,00). Tras la 1.ª ronda, el que
va detrás por poco pero tuvo bastante peor viento tiene en realidad mejor nivel ese día.
Cada pasada:
  · vivo: si hay una prueba individual de Copa del Mundo hoy y ya está el PDF «Results 1st Round» pero no el oficial, escribe
    la clasificación corregida y los pares «da la vuelta ≥ 6 pts» (para comparar con Bet365 «Cara a cara» en directo).
  · cierre: con el PDF oficial, apunta (o liquida) los pares de la 1.ª ronda con su resultado final.
Ficheros: datos/registro/saltos/vivo/<raceid>.txt · datos/registro/saltos/papel.jsonl · resumen.txt
"""
import os, re, json, time
from datetime import datetime, timedelta
import saltos as SA
from tabla_saltos import J, NOM

BH, BT, UMBRAL = 0.45, 0.07, 6.0
TEMP = int(os.environ.get('INV_TEMP_FIS') or 2027)


def ronda1(t):
    """[(nombre, pts R1, viento R1, factor_cara, factor_cola, total final o None)] desde el texto de un PDF de resultados."""
    i0 = max(t.find('RANK'), 0); i1 = t.find('Competition Management', i0)
    out, act = [], None
    for l in t[i0:i1 if i1 > 0 else None].splitlines():
        m = J.search(l)
        if not m:
            continue
        nm = NOM.match(l)
        if nm:
            act = {'n': re.sub(r'\s+', ' ', nm.group(1)), 'r': [m.groups()]}; out.append(act)
        elif act:
            act['r'].append(m.groups())
    fa = {'c': [], 't': []}
    for a in out:
        for g in a['r']:
            w, p = float(g[6]), float(g[7])
            if abs(w) >= 0.3:
                fa['c' if w > 0 else 't'].append(-p / w)
    med = lambda v: sorted(v)[len(v) // 2] if v else 10.0
    fc, ft = med(fa['c']), med(fa['t'])
    res = []
    for a in out:
        g = a['r'][0]; w = float(g[6])
        suerte = fc * (BH * max(w, 0)) + ft * (BT * min(w, 0))
        res.append({'nombre': a['n'], 'r1': float(g[8]), 'viento': w, 'suerte': round(suerte, 1),
                    'final': sum(float(x[8]) for x in a['r'][:2]) if len(a['r']) >= 2 else None})
    return res


def pares(js):
    out = []
    for a in js:
        for c in js:
            if a['r1'] > c['r1'] and (a['suerte'] - c['suerte']) - (a['r1'] - c['r1']) >= UMBRAL:
                out.append({'delante_R1': a['nombre'], 'detras_R1_peor_viento': c['nombre'], 'ventaja_R1': round(a['r1'] - c['r1'], 1),
                            'suerte_dif': round(a['suerte'] - c['suerte'], 1)})
    return out


def main(DIR, extra):
    B = os.path.join(DIR, 'registro', 'saltos'); os.makedirs(os.path.join(B, 'vivo'), exist_ok=True)
    pf = os.path.join(B, 'papel.jsonl')
    papel = {p['raceid']: p for p in (json.loads(l) for l in open(pf))} if os.path.exists(pf) else {}
    hoy = datetime.utcnow().date()
    for gen in ('M', 'W'):
        cal = ''.join(SA.http_txt(f'{SA.FIS}calendar-results.html?eventselection={sel}&place=&sectorcode=JP&seasoncode={TEMP}&categorycode=WC'
                          f'&disciplinecode=&gendercode={gen}&racedate=&racecodex=&nationcode=&seasonmonth=X-{TEMP}&saveselection=-1&seasonselection=') for sel in ('results', ''))
        print('saltos', gen, 'eventos', len(set(re.findall(r'eventid=(\d+)', cal))))
        for eid in list(dict.fromkeys(re.findall(r'eventid=(\d+)', cal))):
            det = SA.http_txt(f'{SA.FIS}event-details.html?sectorcode=JP&eventid={eid}&seasoncode={TEMP}')
            for rid in list(dict.fromkeys(re.findall(r'raceid=(\d+)', det))):
                if rid in papel and 'liquidada' in papel[rid]:
                    continue
                h = SA.http_txt(f'{SA.FIS}results.html?sectorcode=JP&raceid={rid}')
                i = h.find('event-header'); cab = SA.limpio(h[i:i + 5000]).split('-->')[0] if i > 0 else ''
                if any(k in cab.lower() for k in ('team', 'qualification', 'training', 'trial', 'mixed')):
                    continue
                m = re.search(r'(\w+ \d{1,2}, \d{4})', cab)
                dia = datetime.strptime(m.group(1), '%B %d, %Y').date() if m else None
                if not dia or dia < hoy - timedelta(days=10) or dia > hoy:
                    continue
                print('  prueba', rid, dia, cab[:120])
                pdfs = re.findall(r'data-link="(https://[^"]+?\.pdf)"[^>]*?data-ga-download="([^"]*)"', h, re.S)
                ofi = [u for u, e in pdfs if re.fullmatch(r'\s*(official )?results\s*', e, re.I)]
                r1 = [u for u, e in pdfs if re.search(r'results 1st round', e, re.I)]
                u = (ofi or r1 or [None])[0]
                if not u:
                    continue
                st, b = SA.crudo(u, n=3, timeout=60)
                if st != 200 or b[:4] != b'%PDF':
                    continue
                js = ronda1(SA.texto(b))
                if len(js) < 20:
                    continue
                pp = pares(js)
                lugar = next((x.strip() for x in cab.split('|') if re.search(r'\([A-Z]{3}\)', x)), '')
                if not ofi:
                    txt = [f'{lugar} {dia} ({gen}) · clasificación R1 corregida por viento (suerte = puntos regalados por la compensación corta)']
                    for k, a in enumerate(sorted(js, key=lambda a: -(a['r1'] - a['suerte'])), 1):
                        txt.append(f'{k:2d}. {a["nombre"]:28s} R1 {a["r1"]:6.1f}  viento {a["viento"]:+.2f}  suerte {a["suerte"]:+5.1f}  corregido {a["r1"] - a["suerte"]:6.1f}')
                    txt.append('Pares (el de detrás con peor viento, ≥6 pts):'); txt += [json.dumps(p, ensure_ascii=False) for p in pp]
                    open(os.path.join(B, 'vivo', rid + '.txt'), 'w').write('\n'.join(txt)); print('VIVO', rid, lugar, len(pp)); continue
                g = sum(1 for p in pp if next(a['final'] for a in js if a['nombre'] == p['detras_R1_peor_viento']) is not None and
                        next(a['final'] for a in js if a['nombre'] == p['delante_R1']) is not None and
                        next(a['final'] for a in js if a['nombre'] == p['detras_R1_peor_viento']) > next(a['final'] for a in js if a['nombre'] == p['delante_R1']))
                tt = sum(1 for p in pp if all(next(a['final'] for a in js if a['nombre'] == q) is not None for q in (p['delante_R1'], p['detras_R1_peor_viento'])))
                papel[rid] = {'raceid': rid, 'dia': dia.isoformat(), 'gen': gen, 'lugar': lugar, 'pares': pp, 'gana_detras': g, 'pares_finalistas': tt,
                              'liquidada': datetime.utcnow().isoformat(timespec='minutes')}
                print('PAPEL saltos', rid, lugar, dia, f'{g}/{tt}')
    with open(pf, 'w') as fo:
        for p in papel.values():
            fo.write(json.dumps(p, ensure_ascii=False) + '\n')
    g = sum(p['gana_detras'] for p in papel.values()); t = sum(p['pares_finalistas'] for p in papel.values())
    res = f'Saltos · registro en papel: pruebas {len(papel)} · pares (≥{UMBRAL} pts) {t} · gana el de detrás con peor viento {g}' + (f' ({100 * g / t:.1f} %)' if t else '')
    open(os.path.join(B, 'resumen.txt'), 'w').write(res + '\n'); print(res)
