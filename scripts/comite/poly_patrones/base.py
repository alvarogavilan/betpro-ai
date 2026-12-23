"""Utilidades: clasificación de mercados, tabla larga de apuestas (foto × lado) y estadística agrupada por partido."""
import numpy as np, polars as pl, math

SLIP, FEE = 0.01, 0.05


def mercados(d):
    M = pl.read_parquet(f'{d}/mercados.parquet').filter(pl.col('partido') & pl.col('gi').is_not_null())
    ql = pl.col('q').str.to_lowercase(); se = pl.col('serie').fill_null('-'); mt = pl.col('mt').fill_null('-')
    M = M.with_columns(k=pl.col('slug').str.extract(r'^(.*?-\d{4}-\d{2}-\d{2})').fill_null(pl.col('slug')), dep0=pl.col('dep'), serie=se, mt=mt)
    dr = M.filter(ql.str.contains('end in a draw') & (pl.col('dep') != 'criquet') & ~se.str.contains('rugby|super-league-games|nrl|itf|hbb|handb')).select('k').unique().with_columns(f=pl.lit(True))
    M = M.join(dr, on='k', how='left').with_columns(pl.col('f').fill_null(False))
    M = M.with_columns(dep=pl.when('f').then(pl.lit('futbol'))
        .when(se.str.starts_with('setka') | mt.str.starts_with('table_tennis')).then(pl.lit('mesa'))
        .when(se == 'cwbb').then(pl.lit('ncaaw')).when(se == 'wnba').then(pl.lit('wnba'))
        .when(se.str.contains(r'^kbo|^npb')).then(pl.lit('kbo_npb'))
        .when((pl.col('dep') == 'nhl') & ~se.str.starts_with('nhl')).then(pl.lit('hockey_otros'))
        .when(se.str.starts_with('bk') | se.is_in(['euroleague-basketball', 'cba', 'kbl', 'pro-a', 'nbl', 'lnb', 'liga-endesa', 'basketball-series-a', 'basketball-champions-league'])).then(pl.lit('basket'))
        .when((pl.col('dep') == 'futbol')).then(pl.lit('futbol?')).otherwise(pl.col('dep')))
    eq1 = pl.col('t').str.extract(r'^(?:.*?: )?(.*?) (?:vs\.?|@) ')
    s0 = pl.col('s0').str.to_lowercase()
    M = M.with_columns(emp=ql.str.contains('draw|end in a tie|tied'), eq1=eq1)
    # etiqueta del lado 0 y del lado 1
    M = M.with_columns(
        L0=pl.when(s0 == 'over').then(pl.lit('mas')).when((s0 == 'yes') & pl.col('emp')).then(pl.lit('empate_si')).when((s0 == 'yes') & pl.col('g').is_not_null() & (pl.col('g') == pl.col('eq1'))).then(pl.lit('eq1_si'))
          .when((s0 == 'yes') & mt.is_in(['moneyline', 'soccer_halftime_result', 'soccer_second_half_result', 'soccer_first_to_score'])).then(pl.lit('eq2_si')).when(s0 == 'yes').then(pl.lit('si'))
          .when(mt.str.contains('spread|handicap') & (pl.col('l') < 0)).then(pl.lit('hcap-')).when(mt.str.contains('spread|handicap')).then(pl.lit('hcap+')).otherwise(pl.lit('eqA')),
        L1=pl.when(s0 == 'over').then(pl.lit('menos')).when((s0 == 'yes') & pl.col('emp')).then(pl.lit('empate_no')).when((s0 == 'yes') & pl.col('g').is_not_null() & (pl.col('g') == pl.col('eq1'))).then(pl.lit('eq1_no'))
          .when((s0 == 'yes') & mt.is_in(['moneyline', 'soccer_halftime_result', 'soccer_second_half_result', 'soccer_first_to_score'])).then(pl.lit('eq2_no')).when(s0 == 'yes').then(pl.lit('no'))
          .when(mt.str.contains('spread|handicap') & (pl.col('l') < 0)).then(pl.lit('hcap+')).when(mt.str.contains('spread|handicap')).then(pl.lit('hcap-')).otherwise(pl.lit('eqB')))
    # partido = una sola agrupación de errores; hora de inicio común
    ids = M.select('k').unique(maintain_order=True).with_row_index('kid')
    return M.join(ids, on='k').drop('f', 'neg', 'slug')


def coste(p, r): return p + SLIP + np.maximum(r, FEE) * p * (1 - p)


def largas(F, M):
    """foto × lado con precio de entrada; características giradas hacia el lado comprado."""
    F = F.join(M.select('mid', 'kid', 'dep', 'dep0', 'serie', 'mt', 'l', 'L0', 'L1', 'r0', 'r1', 'fee', 'gi', 'v'), on='mid')
    out = []
    for s in (0, 1):
        g = (lambda c: pl.col(c)) if s == 0 else (lambda c: 1 - pl.col(c))
        sg = 1 if s == 0 else -1
        f = lambda a, b: pl.col(a if s == 0 else b)
        e = pl.col(f'e{s}')
        out.append(F.filter(e.is_not_null() & (e >= 0.02) & (e <= 0.98)).select(
            'mid', 'kid', 'dep', 'dep0', 'serie', 'mt', 'l', 'cp', 'run', 'gi', 'v', s=pl.lit(s, pl.Int8), lado=f('L0', 'L1'), e=e, vw=pl.col(f'v{s}').cast(pl.Float32), us=pl.col(f'u{s}'), tarde=pl.col(f'l{s}'),
            pago=f('r0', 'r1'), fee=pl.col('fee'), lp=g('lp'), age='age', p10=g('p10'), p60=g('p60'), p360=g('p360'), p1440=g('p1440'), popen=g('popen'), pgi=g('pgi'),
            hi60=g('hi60') if s == 0 else g('lo60'), lo60=g('lo60') if s == 0 else g('hi60'), utot='utot', ntot='ntot',
            in10=f('up10', 'dn10'), out10=f('dn10', 'up10'), in60=f('up60', 'dn60'), out60=f('dn60', 'up60'), nin60=f('nup60', 'ndn60'), nout60=f('ndn60', 'nup60'),
            big60=sg * pl.col('big60'), sma60=sg * pl.col('sma60'), big360=sg * pl.col('big360'), max60=sg * pl.col('max60'), racha=sg * pl.col('racha')))
    B = pl.concat(out)
    return B.with_columns(c=(pl.col('e') + SLIP + pl.max_horizontal('fee', pl.lit(FEE)) * pl.col('e') * (1 - pl.col('e'))).cast(pl.Float32)).with_columns(ret=pl.col('pago') / pl.col('c') - 1)


def est(ret, kid):
    """ROI plano (1 unidad por apuesta) y z agrupado por partido."""
    n = len(ret)
    if n < 2: return n, 0, float('nan'), 0.0
    u, inv = np.unique(kid, return_inverse=True); m = ret.mean()
    a = np.bincount(inv, ret - m); G = len(u)
    se = math.sqrt((a ** 2).sum() * G / max(G - 1, 1)) / n
    return n, G, m, m / se if se > 0 else 0.0
