"""Directo mundial · idea 1: líneas de 2.ª mitad tras una 1.ª mitad extrema (NBA, NCAAB, NFL) con el archivo de SBR.
Paso 0 (comprobado): SBR trae la columna «2H» (línea de 2.ª mitad, la que se publica al descanso) en NBA 2007-23 (HTML),
NFL 2007-22 (HTML) y NCAAB 2007-21 (xlsx), además de los parciales por cuarto/mitad.
Convención de SBR (igual que «Close»): en cada pareja de filas, el número grande es el total y el pequeño es el hándicap
de la fila FAVORITA ('pk' = 0).
Señal de total: puntos de la 1.ª mitad − 0,5 × total previo (cierre).  Señal de hándicap: margen local en la 1.ª mitad −
0,5 × margen local esperado (cierre). Lado «contra» = apostar a que la 2.ª mitad corrige; «favor» = a que sigue.
La 2.ª mitad incluye la prórroga (regla de las casas de EEUU). Precio −110 (1,909) como el resto del comité.
Protocolo: por liga y fecha, ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %. Pasa al ciego si z>1 en ENTRENO y en ELEGIR;
aprueba si en el CIEGO ROI>0 y z>1,65.
Uso: python3 -I segunda_mitad.py <dir sbr_html> <dir sbr xlsx> <salida.txt>"""
import sys, os, re, glob, math, html as H
from datetime import date
DIR_HTML, DIR_XLSX, OUT = sys.argv[1:4]
LOG = []


def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)


def num(x):
    x = str(x).strip().lower()
    if x in ('pk', "pk'", 'p'): return 0.0
    x = x.replace('½', '.5')
    try: return float(x)
    except Exception: return None


def filas_html(f):
    h = open(f, encoding='utf-8', errors='ignore').read()
    rows = re.findall(r'<tr>(.*?)</tr>', h, re.S)
    out = []
    for r in rows:
        c = [H.unescape(re.sub(r'<[^>]+>', '', x)).strip() for x in re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)]
        out.append(c)
    return out


def filas_xlsx(f):
    import openpyxl
    ws = openpyxl.load_workbook(f, read_only=True).active
    return [[('' if v is None else str(v)) for v in r] for r in ws.iter_rows(values_only=True)]


def partidos(liga):
    if liga == 'ncaab': fs = sorted(glob.glob(os.path.join(DIR_XLSX, 'ncaa-basketball-*.xlsx'))); lect = filas_xlsx
    else: fs = sorted(glob.glob(os.path.join(DIR_HTML, f'{liga}-odds-*.html'))); lect = filas_html
    out = []; malos = 0
    for f in fs:
        a0 = int(re.search(r'(\d{4})', os.path.basename(f)).group(1))
        rows = lect(f)
        cab = rows[0]; idx = {k: i for i, k in enumerate(cab)}
        datos = [r for r in rows[1:] if len(r) == len(cab) and r[idx['VH']] in ('V', 'H', 'N')]
        for i in range(0, len(datos) - 1, 2):
            v, h = datos[i], datos[i + 1]
            try:
                mmdd = int(float(v[idx['Date']])); m, d = mmdd // 100, mmdd % 100
                fch = date(a0 if m >= 7 else a0 + 1, m, d)
            except Exception: malos += 1; continue
            if liga == 'ncaab': h1 = [num(v[idx['1st']]), num(h[idx['1st']])]
            else: h1 = [(num(v[idx['1st']]) or 0) + (num(v[idx['2nd']]) or 0) if num(v[idx['1st']]) is not None and num(v[idx['2nd']]) is not None else None,
                        (num(h[idx['1st']]) or 0) + (num(h[idx['2nd']]) or 0) if num(h[idx['1st']]) is not None and num(h[idx['2nd']]) is not None else None]
            fin = [num(v[idx['Final']]), num(h[idx['Final']])]
            cl = [num(v[idx['Close']]), num(h[idx['Close']])]; sh = [num(v[idx['2H']]), num(h[idx['2H']])]
            if None in h1 or None in fin or None in cl or None in sh: malos += 1; continue
            tot = max(cl); spr = min(cl); fav_h = cl[1] < cl[0]          # fila con el número pequeño = favorita
            tot2 = max(sh); spr2 = min(sh); fav2_h = sh[1] < sh[0]
            out.append(dict(f=fch, h1v=h1[0], h1h=h1[1], h2v=fin[0] - h1[0], h2h=fin[1] - h1[1], tot=tot,
                            exp_h=spr if fav_h else -spr, tot2=tot2, exp2_h=spr2 if fav2_h else -spr2))
    return out, malos


RANGO = {'nba': (150, 260, 25, 0.38, 0.62, 18), 'ncaab': (90, 190, 40, 0.38, 0.62, 25), 'nfl': (25, 70, 25, 0.3, 0.7, 20)}
UMB = {'nba': (6, 8, 10, 12), 'ncaab': (4, 6, 8), 'nfl': (7, 10, 14)}
G = 0.9091   # ganancia a -110


