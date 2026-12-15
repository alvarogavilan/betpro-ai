"""Comité NCAAB estructural: trío arbitral (tendencia a pitar → tiros libres → puntos; sesgo local), husos horarios
del visitante (estado de su pabellón → estado del partido), hora del cuerpo, partido de mediodía.
Cuotas: SBR 2007-21 (apertura y cierre, −110) + ESPN core 2017-27 (cierre con cuota real; relleno y fuera de muestra).
(Altitud, descanso, neutral, prórroga y totales extremos de NCAAB ya se probaron en comités anteriores: no se repiten.)
Uso: python3 -I estudio_ncaab.py <dir_espn> <sbr_ncaab.parquet>"""
import glob, gzip, json, os, sys
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import Comite, res_total, res_hand, etapas
from arbitros import tendencias, percentil_previo
from base_nba import core_lineas, num, par   # noqa  (mismas utilidades)

DESP, SBR = sys.argv[1:3]
ET = ZoneInfo('America/New_York')
TZ = {**{s: 'America/New_York' for s in 'CT DE DC FL GA ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV IN KY'.split()},
      **{s: 'America/Chicago' for s in 'AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI'.split()},
      **{s: 'America/Denver' for s in 'CO ID MT NM UT WY'.split()}, 'AZ': 'America/Phoenix',
      **{s: 'America/Los_Angeles' for s in 'CA NV OR WA'.split()}, 'HI': 'Pacific/Honolulu', 'AK': 'America/Anchorage'}

R = []
for f in sorted(glob.glob(os.path.join(DESP, 'nbaest__espn_ncaab_*.jsonl.gz'))):
    for ln in gzip.open(f, 'rt'):
        r = json.loads(ln)
        h, a = r['eq'].get('home'), r['eq'].get('away')
        if not h or not a: continue
        ph, pa = num(h['pts']), num(a['pts'])
        if np.isnan(ph) or np.isnan(pa) or ph + pa < 70: continue
        bh, ba = (r.get('box') or {}).get('home') or {}, (r.get('box') or {}).get('away') or {}
        fh, fa = par(bh.get('freeThrowsMade-freeThrowsAttempted'))[1], par(ba.get('freeThrowsMade-freeThrowsAttempted'))[1]
        tc, sc, qo, qu, to, so = core_lineas(r.get('core'))
        R.append(dict(id=r['id'], t=r['fecha'], neutral=bool(r.get('neutral')), estado=(r.get('sede') or {}).get('estado'),
                      hid=h['id'], aid=a['id'], ph=ph, pa=pa, nper=len(h.get('lin') or []),
                      ofic_s='|'.join(o['n'] for o in r.get('ofic') or [] if o.get('n')),
                      fta=fh + fa, fouls=num(bh.get('fouls')) + num(ba.get('fouls')), c_to=tc, c_sp=sc, c_qo=qo, c_qu=qu))
D = pd.DataFrame(R).drop_duplicates('id')
D['t'] = pd.to_datetime(D.t, utc=True)
D['fecha'] = D.t.dt.tz_convert(ET).dt.tz_localize(None).dt.normalize()
D = D.sort_values(['fecha', 't']).reset_index(drop=True)
D['temp'] = np.where(D.fecha.dt.month >= 8, D.fecha.dt.year, D.fecha.dt.year - 1)
print('ESPN NCAAB', len(D), D.groupby('temp').size().to_dict())

