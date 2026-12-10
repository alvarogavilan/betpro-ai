"""Cargadores para el comité de sobrerreacción / sesgo del público.
Fuentes (todas gratuitas, en la release biblioteca-datos del repositorio):
  - sbr__html.zip  : páginas de temporada de sportsbookreviewsonline (NBA 2007-23, NHL 2007-23, NFL 2007-22), tablas HTML.
                     Las descarga el workflow sobrerreaccion-datos (SBR solo responde desde GitHub Actions).
  - sbr__todos.zip : xlsx de SBR (MLB 2010-21, NCAAB 2007-21).
  - jugadores__nflverse.zip : nflverse schedules/games.parquet (NFL 1999-2026, cierre con precios reales).
Cada cargador devuelve un DataFrame por partido con columnas comunes:
  fecha, temp, loc, vis, pl, pv (puntos), ot (prórroga/entradas extra), neutral,
  y según el deporte: sp_o/sp_c (hándicap del LOCAL, negativo = favorito), to_o/to_c (total),
  q_* (cuotas americanas: q_hl/q_hv hándicap, q_o/q_u totales, ml_l/ml_v dinero de cierre, mlo_l/mlo_v apertura)."""
import glob, os, re
import numpy as np, pandas as pd


def num(v):
    try:
        s = str(v).strip().lower()
        if s in ('pk', 'p', "pk'", '-pk'): return 0.0
        return float(s)
    except Exception:
        return np.nan


def norm(t):
    t = re.sub(r'[\s\.]', '', str(t))
    return {'SeattleKraken': 'Seattle', 'LAClippers': 'LAClippers', 'Arizonas': 'Arizona'}.get(t, t)


def fechas(md, y0, un_ano):
    """mmdd de SBR → fechas; el año sube cuando el mes «da la vuelta» (dic → ene)."""
    out, y, prev = [], y0, None
    for v in md:
        try: v = int(v)
        except Exception: out.append(pd.NaT); continue
        m, d = v // 100, v % 100
        if prev is not None and m < prev - 3 and not un_ano: y += 1
        prev = m
        try: out.append(pd.Timestamp(y, m, d))
        except Exception: out.append(pd.NaT)
    return out


def pares(x):
    """Empareja filas consecutivas visitante/local (o N/N); si una fila suelta rompe el orden, se resincroniza."""
    vh = list(x.VH); i = 0
    while i < len(x) - 1:
        if (vh[i] == 'V' and vh[i + 1] == 'H') or (vh[i] == 'N' and vh[i + 1] == 'N'):
            yield x.iloc[i], x.iloc[i + 1]; i += 2
        else: i += 1


def _tabla_html(f):
    x = pd.read_html(f)[0]
    x.columns = [str(c) for c in x.iloc[0]]
    x = x.iloc[1:]
    cols = list(x.columns)
    # columnas sin nombre (precios) → nombre posicional
    x.columns = [c if c != 'nan' else f'c{i}' for i, c in enumerate(cols)]
    return x[x.Team != 'Team'].reset_index(drop=True)


def _temp_de(f):
    m = re.search(r'(\d{4})-(\d{2})', os.path.basename(f))
    if m: return int(m.group(1)), False
    return int(re.search(r'(\d{4})', os.path.basename(f)).group(1)), True


