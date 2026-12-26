"""Bloque B del protocolo. Uso: reglas.py <base.pkl> <dir calendario>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from comun import *
D0 = carga(*sys.argv[1:3]).reset_index(drop=True); D0['off'] = [t.tz_convert(z).utcoffset().total_seconds() / 3600 if isinstance(z, str) else np.nan for t, z in zip(D0.t, D0.tz)]
D0['hloc'] = [t.tz_convert(z).hour if isinstance(z, str) else np.nan for t, z in zip(D0.t, D0.tz)]
# --- estadísticas de cada equipo: media de los partidos ANTERIORES de la temporada (mínimo 3)
def lado(k, o): return pd.DataFrame(dict(gid=D0.gid, dia=D0.dia, temp=D0.temp, eq=D0[k], sl=k, pas=D0[k + 'pass'] / (D0[k + 'pass'] + D0[k + 'rush']), jug=D0[k + 'pass'] + D0[k + 'rush'] + D0[o + 'pass'] + D0[o + 'rush'],
    ypp=(D0.pts / (D0.hyd + D0.ayd).where(lambda x: x > 200)), dto=D0[o + 'to'] - D0[k + 'to'], ot=D0.ot.astype(float)))
E = pd.concat([lado('h', 'a'), lado('a', 'h')]).sort_values(['eq', 'temp', 'dia', 'gid']); g = E.groupby(['eq', 'temp']); 
for c in ('pas', 'jug', 'ypp', 'dto'): E['m_' + c] = g[c].transform(lambda x: x.shift().expanding(3).mean())
E['ot1'] = g.ot.shift(); E['desc'] = E.dia - g.dia.shift(); E = E.set_index(['gid', 'sl'])
for sl in 'ha':
    x = E.xs(sl, level='sl')
    for c in ('m_pas', 'm_jug', 'm_ypp', 'm_dto', 'ot1', 'desc'): D0[sl + c] = D0.gid.map(x[c])
# --- casa habitual de cada equipo (césped, latitud, altitud, huso): moda de sus partidos en casa de la temporada
cs = D0[~D0.neu]; md = lambda c: cs[cs[c].notna()].groupby(['h', 'temp'])[c].agg(lambda s: s.mode().iloc[0]).to_dict()
for c in ('cesped', 'lat', 'alt', 'off'): m = md(c); D0['v_' + c] = [m.get((a, y)) for a, y in zip(D0.a, D0.temp)]
for c in ('v_lat', 'v_alt', 'v_off'): D0[c] = pd.to_numeric(D0[c])
D0['v_ces'] = D0.v_cesped.map({True: 1., False: 0.}); D0['ces'] = D0.cesped.map({True: 1., False: 0.}); al = D0.cub != True
D0['uMp'] = np.where(D0.pts < D0.tmin, .909, np.where(D0.pts > D0.tmin, -1., 0.)); D0['uOp'] = np.where(D0.pts > D0.tmax, .909, np.where(D0.pts < D0.tmax, -1., 0.))
D0.loc[D0.tmin.isna(), ['uMp', 'uOp']] = np.nan; D0['ypm'] = (D0.hm_ypp + D0.am_ypp) / 2; D0['jm'] = (D0.hm_jug + D0.am_jug) / 2; D0['dd'] = D0.hm_dto - D0.am_dto; D0['pmin'] = D0[['hm_pas', 'am_pas']].min(axis=1); D0['pmax'] = D0[['hm_pas', 'am_pas']].max(axis=1)
NV = 0; PAS = []; D = D0; FB = D.fbs; T1 = FB & (D.f == 1); post = D.tipo == 3
def r(nom, m, us, fase='f', base=None):
    global NV; m = m.fillna(False).astype(bool) & (FB if base is None else base)
    for l, u in us:
        NV += 1; a, b = [inf(D[u][m & (D[fase] == i)]) for i in (1, 2)]; ok = a[3] > 1 and b[3] > 1 and min(a[0], b[0]) >= 40
        print(f'{nom:44s} {l:9s} | {tx(a)} | {tx(b)}' + (' | PASA' if ok else ''))
        if ok: PAS.append((nom, l)); x = D[m & (D[fase] == 3)]; print('      CIEGO', tx(inf(x[u])), ' '.join(f'{y}:{100*z.mean():+.0f}({len(z)})' for y, z in x[u].groupby(x.temp)))
TT = (('Menos', 'uM'), ('Más', 'uO')); HH = (('Local', 'uL'), ('Visitante', 'uV'))
for w in (10, 15):
    r(f'1 viento≥{w} y los dos pasan ≥50 %', al & (D.v >= w) & (D.pmin >= .50), TT); r(f'1 viento≥{w} y los dos pasan ≤45 %', al & (D.v >= w) & (D.pmax <= .45), TT); r(f'1 viento≥{w} y suma de pase ≥55 %', al & (D.v >= w) & ((D.hm_pas + D.am_pas) / 2 >= .55), TT)
for w in (25, 30, 35): r(f'2 ráfagas≥{w}', al & (D.raf >= w), TT)
r('2 ráfaga ≥15 sobre el viento', al & (D.raf - D.vo >= 15), TT)
for td, t in ((21, 27), (21, 30), (23, 27), (23, 30)): r(f'3 rocío≥{td} y temp≥{t}', al & (D.td >= td) & (D.tc >= t), TT)
r('3 rocío≥21, temp≥27 y ritmo alto', al & (D.td >= 21) & (D.tc >= 27) & (D.jm >= D.jm[T1].median()), TT)
eli = D.nota.astype(str).str.contains('playoff|semifinal|quarterfinal|national championship|first round|second round', case=False)
r('4 bowl sin eliminatoria', post & ~eli, TT); r('4 bowl y favorito ≥7', post & ~eli & (D.hl.abs() >= 7), TT)
D['uNF'] = np.where(D.hl < 0, D.uV, np.where(D.hl > 0, D.uL, np.nan)); D['uF'] = np.where(D.hl < 0, D.uL, np.where(D.hl > 0, D.uV, np.nan)); FN = (('Favorito', 'uF'), ('No favorito', 'uNF'))
r('4 bowl sin eliminatoria', post & ~eli, FN); r('4 bowl y favorito ≥7', post & ~eli & (D.hl.abs() >= 7), FN)
r('5 altitud ≥1300 y visitante <500', (D.alt >= 1300) & (D.v_alt < 500), TT + HH); r('5 altitud ≥1900 y visitante <500', (D.alt >= 1900) & (D.v_alt < 500), TT + HH); r('5 local de altura fuera <500', (D.alt < 500) & (D.v_alt >= 1300) & ~D.neu, TT + HH)
r('6 visitante de artificial en natural', (D.v_ces == 0) & (D.ces == 1) & ~D.neu, TT + HH); r('6 visitante de natural en artificial', (D.v_ces == 1) & (D.ces == 0) & ~D.neu, TT + HH)
r('7 los dos corren ≥60 %', D.pmax <= .40, TT + FN); r('7 los dos corren ≥55 %', D.pmax <= .45, TT); r('7 los dos pasan ≥55 %', D.pmin >= .55, TT)
r('9 FCS en casa de FBS', D.mix, TT + HH, 'fc', D.mix); r('9 FCS en casa de FBS y hándicap ≥28', D.hl <= -28, TT + HH, 'fc', D.mix); r('9 FCS contra FCS', D.tot.notna(), TT + HH, 'fc', D.fcs)
r('9 FCS contra FCS, total ≥55', D.tot >= 55, TT, 'fc', D.fcs); r('9 FCS contra FCS, total ≤45', D.tot <= 45, TT, 'fc', D.fcs); r('9 FCS, favorito ≥14', D.hl.abs() >= 14, FN + TT, 'fc', D.fcs)
for x in (2, 3): r(f'10 casas separadas ≥{x} (línea peor)', (D.nb >= 3) & (D.tmax - D.tmin >= x), (('Menos', 'uMp'), ('Más', 'uOp')))
for n_, c in (('11 ritmo', 'jm'), ('12 puntos por yarda', 'ypm')):
    lo, hi = D[c][T1].quantile([.1, .9]); r(f'{n_} bajo ({lo:.3g})', D[c] <= lo, TT); r(f'{n_} alto ({hi:.3g})', D[c] >= hi, TT)
r('13 local con más suerte en pérdidas ≥1,5', D.dd >= 1.5, HH); r('13 visitante con más suerte ≥1,5', D.dd <= -1.5, HH)
for h in (2, 3): r(f'15 visitante del oeste ≥{h} husos, saque ≤13 h', (D.off - D.v_off >= h) & (D.hloc <= 13) & ~D.neu, TT + HH); r(f'15 visitante del este ≥{h} husos, saque ≥18 h', (D.v_off - D.off >= h) & (D.hloc >= 18) & ~D.neu, TT + HH)
r('16 los dos con ≤6 días', (D.hdesc <= 6) & (D.adesc <= 6), TT); r('16 los dos con ≥12 días', (D.hdesc.between(12, 30)) & (D.adesc.between(12, 30)) & ~post, TT)
r('17 frío ≤5 y visitante de lat <33', al & (D.tc <= 5) & (D.v_lat < 33), TT + HH); r('17 frío ≤10 y visitante de lat <33', al & (D.tc <= 10) & (D.v_lat < 33), TT + HH)
r('18 uno viene de prórroga', (D.hot1 == 1) | (D.aot1 == 1), TT + FN)
print('variantes', NV, 'pasan', len(PAS), PAS)
aca = D.h.isin(['349', '2426', '2005']) | D.a.isin(['349', '2426', '2005']); print('descriptivo 7: academias 2023+ Menos', tx(inf(D.uM[FB & aca & (D.temp >= 2023)])), '| 2015-22', tx(inf(D.uM[FB & aca & D.temp.between(2015, 2022)])))
for y in range(2019, 2027): print('descriptivo 8: semanas 1-4 de', y, 'puntos-línea', round((D.pts - D.tot)[FB & (D.temp == y) & (D['sem'] <= 4) & ~post].mean(), 2), tx(inf(D.uM[FB & (D.temp == y) & (D['sem'] <= 4) & ~post])))