# cuotas: SBR por (fecha, puntos local, puntos visitante); en neutral también con los equipos girados
for c in ('sp_c', 'to_c', 'sp_o', 'to_o', 'q_o', 'q_u'): D[c] = np.nan
D['fuente'] = ''
S = pd.read_parquet(SBR)
S['k'] = S.fecha.dt.strftime('%Y-%m-%d') + '_' + S.pl.astype(int).astype(str) + '_' + S.pv.astype(int).astype(str)
S = S.drop_duplicates('k', keep=False).set_index('k')
fk = D.fecha.dt.strftime('%Y-%m-%d')
k1 = fk + '_' + D.ph.astype(int).astype(str) + '_' + D.pa.astype(int).astype(str)
k2 = fk + '_' + D.pa.astype(int).astype(str) + '_' + D.ph.astype(int).astype(str)
m1 = k1.isin(S.index)
for c in ('sp_c', 'to_c', 'sp_o', 'to_o'): D.loc[m1, c] = S.loc[k1[m1], c].values
m2 = ~m1 & k2.isin(S.index) & D.neutral
D.loc[m2, 'to_c'] = S.loc[k2[m2], 'to_c'].values; D.loc[m2, 'to_o'] = S.loc[k2[m2], 'to_o'].values
D.loc[m2, 'sp_c'] = -S.loc[k2[m2], 'sp_c'].values; D.loc[m2, 'sp_o'] = -S.loc[k2[m2], 'sp_o'].values
D.loc[m1 | m2, 'fuente'] = 'sbr'
m3 = (D.fuente == '') & D.c_to.notna()
D.loc[m3, 'to_c'] = D.c_to[m3]; D.loc[m3, 'sp_c'] = D.c_sp[m3]; D.loc[m3, 'q_o'] = D.c_qo[m3]; D.loc[m3, 'q_u'] = D.c_qu[m3]
D.loc[m3, 'fuente'] = 'espn'
bad = (D.to_c < 90) | (D.to_c > 220) | (D.sp_c.abs() > 45); D.loc[bad, ['to_c', 'sp_c']] = np.nan
bad = (D.to_o < 90) | (D.to_o > 220) | (D.sp_o.abs() > 45); D.loc[bad, ['to_o', 'sp_o']] = np.nan
ok = D.to_c.notna().values
print('Con cierre:', pd.crosstab(D.temp[ok], D.fuente[ok]).to_dict('index'))
# control de la unión: el total de SBR debe correlacionar con los puntos
print(f'corr(total, puntos) SBR {np.corrcoef(D.to_c[ok & (D.fuente == "sbr")], (D.ph + D.pa)[ok & (D.fuente == "sbr")])[0, 1]:.2f} · '
      f'ESPN {np.corrcoef(D.to_c[ok & (D.fuente == "espn")], (D.ph + D.pa)[ok & (D.fuente == "espn")])[0, 1]:.2f}')

D['pts'] = D.ph + D.pa; D['mar'] = D.ph - D.pa
# reparto 50/25/25 SOLO en la era SBR (2007-21, fijado antes de ver 2021-27); 2021-27 (líneas ESPN core con cuota real)
# es una validación FUERA DE MUESTRA adicional (etapa 3), sin tocar nada.
F21 = (D.fecha >= '2021-08-01').values
et, c1, c2 = etapas(D.fecha.values, ok & ~F21)
et = np.where(F21, 3, et)
EX = F21
print(f'ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO < 2021-08-01 ≤ FUERA 2021-27 (con cierre: {(ok & EX).sum()}; '
      f'2025-27: {(ok & (D.fecha >= "2025-08-01").values).sum()})')
oc, uc = res_total(D.pts.values, D.to_c.values, D.q_o.values, D.q_u.values)
oo, uo = res_total(D.pts.values, D.to_o.values)
hc, vc = res_hand(D.mar.values, D.sp_c.values)
ho, vo = res_hand(D.mar.values, D.sp_o.values)
print(f'Control: más {np.mean(oc[~np.isnan(oc)] > 0) * 100:.1f}% · local cubre {np.mean(hc[~np.isnan(hc)] > 0) * 100:.1f}%')

# árbitros
def media_previa(col):
    g = D.groupby(['temp', 'fecha'])[col].agg(['sum', 'count']).groupby(level=0).cumsum().groupby(level=0).shift(1)
    return D.join((g['sum'] / g['count']).rename(col + '_lg'), on=['temp', 'fecha'])[col + '_lg']