def stats(xs):
    n = len(xs)
    if n < 2: return dict(n=n, roi=0.0, z=0.0, ac=0.0)
    m = sum(xs) / n; sd = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1)) or 1
    gan = sum(1 for x in xs if x > 0); per = sum(1 for x in xs if x < 0)
    return dict(n=n, roi=100 * m, z=m / (sd / math.sqrt(n)), ac=100 * gan / max(1, gan + per))


def res(margen):   # margen > 0 gana, < 0 pierde, 0 nula
    return G if margen > 0 else -1.0 if margen < 0 else 0.0


TOT_FAM = 0; SEL = []; APR = []; CIEGO_TODAS = []
for liga in ('nba', 'ncaab', 'nfl'):
    X, malos = partidos(liga)
    lo, hi, smax, r2lo, r2hi, s2max = RANGO[liga]
    X = [x for x in X if lo <= x['tot'] <= hi and abs(x['exp_h']) <= smax and r2lo * x['tot'] <= x['tot2'] <= r2hi * x['tot'] and abs(x['exp2_h']) <= s2max]
    X.sort(key=lambda x: x['f']); n = len(X)
    if not n: P(liga, 'sin datos'); continue
    # comprobaciones de la convención
    import statistics as st
    c1 = st.correlation([x['exp_h'] for x in X], [x['exp2_h'] for x in X])
    r_tot = st.mean(x['tot2'] / x['tot'] for x in X)
    P(f'== {liga.upper()}: {n} partidos con línea 2H válida ({X[0]["f"]}..{X[-1]["f"]}), descartados por datos {malos}')
    P(f'   control: corr(hándicap previo, hándicap 2H) = {c1:.2f} · total 2H / total previo = {r_tot:.3f} · '
      f'«más» 2H acierta {100*st.mean(1 if x["h2v"]+x["h2h"] > x["tot2"] else 0 for x in X if x["h2v"]+x["h2h"] != x["tot2"]):.1f} %')
    cortes = (X[n // 2]['f'], X[3 * n // 4]['f'])
    P(f'   ENTRENO < {cortes[0]} ≤ ELEGIR < {cortes[1]} ≤ CIEGO')
    for t in UMB[liga]:
        for mercado in ('total', 'hcp'):
            for lado in ('contra', 'favor'):
                TOT_FAM += 1
                tramos = {'E': [], 'L': [], 'C': []}
                for x in X:
                    if mercado == 'total':
                        s = x['h1v'] + x['h1h'] - 0.5 * x['tot']
                        if abs(s) < t: continue
                        mas = (s < 0) if lado == 'contra' else (s > 0)
                        mg = (x['h2v'] + x['h2h'] - x['tot2']) * (1 if mas else -1)
                    else:
                        s = (x['h1h'] - x['h1v']) - 0.5 * x['exp_h']
                        if abs(s) < t: continue
                        local = (s < 0) if lado == 'contra' else (s > 0)
                        mg = ((x['h2h'] - x['h2v']) - x['exp2_h']) * (1 if local else -1)
                    k = 'E' if x['f'] < cortes[0] else 'L' if x['f'] < cortes[1] else 'C'
                    tramos[k].append(res(mg))
                e, l, c = stats(tramos['E']), stats(tramos['L']), stats(tramos['C'])
                nom = f'{liga} {mercado} {lado} |señal|≥{t}'
                pasa = e['z'] > 1 and l['z'] > 1 and e['n'] >= 50
                aprueba = pasa and c['roi'] > 0 and c['z'] > 1.65 and c['n'] >= 50
                CIEGO_TODAS.append((nom, c))
                P(f'   {nom:34s} ENTRENO n {e["n"]:5d} ROI {e["roi"]:+6.1f} z {e["z"]:+5.2f} | ELEGIR n {l["n"]:5d} ROI {l["roi"]:+6.1f} z {l["z"]:+5.2f}'
                  f' | CIEGO n {c["n"]:5d} ROI {c["roi"]:+6.1f} z {c["z"]:+5.2f} ac {c["ac"]:.1f}%' + ('  ← pasa a ciego' if pasa else '') + ('  ** APRUEBA' if aprueba else ''))
                if pasa: SEL.append(nom)
                if aprueba: APR.append((nom, c))
P()
P(f'Variantes probadas: {TOT_FAM}. Pasan ENTRENO+ELEGIR: {len(SEL)} (esperadas por azar con EV 0: {TOT_FAM * 0.159 ** 2:.1f}).')
P(f'Aprueban en CIEGO: {len(APR)} (esperadas por azar: {TOT_FAM * 0.159 ** 2 * 0.05:.2f}). {[a[0] for a in APR] or "ninguna"}')
fz = sum(1 for _, c in CIEGO_TODAS if c['z'] > 1.65)
P(f'Mirando todas en el ciego (sin selección): {fz} con z>1,65 de {len(CIEGO_TODAS)} (esperadas por azar ~{0.05 * len(CIEGO_TODAS):.1f}; '
  f'con el margen de −110 el azar da aún menos).')
open(OUT, 'w').write('\n'.join(LOG) + '\n')
