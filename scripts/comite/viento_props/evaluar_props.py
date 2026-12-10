"""Comité «viento → menos» en props y parciales NFL/NCAAF con PRECIO EJECUTABLE.
Kalshi: compra del «no» al ask real = 1 − yes_bid de la última vela horaria que acaba ≥30 min antes del saque, + comisión
ceil(0,07·C·P·(1−P)). Filtros contra precios fantasma: volumen previo ≥ VOL_MIN contratos, ≥2 precios negociados distintos
antes de la apuesta, horquilla ≤ 0,10, mercado aún abierto. Una sola línea por jugador/equipo y partido: la de precio medio
más cercano a 0,50 (entre 0,30 y 0,70), para no contar 8 veces el mismo jugador.
Polymarket (prueba más débil): precio = último/medio de prices-history, coste = precio + 0,01 + 0,05·p·(1−p).
Método: por familia (mercado × umbral de viento previsto × lado), orden cronológico ENTRENO 50 % → ELEGIR 25 % (z>1 en ambos)
→ CIEGO 25 % (ROI>0, z>1,65, n≥80). z agrupada por partido (los props de un mismo partido no son independientes).
Uso: python3 -I evaluar_props.py kalshi_props.jsonl.gz [poly_props.jsonl.gz]"""
import sys, json, gzip, math, re
from collections import defaultdict, Counter

VOL_MIN = 20
UMBRALES = [None, 8, 10, 12, 15]   # None = todos los partidos (referencia: ¿el «menos» de props gana siempre?)


def com_kalshi(c):
    return math.ceil(round(0.07 * 100 * c * (1 - c) * 100, 6)) / 100 / 100


def z_grupo(xs, gs):
    n = len(xs)
    if n < 2:
        return 0.0, 0.0
    m = sum(xs) / n
    sd = (sum((x - m) ** 2 for x in xs) / (n - 1)) ** .5
    z = m / sd * n ** .5 if sd else 0.0
    porg = defaultdict(float)
    for x, g in zip(xs, gs):
        porg[g] += x - m
    v = sum(s * s for s in porg.values())
    zc = m * n / v ** .5 if v else 0.0
    return z, zc


def leer(fn):
    return [json.loads(l) for l in gzip.open(fn, 'rt')]


GRUPO = {'KXNFLPASSYDS': 'NFL yardas de pase', 'KXNFLPASSCOMP': 'NFL completados', 'KXNFLPASSATT': 'NFL intentos de pase',
         'KXNFLPASSTDS': 'NFL TD de pase', 'KXNFLRECYDS': 'NFL yardas de recepción', 'KXNFLREC': 'NFL recepciones',
         'KXNFLRSHYDS': 'NFL yardas de carrera (contraste)', 'KXNFLRRYDS': 'NFL carrera+recepción', 'KXNFLLONGREC': 'NFL recepción más larga',
         'KXNFLFG': 'NFL field goals del equipo', 'KXNFLTEAMTOTAL': 'NFL total del equipo', 'KXNFL1HTOTAL': 'NFL total 1.ª parte',
         'KXNFL1HTEAMTOTAL': 'NFL total equipo 1.ª parte', 'KXNFL2HTOTAL': 'NFL total 2.ª parte', 'KXNFLTOTAL': 'NFL total del partido',
         'KXNFLTEAMYDS': 'NFL yardas del equipo', 'KXNCAAFTOTAL': 'NCAAF total', 'KXNCAAF1HTOTAL': 'NCAAF total 1.ª parte',
         'KXNCAAF2HTOTAL': 'NCAAF total 2.ª parte', 'KXNCAAFTEAMTOTAL': 'NCAAF total del equipo', 'KXNCAAF1HTEAMTOTAL': 'NCAAF total equipo 1.ª parte',
         'KXNCAAFTEAMRECYDS': 'NCAAF yardas de recepción del equipo', 'KXNCAAFTEAMRSHYDS': 'NCAAF yardas de carrera del equipo (contraste)'}
