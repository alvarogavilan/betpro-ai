"""Preparación y evaluación comunes (ver PROTOCOLO.md)."""
import json, sys, numpy as np, pandas as pd
C1, C2 = pd.Timestamp('2023-06-17'), pd.Timestamp('2025-03-10')
COM = 0.05; FASES = ['ENTRENO', 'ELEGIR', 'CIEGO']
def cargar(D, tipo, ciego=False):
    X = pd.read_parquet(f'{D}/anz_{tipo}.parquet')
    if not ciego: X = X[X.fecha < C2]
    X = X.rename(columns={'WIN_MARKET_ID': 'mid', 'SELECTION_ID': 'sel', 'TAB_NUMBER': 'tab', 'WIN_BSP': 'bsp', 'PLACE_BSP': 'pbsp', 'WIN_PREPLAY_WEIGHTED_AVERAGE_PRICE_TAKEN': 'vwap',
        'WIN_PREPLAY_LAST_PRICE_TAKEN': 'ult', 'WIN_PREPLAY_VOLUME': 'vol', 'WIN_BSP_VOLUME': 'bvol', 'WIN_PREPLAY_MAX_PRICE_TAKEN': 'pmax', 'WIN_PREPLAY_MIN_PRICE_TAKEN': 'pmin',
        'BEST_AVAIL_BACK_AT_SCHEDULED_OFF': 'bk', 'BEST_AVAIL_LAY_AT_SCHEDULED_OFF': 'ly', 'WIN_INPLAY_MIN_PRICE_TAKEN': 'imin', 'WIN_INPLAY_MAX_PRICE_TAKEN': 'imax', 'WIN_INPLAY_VOLUME': 'ivol',
        'DISTANCE': 'dist', 'STATE_CODE': 'est', 'RACE_NO': 'rno', 'RACE_TYPE': 'clase', 'TRACK': 'pista', 'PLACE_WEIGHTED_AVERAGE_PRICE_TAKEN': 'pvwap', 'PLACE_PREPLAY_VOLUME': 'pvol',
        'BACK_MARKET_PERCENTAGE_AT_SCHEDULED_OFF': 'bkpct', 'LAY_MARKET_PERCENTAGE_AT_SCHEDULED_OFF': 'lypct'})
    X['sel'] = pd.factorize(X.SELECTION_NAME.str.upper().str.replace(r'[^A-Z0-9]', '', regex=True))[0]  # el SELECTION_ID cambia con el cajón: el animal se sigue por nombre
    X['w'] = X.WIN_RESULT.eq('WINNER'); X['pl'] = X.PLACE_RESULT.eq('WINNER')
    X['mk'] = pd.factorize(X.mid)[0]; X = X.sort_values(['fecha', 'prog', 'mk', 'tab']).reset_index(drop=True)
    X['mk'] = pd.factorize(X.mk)[0]; k = X.mk.values; m = k.max() + 1
    nw = np.bincount(k, X.w); X['n'] = np.bincount(k)[k]
    X['f'] = np.where(X.w, 1 / np.maximum(nw[k], 1), 0.0)  # fracción cobrada (empate en meta)
    b = np.where(X.bsp > 1, X.bsp, np.nan); inv = 1 / b; s = np.bincount(k, np.nan_to_num(inv), minlength=m)
    X['ok'] = (nw[k] >= 1) & (nw[k] <= 2) & np.isfinite(b) & (s[k] > .9) & (s[k] < 1.15) & (X.n >= 3)
    X['p'] = inv / s[k]; X['bsp'] = b
    X['rk'] = X.groupby('mk').bsp.rank(method='first')
    X['mid_prog'] = np.where((X.bk > 1) & (X.ly >= X.bk), np.sqrt(X.bk * X.ly), np.nan)
    q = 1 / X.mid_prog; sq = np.bincount(k, np.nan_to_num(q), minlength=m)[k]; tod = np.bincount(k, X.mid_prog.isna(), minlength=m)[k] == 0
    X['pprog'] = np.where(tod & (sq > .9) & (sq < 1.15), q / sq, np.nan)  # probabilidad con el libro de la hora programada
    X['fase'] = np.select([X.fecha < C1, X.fecha < C2], ['ENTRENO', 'ELEGIR'], 'CIEGO')
    X['gaps'] = np.maximum(X.groupby('mk').tab.transform('max') - X.n, 0)
    X['jor'] = X.fecha.dt.strftime('%Y%m%d') + X.pista; X['nr'] = X.groupby('jor').rno.transform('max')
    return X