D.loc[D.fta <= 0, 'fta'] = np.nan; D.loc[D.fouls <= 0, 'fouls'] = np.nan
D['r_tot'] = D.pts - D.to_c; D['r_fta'] = D.fta - media_previa('fta'); D['r_fou'] = D.fouls - media_previa('fouls')
D['r_h'] = np.where(D.neutral, np.nan, D.mar + D.sp_c); D['r_mov'] = D.to_c - D.to_o
T = tendencias(D, ['r_tot', 'r_fta', 'r_fou', 'r_h'], k=20.0, lam=0.98)
D = pd.concat([D, T], axis=1)
print(f'Partidos con ≥2 oficiales: {(D.ofic_s.str.count("[|]") >= 1).mean() * 100:.1f}% · árbitros distintos: '
      f'{D.ofic_s.str.split("|").explode().nunique()}')
exp = (D.r_tot_nmin >= 15).values
PC = {c: percentil_previo(D[c].where(D.r_tot_nmin >= 15).values, D.fecha.values, w=6000) for c in T.columns if not c.endswith('nmin')}
print('\nDiagnóstico árbitros (correlación por etapa, árbitros con ≥15 partidos previos):')
for s in ('car', 'rec'):
    for m, y, nom in (('r_tot', 'r_tot', 'puntos − cierre'), ('r_fta', 'r_fta', 'TL − media'), ('r_fta', 'r_tot', 'puntos − cierre'),
                      ('r_fou', 'r_fou', 'faltas − media'), ('r_tot', 'r_mov', 'cierre − apertura'), ('r_h', 'r_h', 'ATS local')):
        cs = []
        for e in (0, 1, 2):
            mm = exp & (et == e) & D[f'{m}_{s}'].notna().values & D[y].notna().values
            cs.append(f'{np.corrcoef(D[f"{m}_{s}"][mm], D[y][mm])[0, 1]:+.3f} (n{mm.sum()})' if mm.sum() > 100 else '   —   ')
        print(f'   {m}_{s:3s} → {nom:18s}: ' + ' | '.join(cs))


def tabla_quintiles(nombre, pc):
    """puntos − cierre y % de «más» por quintil del percentil del trío (todas las etapas juntas y solo el ciego)."""
    print(f'\n{nombre}: quintil del trío → puntos − cierre (media) · % más (sin empates) · n   [todo | ciego | fuera 2021-27]')
    for qi in range(5):
        lo, hi = qi / 5, (qi + 1) / 5
        cel = []
        for mk in (np.ones(len(D), bool), et == 2, et == 3):
            mm = mk & ~np.isnan(pc) & (pc >= lo) & (pc < hi) & D.r_tot.notna().values
            r = D.r_tot.values[mm]; w = (r[r != 0] > 0).mean() * 100 if (r != 0).sum() else np.nan
            cel.append(f'{r.mean():+5.2f} pts · {w:4.1f}% · n{mm.sum():5d}')
        print(f'   Q{qi + 1}: ' + ' | '.join(cel))