PASE = {'KXNFLPASSYDS', 'KXNFLPASSCOMP', 'KXNFLRECYDS', 'KXNFLREC', 'KXNFLLONGREC', 'KXNFLPASSATT'}


def apuestas_kalshi(filas):
    filt = Counter()
    cand = defaultdict(list)
    for r in filas:
        if r.get('strike_type') != 'greater' or r.get('floor_strike') is None:
            filt['no_greater'] += 1; continue
        if r.get('cerrado_antes'):
            filt['cerrado'] += 1; continue
        b, a = r.get('bid'), r.get('ask')
        if b is None or a is None or not (0 < b < a < 1):
            filt['sin_libro'] += 1; continue
        if a - b > 0.10:
            filt['horquilla'] += 1; continue
        if (r.get('vol_pre') or 0) < VOL_MIN or (r.get('n_precios') or 0) < 2:
            filt['sin_volumen_o_quieto'] += 1; continue
        mid = (a + b) / 2
        if not 0.30 <= mid <= 0.70:
            filt['fuera_0.3-0.7'] += 1; continue
        cand[(r['series'], r['gid'], r.get('quien') or '')].append(r)
    out = []
    for (s, gid, q), rs in cand.items():
        r = min(rs, key=lambda r: abs((r['bid'] + r['ask']) / 2 - 0.5))
        c_no = 1 - r['bid']; c_no += com_kalshi(c_no)
        c_si = r['ask'] + com_kalshi(r['ask'])
        out.append(dict(serie=s, grupo=GRUPO.get(s, s), liga=r['liga'], gid=gid, ko=r['ko'], wind=r.get('wind'), roof=r.get('roof'),
                        menos=((r['result'] == 'no') - c_no) / c_no, mas=((r['result'] == 'yes') - c_si) / c_si, mid=(r['bid'] + r['ask']) / 2,
                        q=r.get('title')))
    print('Filtros Kalshi:', dict(filt), '| apuestas (una por jugador/equipo y partido):', len(out))
    return out


def apuestas_poly(filas):
    filt = Counter()
    cand = defaultdict(list)
    for f in filas:
        if not f.get('gid') or f.get('p0') is None:
            filt['sin_precio_o_partido'] += 1; continue
        if (f.get('n_precios') or 0) < 2 or f['vol'] < 500 or f['ko'] - 30 * 60 - f['p_ts'] > 12 * 3600:
            filt['quieto_o_poco_volumen'] += 1; continue
        o0 = str(f['outcomes'][0]).lower()
        if o0 not in ('over', 'yes'):
            filt['orden_raro'] += 1; continue
        if not 0.30 <= f['p0'] <= 0.70:
            filt['fuera_0.3-0.7'] += 1; continue
        quien = re.split(r':| Team Total| Total | 1H | 2H ', f['q'] or '')[0].strip()
        cand[(f['liga'], f['tipo'], f['gid'], quien)].append(f)
    out = []
    for (liga, t, gid, q), fs in cand.items():
        f = min(fs, key=lambda f: abs(f['p0'] - 0.5))
        pu = 1 - f['p0']
        cu = pu + 0.01 + (0.05 * pu * (1 - pu) if f.get('fees') else 0)
        co = f['p0'] + 0.01 + (0.05 * f['p0'] * (1 - f['p0']) if f.get('fees') else 0)
        out.append(dict(serie=f'poly:{liga}:{t}', grupo=f'Poly {liga} {t}', liga=liga, gid=gid, ko=f['ko'], wind=f.get('wind'),
                        roof=f.get('roof'), menos=((not f['gana0']) - cu) / cu, mas=(f['gana0'] - co) / co, mid=f['p0'], q=f['q']))
    print('Filtros Polymarket:', dict(filt), '| apuestas:', len(out))
    return out


def resumen(bs, lado):
    xs = [b[lado] for b in bs]
    z, zc = z_grupo(xs, [b['gid'] for b in bs])
    return len(xs), (100 * sum(xs) / len(xs) if xs else 0), z, zc