def back(X, px, com=COM): return (X.f * (px - 1) * (1 - com) - (1 - X.f)).values
def lay(X, px, com=COM):
    r = -X.f * (px - 1) + (1 - X.f); return (np.where(r > 0, r * (1 - com), r) / (px - 1)).values  # por unidad de responsabilidad
S = 85.0  # AUD ≈ 50 €
def back_imp(f, P, V, lim=None):
    """(ganancia, dinero casado) por unidad de S con el impacto de nuestra apuesta; lim = precio mínimo."""
    P, V, f = (np.asarray(a, float) for a in (P, V, f)); V = np.nan_to_num(V); p1 = 1 + (P - 1) * V / (V + S); w = np.ones(len(P))
    if lim is not None:
        lim = np.asarray(lim, float); c = p1 < lim; w = np.where(c, np.clip(V * ((P - 1) / (lim - 1) - 1) / S, 0, 1), 1.0); p1 = np.where(c, lim, p1)
    return w * (f * (p1 - 1) * (1 - COM) - (1 - f)), w
def lay_imp(f, P, V, lim=None):
    """ídem para lay con responsabilidad S; lim = precio máximo."""
    P, V, f = (np.asarray(a, float) for a in (P, V, f)); V = np.nan_to_num(V); p1 = P + S / np.maximum(V, 1e-9); w = np.ones(len(P))
    if lim is not None:
        lim = np.asarray(lim, float); c = p1 > lim; w = np.where(c, np.clip((lim - P) * V / S, 0, 1), 1.0); p1 = np.where(c, lim, p1)
    p1 = np.maximum(p1, 1.01); r = -f * (p1 - 1) + (1 - f); return w * np.where(r > 0, r * (1 - COM), r) / (p1 - 1), w
def estw(r, w, k):
    n = int((w > 0).sum()); W = w.sum()
    if n < 20 or W <= 0: return dict(n=n, roi=np.nan, z=np.nan)
    m = r.sum() / W; u = pd.factorize(k)[0]; e = np.bincount(u, r - m * w); se = np.sqrt((e ** 2).sum()) / W
    return dict(n=n, roi=float(m * 100), z=float(m / se), cabe=float(w.mean()))
def est(r, k):
    """ROI medio y z agrupado por carrera."""
    n = len(r)
    if n < 20: return dict(n=int(n), roi=np.nan, z=np.nan)
    m = r.mean(); u = pd.factorize(k)[0]; e = np.bincount(u, r - m); se = np.sqrt((e ** 2).sum()) / n
    return dict(n=int(n), roi=float(m * 100), z=float(m / se) if se > 0 else np.nan)
class Libro:
    def __init__(s): s.v = []
    def mide(s, fam, nombre, X, m, r, minimo=300, imp=None):
        """m máscara booleana; r vector de resultados alineado con X (nan = no apostable)."""
        m = np.asarray(m, bool) & np.isfinite(r); e = {}
        for f in FASES:
            q = m & (X.fase.values == f); e[f] = est(np.asarray(r)[q], X.mk.values[q])
        t, c = e['ENTRENO'], e['ELEGIR']; pasa = all(q['n'] >= minimo and q['roi'] > 0 and q['z'] > 1 for q in (t, c))
        ei = {}
        if imp is not None and pasa:
            ri, wi = imp
            for f in FASES:
                q = m & (X.fase.values == f) & np.isfinite(ri); ei[f] = estw(ri[q], wi[q], X.mk.values[q])
            pasa = all(q['roi'] > 0 and q['z'] > 1 for q in (ei['ENTRENO'], ei['ELEGIR']))
            e = dict(e, impacto=ei, pasa_sin_impacto=True)
        s.v.append(dict(fam=fam, nombre=nombre, pasa=bool(pasa), **e)); return e
    def imprime(s, todo=True):
        for v in s.v:
            if todo or v['pasa'] or v.get('impacto'):
                print(f"{v['fam']} {v['nombre']:<66}" + ''.join(f"| {f[:3]} n {v[f]['n']:>7} {v[f]['roi']:+6.1f}% z {v[f]['z']:+5.2f} " for f in FASES if v[f]['n']) + ('| PASA' if v['pasa'] else ''))
                if v.get('impacto'): print('      con impacto de 50 €: ' + ' '.join(f"{f[:3]} {q['roi']:+.1f}% z {q['z']:+.2f} cabe {q.get('cabe', 0):.0%}" for f, q in v['impacto'].items() if q['n'] >= 20))
        print(f"\nvariantes {len(s.v)}, pasan ENTRENO+ELEGIR {sum(v['pasa'] for v in s.v)} (por azar ≈ {len(s.v)*.16**2:.1f} si la esperanza fuera 0)")
    def guarda(s, f): json.dump(s.v, open(f, 'w'), ensure_ascii=False, indent=0)