C = Comite('NCAAB', ex_en_ciego=False, ex_nombre='FUERA 21-27')
tabla_quintiles('Trío por tiros libres (carrera)', PC['r_fta_car']); tabla_quintiles('Trío por puntos − cierre (carrera)', PC['r_tot_car'])
for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    for m, mn in (('r_tot', 'puntos−cierre'), ('r_fta', 'tiros libres'), ('r_fou', 'faltas')):
        sc = PC[f'{m}_{s}']; base = exp & ~np.isnan(sc)
        for q in (0.10, 0.20, 0.33):
            C.var(f'A1 Trío arbitral → total ({mn}, {sn})', f'top {int(q * 100)}% → más', oc, base & (sc >= 1 - q), et, EX)
            C.var(f'A1 Trío arbitral → total ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uc, base & (sc <= q), et, EX)
            # aproximación a la línea disponible al publicarse el trío (9:00 ET): la de apertura (optimista)
            C.var(f'A3 Trío arbitral → total a la APERTURA ({mn}, {sn})', f'top {int(q * 100)}% → más', oo, base & (sc >= 1 - q), et, EX)
            C.var(f'A3 Trío arbitral → total a la APERTURA ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uo, base & (sc <= q), et, EX)
    sc = PC[f'r_h_{s}']; base = exp & ~np.isnan(sc) & ~D.neutral.values
    for q in (0.10, 0.20):
        C.var(f'A2 Trío arbitral → hándicap (sesgo local, {sn})', f'top {int(q * 100)}% → local', hc, base & (sc >= 1 - q), et, EX)
        C.var(f'A2 Trío arbitral → hándicap (sesgo local, {sn})', f'bottom {int(q * 100)}% → visitante', vc, base & (sc <= q), et, EX)

# husos: estado del pabellón propio de cada equipo = estado modal de sus partidos como local no neutral
casa = D[~D.neutral & D.estado.isin(TZ.keys())].groupby('hid').estado.agg(lambda s: s.value_counts().index[0])
def off(st, t):
    return t.tz_convert(ZoneInfo(TZ[st])).utcoffset().total_seconds() / 3600 if st in TZ else np.nan
D['tz'] = [off(s, t) for s, t in zip(D.estado, D.t)]
D['tz_a'] = [off(casa.get(a), t) for a, t in zip(D.aid, D.t)]
D['tz_h'] = [off(casa.get(h), t) for h, t in zip(D.hid, D.t)]
D['h_loc'] = [t.tz_convert(ZoneInfo(TZ[s])).hour if s in TZ else np.nan for s, t in zip(D.estado, D.t)]
D['hc_a'] = D.h_loc - (D.tz - D.tz_a)
nn = ~D.neutral.values; dz = (D.tz - D.tz_a).values; hca = D.hc_a.values; hl = D.h_loc.values
F = 'H Husos y hora (NCAAB)'
for nom, cond in (('visitante cruza ≥2 husos hacia el este', nn & (dz >= 2)), ('visitante cruza ≥2 husos hacia el oeste', nn & (dz <= -2)),
                  ('visitante cruza ≥3 husos', nn & (np.abs(dz) >= 3)),
                  ('visitante del Oeste en el Este, ≤ 10 h de su reloj', nn & (dz >= 2) & (hca <= 10)),
                  ('visitante del Este en el Oeste, ≥ 21 h de su reloj', nn & (dz <= -2) & (hca >= 21))):
    C.var(F, f'{nom} · local · cierre', hc, cond, et, EX)
    C.var(F, f'{nom} · local · apertura', ho, cond, et, EX)
for nom, cond in (('partido ≤ 13 h local', hl <= 13), ('partido ≤ 15 h local', hl <= 15), ('partido ≥ 21 h local', hl >= 21)):
    for lin, (O_, U_) in (('cierre', (oc, uc)), ('apertura', (oo, uo))):
        C.var('H2 Hora del partido → total', f'{nom} → menos · {lin}', U_, cond, et, EX)
        C.var('H2 Hora del partido → total', f'{nom} → más · {lin}', O_, cond, et, EX)
C.resumen()

# detalle por temporada de las variantes con mejor fuera de muestra (informativo, NO cambia el veredicto)
print('\nDetalle por temporada (ROI % y n) — informativo:')
for nom, pc, lado, cond in (('TL reciente bottom 10% → menos', PC['r_fta_rec'], uc, lambda s: s <= 0.10),
                            ('faltas reciente bottom 10% → menos', PC['r_fou_rec'], uc, lambda s: s <= 0.10),
                            ('TL reciente top 10% → más', PC['r_fta_rec'], oc, lambda s: s >= 0.90),
                            ('faltas reciente top 10% → más', PC['r_fou_rec'], oc, lambda s: s >= 0.90)):
    m = exp & ~np.isnan(pc) & cond(np.nan_to_num(pc, nan=0.5)) & ~np.isnan(lado)
    cel = []
    for t in sorted(D.temp.unique()):
        y = lado[m & (D.temp.values == t)]
        if len(y) >= 20: cel.append(f'{t}: {100 * y.mean():+.0f}% ({len(y)})')
    print(f'   {nom}: ' + ' · '.join(cel))
    for src in ('sbr', 'espn'):
        y = lado[m & (D.fuente.values == src)]
        print(f'      fuente {src}: ROI {100 * y.mean():+.1f}% n {len(y)}')
