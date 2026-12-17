"""SBR NFL 2007-2021 (sbr__html.zip de la release biblioteca-datos) → total de APERTURA y CIERRE y línea de 2.ª mitad
(la que se publica en el descanso), cruzado con nflverse por fecha y marcador. Uso: python3 -I sbr_nfl.py <dir_html> <games.csv> <salida.csv>"""
import sys, glob, os, re, csv
import pandas as pd


def num(v):
    s = str(v).strip().lower()
    if s in ('pk', 'p', '-pk', "pk'"): return 0.0
    try: return float(s)
    except Exception: return None


R = []
for f in sorted(glob.glob(os.path.join(sys.argv[1], 'nfl-odds-*.html'))):
    y0 = int(re.search(r'(\d{4})-\d{2}', f).group(1))
    x = pd.read_html(f)[0]; x.columns = [str(c) for c in x.iloc[0]]; x = x.iloc[1:]
    x = x[x.Team != 'Team'].reset_index(drop=True)
    vh = list(x.VH); i = 0
    while i < len(x) - 1:
        a, b = x.iloc[i], x.iloc[i + 1]
        if not ((a.VH == 'V' and b.VH == 'H') or (a.VH == 'N' and b.VH == 'N')): i += 1; continue
        i += 2
        try: md = int(a.Date)
        except Exception: continue
        m, d = md // 100, md % 100; y = y0 + (1 if m <= 7 else 0)
        g = {'fecha': f'{y:04d}-{m:02d}-{d:02d}', 'pv': num(a.Final), 'pl': num(b.Final),
             'h1': sum(num(a[q]) or 0 for q in ('1st', '2nd')) + sum(num(b[q]) or 0 for q in ('1st', '2nd'))}
        for k, col in (('o', 'Open'), ('c', 'Close'), ('h2', '2H')):
            va, vb = num(a[col]), num(b[col])
            g['to_' + k] = max(va, vb) if va is not None and vb is not None else None
        R.append(g)
G = {}
for r in csv.DictReader(open(sys.argv[2])):
    if r['home_score'] in ('', 'NA'): continue
    G[(r['gameday'], int(float(r['home_score'])), int(float(r['away_score'])))] = r['game_id']
n = 0
with open(sys.argv[3], 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['game_id', 'to_o', 'to_c', 'to_h2', 'pts_1h'])
    for g in R:
        if g['pv'] is None or g['pl'] is None: continue
        k = G.get((g['fecha'], int(g['pl']), int(g['pv'])))
        if not k: continue
        lim = lambda v: v if v is not None and 25 <= v <= 75 else ''
        w.writerow([k, lim(g['to_o']), lim(g['to_c']), g['to_h2'] if g['to_h2'] and 10 <= g['to_h2'] <= 40 else '', int(g['h1'])]); n += 1
print('SBR filas', len(R), 'cruzadas con nflverse', n)
