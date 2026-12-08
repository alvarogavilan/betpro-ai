# R8 «steam» apertura→cierre en MLB (dinero y totales) y NCAAB (hándicap y totales), datos SBR. Apuesta al CIERRE.
# Cuotas: precio justo del cierre (sin margen) con 5% de margen añadido (no hay Bet365). Uso: python3 -I sbr_steam.py S/sbr
import glob, os, sys, math, re, numpy as np, pandas as pd
def zr(x):
    x = np.asarray(x, float); x = x[~np.isnan(x)]; k = len(x)
    if k < 30: return k, float('nan'), 0.
    return k, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(k)
def am2p(a):
    a = pd.to_numeric(a, errors='coerce'); return np.where(a < 0, -a / (-a + 100), 100 / (a + 100))
def num(v):
    try: return 0.0 if str(v).strip().lower() in ('pk', 'p') else float(v)
    except Exception: return np.nan
FIL = []; NV = 0
def informe(nombre, rows, T):
    global NV
    for et, (yr, pay) in rows.items():
        NV += 1; yr = np.array(yr); pay = np.array(pay, float)
        r = [zr(pay[t(yr)]) for t in T]
        flag = ''
        if r[0][2] > 1 and r[1][2] > 1: flag = '  << pasa; BLIND ' + ('APRUEBA' if r[2][1] > 0 and r[2][2] > 1.65 and r[2][0] >= 80 else 'falla')
        print(f'  {nombre:18s} {et:26s} ' + ' | '.join(f'{l} {a[1]:+6.1f}% n{a[0]:5d} z{a[2]:+.2f}' for l, a in zip(('TRAIN', 'CHOOSE', 'BLIND'), r)) + flag)
FAIR = 0.95   # pago = 0.95/p_justa
# ---------- MLB ----------
rows = {}
for f in sorted(glob.glob(os.path.join(sys.argv[1], 'mlb-odds-*.xlsx'))):
    yr = int(re.findall(r'(\d{4})', os.path.basename(f))[0]); d = pd.read_excel(f)
    d = d.rename(columns={'OpenOU': 'Open OU', 'CloseOU': 'Close OU'}); cl = list(d.columns); d = d.rename(columns={cl[cl.index('Close OU') + 1]: 'CPOU'})
    for i in range(0, len(d) - 1, 2):
        v, h = d.iloc[i], d.iloc[i + 1]
        if v.VH != 'V' or h.VH != 'H': continue
        try:
            po = am2p([v.Open, h.Open]); pc = am2p([v.Close, h.Close])
        except Exception: continue
        if np.isnan(po).any() or np.isnan(pc).any(): continue
        po = po / po.sum(); pcf = pc / pc.sum(); dh = pcf[1] - po[1]
        if np.isnan(num(h.Final)) or np.isnan(num(v.Final)): continue
        hw = num(h.Final) > num(v.Final)
        for th in (0.02, 0.04, 0.06):
            for lado in ('sigue', 'contra'):
                k = f'ML {lado} Δp≥{th}'
                if abs(dh) < th: continue
                side = 1 if dh > 0 else 0
                if lado == 'contra': side = 1 - side
                won = hw if side == 1 else not hw
                rows.setdefault(k, ([], []))[0].append(yr); rows[k][1].append(FAIR / pcf[side] - 1 if won else -1.)
        # totales
        oo, co = num(v['Open OU']), num(v['Close OU']); pov, poh = num(v['CPOU']), num(h['CPOU'])
        if not np.isnan(oo) and not np.isnan(co) and co != oo and not np.isnan(pov) and not np.isnan(poh):
            pp = am2p([pov, poh]); pp = pp / pp.sum()   # [más, menos] (SBR: fila V = over)
            tot = num(v.Final) + num(h.Final)
            if np.isnan(tot): continue
            for lado in ('sigue', 'contra'):
                k = f'OU {lado} |Δ|≥0.5'
                over = co > oo
                if lado == 'contra': over = not over
                if tot == co: pay = 0.
                else:
                    win = (tot > co) if over else (tot < co); pay = FAIR / pp[0 if over else 1] - 1 if win else -1.
                rows.setdefault(k, ([], []))[0].append(yr); rows[k][1].append(pay)
T = [lambda y: y <= 2015, lambda y: (y >= 2016) & (y <= 2018), lambda y: y >= 2019]
print('MLB  TRAIN 2010-15 · CHOOSE 2016-18 · BLIND 2019-21'); informe('MLB steam', rows, T)
# ---------- NCAAB ----------
rows = {}
for f in sorted(glob.glob(os.path.join(sys.argv[1], 'ncaa-basketball-*.xlsx'))):
    yr = int(re.findall(r'(\d{4})-', os.path.basename(f))[0]) + 1; d = pd.read_excel(f)
    for i in range(0, len(d) - 1, 2):
        v, h = d.iloc[i], d.iloc[i + 1]
        if v.VH != 'V' or h.VH not in ('H', 'N'): continue
        vo, ho, vc, hc = num(v.Open), num(h.Open), num(v.Close), num(h.Close)
        if np.isnan([vo, ho, vc, hc]).any(): continue
        # el número grande es el total; el pequeño, el hándicap del favorito
        if vc > hc: tc, sc, sfav = vc, hc, 'H'
        else: tc, sc, sfav = hc, vc, 'V'
        to, so = (vo, ho) if vo > ho else (ho, vo); sfav_o = 'H' if vo > ho else 'V'
        if sfav_o != sfav or tc < 90 or to < 90: continue
        hline_c = -sc if sfav == 'H' else sc; hline_o = -so if sfav == 'H' else so   # hándicap local (negativo = local favorito)
        marg = num(h.Final) - num(v.Final); tot = num(h.Final) + num(v.Final)
        if np.isnan(marg): continue
        mv = hline_c - hline_o   # <0: el mercado se movió hacia el local
        for th in (1.0, 2.0, 3.0):
            if abs(mv) >= th:
                for lado in ('sigue', 'contra'):
                    home = mv < 0
                    if lado == 'contra': home = not home
                    cov = marg + hline_c
                    pay = 0. if cov == 0 else ((0.95 / 0.5 - 1) if ((cov > 0) == home) else -1.)
                    k = f'ATS {lado} |Δ|≥{th}'; rows.setdefault(k, ([], []))[0].append(yr); rows[k][1].append(pay)
            mt = tc - to
            if abs(mt) >= th:
                for lado in ('sigue', 'contra'):
                    over = mt > 0
                    if lado == 'contra': over = not over
                    pay = 0. if tot == tc else ((0.95 / 0.5 - 1) if ((tot > tc) == over) else -1.)
                    k = f'OU {lado} |Δ|≥{th}'; rows.setdefault(k, ([], []))[0].append(yr); rows[k][1].append(pay)
T = [lambda y: y <= 2014, lambda y: (y >= 2015) & (y <= 2017), lambda y: y >= 2018]
print('NCAAB  TRAIN 2008-14 · CHOOSE 2015-17 · BLIND 2018-21'); informe('NCAAB steam', rows, T)
print('VARIANTES', NV)
