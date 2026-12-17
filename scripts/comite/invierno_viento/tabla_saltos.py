"""Saltos · de los PDF oficiales de resultados (datos/saltos/<temp>/<raceid>.txt) a una tabla por salto.
Uso: python3 -I tabla_saltos.py <dir_datos> <salida.csv>
Por salto: prueba, ronda (1/2), saltador, distancia, puntos de distancia, jueces, puerta, puntos de puerta, viento [m/s]
(+ = de cara, el que ayuda), puntos de viento, total de la ronda; y de la cabecera: factores de viento (cara/cola), HS, K.
"""
import os, re, sys, csv, json, glob

J = re.compile(r'(\d{2,3}\.\d)\s+(\d{2,3}\.\d)\s+(-?\d{1,3}\.\d)\s+(?:(?:\d{1,2}\.\d\s+){5})?(\d{1,3}\.\d)\s+(?:\d{1,2}\s*→\s*©?\s*)?(\d{1,2})\s+(?:©\s*)?(?:(-?\d{1,3}\.\d)\s+)?(-?\d{1,2}\.\d{2})\s+(-?\d{1,3}\.\d)\s+(\d{1,3}\.\d)\s+(\d+)\.?')
NOM = re.compile(r'^\s*(?:\d+\.?\s+)?(?:\d+\s+)?([A-Z][^\d]*?)\s+([A-Z]{3})\s+\d{2,3}\.\d')


SOLO_NOM = re.compile(r'^\s*(?:\d+\.?\s+)?\d+\s+([A-Z][A-Za-zÀ-ÿ\'\-\. ]+?)\s*$')   # formato 2026-27: nombre en su línea
SOLO_NSA = re.compile(r'^\s*([A-Z]{3})\s+\d{2,3}\.\d')


def saltadores(t):
    """[[nombre, nsa, [grupos de J por ronda]]] en los formatos de PDF de 2013 a 2027."""
    i0 = max(t.find('RANK'), 0); i1 = t.find('Competition Management', i0)
    out, act, pend = [], None, None
    for l in t[i0:i1 if i1 > 0 else None].splitlines():
        m = J.search(l)
        if not m:
            x = SOLO_NOM.match(l)
            if x and not re.search(r'\d{4}', l):
                pend = x.group(1)
            continue
        nm = NOM.match(l); ns = SOLO_NSA.match(l)
        if ns and pend:
            act = [re.sub(r'\s+', ' ', pend), ns.group(1), [m.groups()]]; out.append(act); pend = None
        elif nm:
            act = [re.sub(r'\s+', ' ', nm.group(1).strip()), nm.group(2), [m.groups()]]; out.append(act)
        elif act:
            act[2].append(m.groups())
    return out


def main(D, sal):
    filas = []
    for f in sorted(glob.glob(os.path.join(D, 'saltos', '*', '*.txt'))):
        meta_f = f[:-4] + '.json'
        meta = json.load(open(meta_f)) if os.path.exists(meta_f) else {}
        t = open(f).read()
        fh = re.search(r'Wind Factors - head / tail\s+([\d.]+)\s*/\s*([\d.]+)', t)
        hs = re.search(r'HILL SIZE HS[^\n]*?(\d{2,3})m', t); k = re.search(r'K-POINT\s+(\d{2,3})m', t)
        if 'Team' in (meta.get('cab') or '') or 'TEAM' in t[:1500]:
            continue
        for nombre, nsa, saltos in saltadores(t):
            for ronda, g in enumerate(saltos[:2], 1):
                filas.append(dict(raceid=os.path.basename(f)[:-4], temp=meta.get('temp'), gen=meta.get('gen'), dia=meta.get('dia'),
                                  lugar=meta.get('lugar'), hora=meta.get('hora'), hs=hs.group(1) if hs else '', k=k.group(1) if k else '',
                                  f_cara=fh.group(1) if fh else '', f_cola=fh.group(2) if fh else '', ronda=ronda,
                                  nombre=nombre, nsa=nsa, vel=g[0], dist=g[1], p_dist=g[2], p_jueces=g[3], puerta=g[4],
                                  p_puerta=g[5] or '0', viento=g[6], p_viento=g[7], total=g[8], rank_ronda=g[9]))
    # factor de viento (puntos por m/s) de cada prueba deducido de los saltos: cara = −pts/viento con viento > 0, cola con < 0
    from collections import defaultdict
    fa = defaultdict(lambda: ([], []))
    for r in filas:
        w, p = float(r['viento']), float(r['p_viento'])
        if abs(w) >= 0.3:
            fa[r['raceid']][0 if w > 0 else 1].append(-p / w)
    med = lambda v: sorted(v)[len(v) // 2] if v else ''
    for r in filas:
        c, t = fa[r['raceid']]
        r['f_cara'] = r['f_cara'] or (round(med(c), 2) if c else ''); r['f_cola'] = r['f_cola'] or (round(med(t), 2) if t else '')
    campos = list(filas[0].keys()) if filas else []
    with open(sal, 'w', newline='') as fo:
        w = csv.DictWriter(fo, campos); w.writeheader(); w.writerows(filas)
    print('saltos', len(filas), 'pruebas', len({r['raceid'] for r in filas}))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