def sbr_spread(dir_html, liga, periodos):
    """NBA / NFL (SBR html): Open/Close llevan total en una fila y hándicap del favorito en la otra."""
    R = []
    for f in sorted(glob.glob(os.path.join(dir_html, f'{liga}-odds-*.html'))):
        y0, un = _temp_de(f); x = _tabla_html(f)
        x['fe'] = fechas(x.Date, y0 if not un else y0, un)
        for a, b in pares(x):
            if not ((a.VH == 'V' and b.VH == 'H') or (a.VH == 'N' and b.VH == 'N')): continue
            pv, pl = num(a.Final), num(b.Final)
            if np.isnan(pv) or np.isnan(pl) or pd.isna(a.fe): continue
            qv = sum(num(a[p]) for p in periodos); ql = sum(num(b[p]) for p in periodos)
            ot = (qv < pv) or (ql < pl)
            g = dict(fecha=a.fe, temp=y0, ses=os.path.basename(f), vis=norm(a.Team), loc=norm(b.Team), pv=pv, pl=pl, ot=bool(ot), neutral=a.VH == 'N')
            for k in ('o', 'c'):
                va, vb = num(a['Open' if k == 'o' else 'Close']), num(b['Open' if k == 'o' else 'Close'])
                if np.isnan(va) or np.isnan(vb): g[f'sp_{k}'] = g[f'to_{k}'] = np.nan; continue
                if va > vb: g[f'to_{k}'], fav, s = va, 'l', vb
                else: g[f'to_{k}'], fav, s = vb, 'v', va
                g[f'sp_{k}'] = -s if fav == 'l' else s
            g['ml_l'], g['ml_v'] = num(b.ML), num(a.ML)
            R.append(g)
    D = pd.DataFrame(R)
    lim = 100 if liga == 'nba' else 30
    hi = 300 if liga == 'nba' else 75
    D.loc[(D.to_c < lim) | (D.to_c > hi) | (D.sp_c.abs() > 30), ['to_c', 'sp_c']] = np.nan
    D.loc[(D.to_o < lim) | (D.to_o > hi) | (D.sp_o.abs() > 30), ['to_o', 'sp_o']] = np.nan
    return D.sort_values('fecha').reset_index(drop=True)


def sbr_nhl(dir_html):
    R = []
    for f in sorted(glob.glob(os.path.join(dir_html, 'nhl-odds-*.html'))):
        y0, un = _temp_de(f); x = _tabla_html(f)
        x['fe'] = fechas(x.Date, y0, un)
        c = list(x.columns)
        k = c.index('Close') + 1 + (2 if 'PuckLine' in c else 0)   # total ap., precio ap., total cierre, precio cierre
        # la columna de precios del total de apertura está tras «OpenOU»… en SBR NHL: OpenOU, CloseOU, precio, total, precio
        for a, b in pares(x):
            if not (a.VH == 'V' and b.VH == 'H'): continue
            pv, pl = num(a.Final), num(b.Final)
            if np.isnan(pv) or np.isnan(pl) or pd.isna(a.fe): continue
            reg_v = sum(num(a[p]) for p in ('1st', '2nd', '3rd')); reg_l = sum(num(b[p]) for p in ('1st', '2nd', '3rd'))
            ot = reg_v == reg_l   # empatados al final del tiempo reglamentario → prórroga/penaltis
            # la cabecera de SBR está desplazada: tras «Close» (y el puck line con su precio, desde 2014-15) vienen
            # total de apertura, su precio, total de cierre y su precio (fila V = más, fila H = menos)
            to_o, to_c = num(a.iloc[k]), num(a.iloc[k + 2])
            R.append(dict(fecha=a.fe, temp=y0, ses=os.path.basename(f), vis=norm(a.Team), loc=norm(b.Team), pv=pv, pl=pl, ot=bool(ot), neutral=False,
                          mlo_v=num(a.Open), mlo_l=num(b.Open), ml_v=num(a.Close), ml_l=num(b.Close),
                          to_o=to_o, to_c=to_c, q_o=num(a.iloc[k + 3]), q_u=num(b.iloc[k + 3])))
    D = pd.DataFrame(R)
    D.loc[(D.to_c < 3) | (D.to_c > 9), 'to_c'] = np.nan; D.loc[(D.to_o < 3) | (D.to_o > 9), 'to_o'] = np.nan
    return D.sort_values('fecha').reset_index(drop=True)


