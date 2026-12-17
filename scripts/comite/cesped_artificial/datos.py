"""Carga football-data (ligas principales con hándicap asiático y más/menos 2,5; ligas «extra» new/*.csv solo 1X2 de cierre)
y calcula el rendimiento por unidad de cada apuesta al precio ejecutable.
Precio principal: Bet365 de cierre; si falta, Bet365 previo (columnas sin «C»). Contraste: Pinnacle de cierre/previo.
El hándicap asiático se liquida con la línea del cierre (AHCh) o la previa (AHh), con cuartos de línea partidos."""
import os, glob, warnings
warnings.filterwarnings("ignore")
import numpy as np, pandas as pd

LIGA_PAIS = {'SC0': 'Scotland', 'SC1': 'Scotland', 'SC2': 'Scotland', 'SC3': 'Scotland', 'N1': 'Netherlands', 'EC': 'England',
             'E3': 'England', 'E2': 'England', 'F1': 'France', 'F2': 'France', 'NOR': 'Norway', 'SWE': 'Sweden', 'FIN': 'Finland',
             'RUS': 'Russia', 'SWZ': 'Switzerland', 'AUT': 'Austria', 'USA': 'United States', 'DNK': 'Denmark', 'IRL': 'Ireland',
             'POL': 'Poland', 'ROU': 'Romania', 'JPN': 'Japan', 'CHN': 'China'}


def num(d, c):
    return pd.to_numeric(d[c], errors='coerce') if c in d.columns else pd.Series(np.nan, index=d.index)


def primero(*ss):
    out = ss[0].copy()
    for s in ss[1:]:
        out = out.where(out > 1, s)
    return out.where(out > 1)


def cargar(fd):
    F = []
    for f in sorted(glob.glob(os.path.join(fd, 'main', '*.csv'))):
        L = os.path.basename(f).split('_')[0]
        try:
            d = pd.read_csv(f, encoding='latin1', on_bad_lines='skip')
        except Exception:
            continue
        d = d.loc[:, ~d.columns.astype(str).str.startswith('Unnamed')].dropna(subset=['HomeTeam', 'FTHG', 'FTAG'])
        if d.empty: continue
        g = pd.DataFrame({'liga': L, 'pais': LIGA_PAIS[L], 'fecha': pd.to_datetime(d.Date, dayfirst=True, errors='coerce'),
                          'home': d.HomeTeam.str.strip(), 'away': d.AwayTeam.str.strip(),
                          'hg': num(d, 'FTHG'), 'ag': num(d, 'FTAG'), 'extra': 0})
        g['cierre_ou'] = num(d, 'B365C>2.5').notna() | num(d, 'PC>2.5').notna()
        for s in 'HDA':
            g['b' + s] = primero(num(d, 'B365C' + s), num(d, 'B365' + s))
            g['p' + s] = primero(num(d, 'PSC' + s), num(d, 'PS' + s))
            g['a' + s] = primero(num(d, 'AvgC' + s), num(d, 'Avg' + s), num(d, 'BbAv' + s))
        g['bO'] = primero(num(d, 'B365C>2.5'), num(d, 'B365>2.5')); g['bU'] = primero(num(d, 'B365C<2.5'), num(d, 'B365<2.5'))
        g['pO'] = primero(num(d, 'PC>2.5'), num(d, 'P>2.5')); g['pU'] = primero(num(d, 'PC<2.5'), num(d, 'P<2.5'))
        g['aO'] = primero(num(d, 'AvgC>2.5'), num(d, 'Avg>2.5'), num(d, 'BbAv>2.5')); g['aU'] = primero(num(d, 'AvgC<2.5'), num(d, 'Avg<2.5'), num(d, 'BbAv<2.5'))
        lc, lp = num(d, 'AHCh'), num(d, 'AHh')
        if lp.isna().all(): lp = num(d, 'BbAHh')
        usa_c = lc.notna() & (num(d, 'B365CAHH') > 1)
        g['ah'] = lc.where(usa_c, lp)
        g['bAH'] = num(d, 'B365CAHH').where(usa_c, num(d, 'B365AHH')); g['bAA'] = num(d, 'B365CAHA').where(usa_c, num(d, 'B365AHA'))
        usa_pc = lc.notna() & (num(d, 'PCAHH') > 1)
        g['ah_p'] = lc.where(usa_pc, lp)
        g['pAH'] = num(d, 'PCAHH').where(usa_pc, num(d, 'PAHH')); g['pAA'] = num(d, 'PCAHA').where(usa_pc, num(d, 'PAHA'))
        F.append(g)
    for f in sorted(glob.glob(os.path.join(fd, 'new', '*.csv'))):
        L = os.path.basename(f)[:3]
        d = pd.read_csv(f, encoding='utf-8-sig'); d = d.loc[:, ~d.columns.astype(str).str.startswith('Unnamed')].dropna(subset=['HG', 'AG'])
        g = pd.DataFrame({'liga': L, 'pais': LIGA_PAIS[L], 'fecha': pd.to_datetime(d.Date, dayfirst=True, errors='coerce'),
                          'home': d.Home.str.strip(), 'away': d.Away.str.strip(), 'hg': num(d, 'HG'), 'ag': num(d, 'AG'), 'extra': 1, 'cierre_ou': False})
        for s in 'HDA':
            g['b' + s] = primero(num(d, 'B365C' + s)); g['p' + s] = primero(num(d, 'PSC' + s)); g['a' + s] = primero(num(d, 'AvgC' + s))
        for c in ('bO', 'bU', 'pO', 'pU', 'aO', 'aU', 'ah', 'bAH', 'bAA', 'ah_p', 'pAH', 'pAA'):
            g[c] = np.nan
        F.append(g)
    F = pd.concat(F, ignore_index=True).dropna(subset=['fecha', 'hg', 'ag'])
    F = F.sort_values('fecha').reset_index(drop=True)
    # temporada: año natural para ligas de verano, y año de inicio para las de invierno (fecha ≥ julio)
    verano = F.liga.isin(['NOR', 'SWE', 'FIN', 'USA', 'IRL', 'JPN', 'CHN'])
    F['temp'] = np.where(verano, F.fecha.dt.year, np.where(F.fecha.dt.month >= 7, F.fecha.dt.year, F.fecha.dt.year - 1))
    # probabilidades justas (Pinnacle si hay; si no, media)
    for pre in ('p', 'a', 'b'):
        inv = 1 / F[[pre + 'H', pre + 'D', pre + 'A']]
        tot = inv.sum(axis=1, skipna=False)
        for s in 'HDA':
            F['q' + s] = F.get('q' + s, pd.Series(np.nan, index=F.index)).fillna(inv[pre + s] / tot)
        io = 1 / F[[pre + 'O', pre + 'U']]
        F['qO'] = F.get('qO', pd.Series(np.nan, index=F.index)).fillna(io[pre + 'O'] / io.sum(axis=1, skipna=False))
    F['dg'] = F.hg - F.ag
    F['goles'] = F.hg + F.ag
    return F