def comite(bets, titulo):
    print(f'\n================ {titulo} ================')
    fams = defaultdict(list)
    for b in bets:
        al_aire = b['roof'] in ('outdoors', 'open') and b['wind'] is not None
        claves = [b['grupo']]
        if b['serie'] in PASE:
            claves.append('NFL bloque pase (yardas, completados, intentos, recepción)')
        for g in claves:
            for u in UMBRALES:
                if u is None:
                    fams[(g, 'todos')].append(b)
                elif al_aire and b['wind'] >= u:
                    fams[(g, f'previsto ≥{u}')].append(b)
            if al_aire and b['wind'] < 8:
                fams[(g, 'aire libre <8 (control)')].append(b)
            if b['roof'] not in ('outdoors', 'open'):
                fams[(g, 'cubierto (control)')].append(b)
    print(f'{"mercado":55s} {"partidos":24s} {"lado":6s}   n   ROI     z   z_part | ENTRENO      ELEGIR       CIEGO')
    pasan, aprob, nf = [], [], 0
    for (g, cond), bs in sorted(fams.items()):
        bs.sort(key=lambda b: b['ko'])
        for lado in ('menos', 'mas'):
            if lado == 'mas' and not cond.startswith('previsto'):
                continue
            n, roi, z, zc = resumen(bs, lado)
            a, c = int(len(bs) * 0.5), int(len(bs) * 0.75)
            tr, ch, bl = resumen(bs[:a], lado), resumen(bs[a:c], lado), resumen(bs[c:], lado)
            es_fam = cond.startswith('previsto')
            if es_fam:
                nf += 1
            marca = ''
            if es_fam and tr[0] >= 10 and ch[0] >= 5 and tr[3] > 1 and ch[3] > 1:
                pasan.append((g, cond, lado)); marca = ' ← pasa entreno+elegir'
                if bl[0] >= 80 and bl[1] > 0 and bl[3] > 1.65:
                    aprob.append((g, cond, lado, bl)); marca = ' ← APRUEBA' + (' (SOSPECHOSA: ROI ciego >30 %)' if bl[1] > 30 else '')
            if n >= 5:
                print(f'{g[:55]:55s} {cond:24s} {lado:6s} {n:4d} {roi:+6.1f}% {z:+5.2f} {zc:+5.2f} | '
                      f'{tr[0]:3d} {tr[1]:+6.1f}% {ch[0]:3d} {ch[1]:+6.1f}% {bl[0]:3d} {bl[1]:+6.1f}% z{bl[3]:+.2f}{marca}')
    print(f'\nFamilias con viento: {nf} · pasan entreno+elegir: {len(pasan)} (por azar ~{nf * 0.159 ** 2:.1f}) · '
          f'aprueban: {len(aprob)} (por azar ~{nf * 0.159 ** 2 * 0.05:.2f})')
    for a in aprob:
        print('   APROBADA:', a)
    return nf, pasan, aprob


if __name__ == '__main__':
    k = leer(sys.argv[1])
    print('Filas Kalshi:', len(k), '| con libro previo:', sum('ask' in r for r in k))
    print('Por liga×serie×temporada (con libro):', sorted(Counter((r['liga'], r['series'], str(r.get('season') or r.get('ko') and
                                                                 __import__('datetime').datetime.utcfromtimestamp(r['ko']).year))
                                                                for r in k if 'ask' in r).items()))
    print('Partidos con viento previsto ≥10 (aire libre) con algún mercado:',
          len({r['gid'] for r in k if r.get('wind') is not None and r['wind'] >= 10 and r.get('roof') in ('outdoors', 'open')}))
    kb = apuestas_kalshi(k)
    comite(kb, 'KALSHI (ask real)')
    if len(sys.argv) > 2:
        p = leer(sys.argv[2])
        print('\nFilas Polymarket:', len(p), '| con partido', sum('gid' in f for f in p), '| con precio', sum('p0' in f for f in p))
        pb = apuestas_poly(p)
        comite(pb, 'POLYMARKET (último/medio + 1 cént. + comisión: prueba débil)')