def sbr_mlb(dir_xlsx):
    R = []
    for f in sorted(glob.glob(os.path.join(dir_xlsx, 'mlb-odds-*.xlsx'))):
        y0 = int(re.search(r'(\d{4})', os.path.basename(f)).group(1)); d = pd.read_excel(f)
        d = d.rename(columns={'OpenOU': 'Open OU', 'CloseOU': 'Close OU'}); cl = list(d.columns)
        cpo = cl[cl.index('Close OU') + 1]
        d['fe'] = fechas(d.Date, y0, True)
        inn = [c for c in ('1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th') if c in d.columns]
        for a, b in pares(d):
            if a.VH != 'V' or b.VH != 'H': continue
            pv, pl = num(a.Final), num(b.Final)
            if np.isnan(pv) or np.isnan(pl) or pd.isna(a.fe): continue
            sv = np.nansum([num(a[c]) for c in inn]); sl = np.nansum([num(b[c]) for c in inn])
            R.append(dict(fecha=a.fe, temp=y0, ses=os.path.basename(f), vis=norm(a.Team), loc=norm(b.Team), pv=pv, pl=pl, ot=bool(sv < pv or sl < pl), neutral=False,
                          mlo_v=num(a.Open), mlo_l=num(b.Open), ml_v=num(a.Close), ml_l=num(b.Close),
                          to_o=num(a['Open OU']), to_c=num(a['Close OU']), q_o=num(a[cpo]), q_u=num(b[cpo])))
    D = pd.DataFrame(R)
    D.loc[(D.to_c < 4) | (D.to_c > 15), 'to_c'] = np.nan; D.loc[(D.to_o < 4) | (D.to_o > 15), 'to_o'] = np.nan
    return D.sort_values('fecha').reset_index(drop=True)


def sbr_ncaab(dir_xlsx):
    R = []
    for f in sorted(glob.glob(os.path.join(dir_xlsx, 'ncaa-basketball-*.xlsx'))):
        y0 = int(re.search(r'(\d{4})-', os.path.basename(f)).group(1)); d = pd.read_excel(f)
        d['fe'] = fechas(d.Date, y0, False)
        for a, b in pares(d):
            if not ((a.VH == 'V' and b.VH == 'H') or (a.VH == 'N' and b.VH == 'N')): continue
            pv, pl = num(a.Final), num(b.Final)
            if np.isnan(pv) or np.isnan(pl) or pd.isna(a.fe): continue
            ot = (num(a['1st']) + num(a['2nd']) < pv) or (num(b['1st']) + num(b['2nd']) < pl)
            g = dict(fecha=a.fe, temp=y0, ses=os.path.basename(f), vis=norm(a.Team), loc=norm(b.Team), pv=pv, pl=pl, ot=bool(ot), neutral=a.VH == 'N')
            for k in ('o', 'c'):
                va, vb = num(a['Open' if k == 'o' else 'Close']), num(b['Open' if k == 'o' else 'Close'])
                if np.isnan(va) or np.isnan(vb): g[f'sp_{k}'] = g[f'to_{k}'] = np.nan; continue
                if va > vb: g[f'to_{k}'], fav, s = va, 'l', vb
                else: g[f'to_{k}'], fav, s = vb, 'v', va
                g[f'sp_{k}'] = -s if fav == 'l' else s
            R.append(g)
    D = pd.DataFrame(R)
    for k in ('o', 'c'):
        D.loc[(D[f'to_{k}'] < 90) | (D[f'to_{k}'] > 220) | (D[f'sp_{k}'].abs() > 45), [f'to_{k}', f'sp_{k}']] = np.nan
    return D.sort_values('fecha').reset_index(drop=True)


def limpiar_precios(D):
    """Cuotas americanas imposibles (|q|<100 o extremas en totales) → NaN (se usará −110)."""
    for c in ('q_o', 'q_u', 'q_hl', 'q_hv'):
        if c in D: D.loc[(D[c].abs() < 100) | (D[c].abs() > 250), c] = np.nan
    for c in ('ml_l', 'ml_v', 'mlo_l', 'mlo_v'):
        if c in D: D.loc[(D[c].abs() < 100) | (D[c].abs() > 5000), c] = np.nan
    return D


def nflverse(parquet):
    g = pd.read_parquet(parquet)
    g = g[(g.season >= 2006) & g.result.notna() & g.spread_line.notna()].copy()
    D = pd.DataFrame(dict(fecha=pd.to_datetime(g.gameday), temp=g.season, ses=g.season.astype(str), vis=g.away_team, loc=g.home_team,
                          pv=g.away_score.astype(float), pl=g.home_score.astype(float), ot=g.overtime.fillna(0).astype(int) == 1,
                          neutral=g.location == 'Neutral', sp_c=-g.spread_line.astype(float), to_c=g.total_line.astype(float),
                          q_hl=g.home_spread_odds, q_hv=g.away_spread_odds, q_o=g.over_odds, q_u=g.under_odds,
                          ml_l=g.home_moneyline, ml_v=g.away_moneyline, post=g.game_type != 'REG', semana=g.week))
    return D.sort_values('fecha').reset_index(drop=True)