def ah_ret(dg, linea, cuota):
    """Rendimiento por unidad apostando al LOCAL con hándicap `linea` (del local) a cuota `cuota`. Cuartos partidos."""
    dg, linea, cuota = np.asarray(dg, float), np.asarray(linea, float), np.asarray(cuota, float)
    def una(l):
        m = dg + l
        return np.where(m > 0, cuota - 1, np.where(m == 0, 0.0, -1.0))
    cuarto = np.isclose((linea * 4) % 2, 1)
    r = np.where(cuarto, 0.5 * una(linea - 0.25) + 0.5 * una(linea + 0.25), una(linea))
    return np.where(np.isfinite(linea) & (cuota > 1), r, np.nan)


def retornos(F, precio='b'):
    """Diccionario mercado → array de rendimiento por unidad (NaN si no hay precio)."""
    R = {}
    hw, dw, aw = (F.dg > 0).values, (F.dg == 0).values, (F.dg < 0).values
    for s, w in (('H', hw), ('D', dw), ('A', aw)):
        c = F[precio + s].values
        R['1x2_' + s] = np.where(c > 1, w * c - 1, np.nan)
    ov = (F.goles > 2.5).values
    R['mas25'] = np.where(F[precio + 'O'] > 1, ov * F[precio + 'O'].values - 1, np.nan)
    R['menos25'] = np.where(F[precio + 'U'] > 1, (~ov) * F[precio + 'U'].values - 1, np.nan)
    lin = F['ah' if precio == 'b' else 'ah_p'].values
    R['ah_L'] = ah_ret(F.dg.values, lin, F[precio + 'AH'].values)
    R['ah_V'] = ah_ret(-F.dg.values, -lin, F[precio + 'AA'].values)
    return R
