"""MLB 2010-26, memoria y reglas fijas del PROTOCOLO. Uso: python3 mlb.py <mlb.pkl de base_mlb> <dir_sbr_xlsx> <espn_odds> <box>"""
import sys, os, io, json, gzip, contextlib; import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from motor import *
pd.options.mode.chained_assignment = None
J = pd.read_pickle(sys.argv[1]); J['fecha'] = pd.to_datetime(J.fecha); J = J.sort_values(['fecha', 't', 'pk']).reset_index(drop=True)
B = {}
for l in gzip.open(sys.argv[4], 'rt'): r = json.loads(l); B[r['pk']] = (r['pl'], r['pv'])
# ganador: cierre SBR y si no ESPN
import glob
from importlib import util
sp = util.spec_from_file_location('b', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mlb_fisico', 'base_mlb.py')); b = util.module_from_spec(sp); sp.loader.exec_module(b)
F = []
for f_ in sorted(glob.glob(os.path.join(sys.argv[2], '*.xlsx'))):
    y = int(os.path.basename(f_)[:4]); d = pd.read_excel(f_).reset_index(drop=True)
    for i in range(0, len(d) - 1, 2):
        v, h = d.iloc[i], d.iloc[i + 1]
        if str(v.VH) in 'VN' and str(h.VH) in 'HN':
            md = int(v.Date); F.append((pd.Timestamp(y, md // 100, md % 100), b.SBR_ID.get(str(h.Team)), b.am2dec(h.Close), b.am2dec(v.Close)))
s = pd.DataFrame(F, columns=['fecha', 'loc_id', 'sl', 'sv']); s['orden'] = s.groupby(['fecha', 'loc_id']).cumcount(); J = J.merge(s, on=['fecha', 'loc_id', 'orden'], how='left')
J.loc[J.sbr_descuadre.fillna(False).astype(bool), ['sl', 'sv']] = np.nan; em = {}
for l in gzip.open(sys.argv[3], 'rt'):
    r = json.loads(l); c = {}
    for it in r.get('odds') or []:
        p = (it.get('provider') or {}).get('name') or ''; x, y = [(it.get(q) or {}).get('moneyLine') for q in ('homeTeamOdds', 'awayTeamOdds')]
        if 'Live' not in p and x and y: c[p] = (b.am2dec(x), b.am2dec(y))
    if c: em[str(r['id'])] = c[next((p for p in b.PREF if p in c), sorted(c)[0])]
ek = J.espn_id.astype(str).str.replace(r'\.0$', '', regex=True)
J['ql'] = J.sl.fillna(ek.map(lambda k: em.get(k, (np.nan,) * 2)[0])); J['qv'] = J.sv.fillna(ek.map(lambda k: em.get(k, (np.nan,) * 2)[1]))
J.loc[~(1 / J.ql + 1 / J.qv).between(1, 1.12), ['ql', 'qv']] = np.nan
J['z'] = J.runs - J.linea; J['f'] = np.where(J.temp <= 2015, 1, np.where(J.temp <= 2019, 2, 3)); dia = (J.fecha - pd.Timestamp('2000-01-01')).dt.days.values
J['uM'], J['uO'] = total(J.z.values, J.c_mas.values, J.c_menos.values)
J['uL'] = np.where(J.rl > J.rv, J.ql - 1, -1.) + 0 * J.ql; J['uV'] = np.where(J.rv > J.rl, J.qv - 1, -1.) + 0 * J.qv
print('partidos', len(J), 'fases', J.f.value_counts().to_dict()); pre = J.f < 3
for n, c in (('Menos', 'uM'), ('Más', 'uO'), ('local', 'uL'), ('visitante', 'uV')): print('  base', n, tx(inf(J[c][J.f == 1])), '|', tx(inf(J[c][J.f == 2])))
# ---------- contexto previo
zz = J.z.clip(-8, 8).values; T = J.temp.astype(str); V = J.venue.astype(str); cub = np.where(J.cubierto, 'C', 'A')
hl = (J.t.dt.hour).astype(str)
prev = J.groupby('venue').cumcount()
prevT = np.zeros(len(J)); idx = {}
for i, (v, d) in enumerate(zip(J.venue, J.fecha)):                       # partidos en esa sede en los 730 días previos
    L = idx.setdefault(v, []); prevT[i] = sum((d - x).days <= 730 for x in L[-90:]); L.append(d)
nac = {}; pl0, pv0, ol, ov, ul = [], [], [], [], []
for r in J.itertuples():                                                    # aperturas previas y última salida (envíos)
    for p, A, O in ((r.pl, pl0, ol), (r.pv, pv0, ov)):
        h = nac.get(p); A.append(np.nan if pd.isna(p) else (h[0] if h else 0)); O.append(h[1] if h else np.nan)
    x = B.get(r.pk)
    if x:
        for lado in x:
            for k, q in enumerate(lado): h = nac.setdefault(q[0], [0, np.nan]); h[0] += k == 0; h[1] = q[1] if q[1] is not None else np.nan
J['pl0'], J['pv0'], J['ol'], J['ov'] = pl0, pv0, ol, ov
cu = {}; u0 = []
for x in J.ump: u0.append(cu.get(x, 0) if pd.notna(x) else np.nan); cu[x] = cu.get(x, 0) + 1
J['u0'] = u0; J['nueva'] = prevT < 82
K = lambda *c: pd.Series(['|'.join(x) for x in zip(*[pd.Series(y).astype(str) for y in c])])
idp = lambda s: s.map(lambda x: None if pd.isna(x) else str(int(x)))
C = {'estadio': V, 'estadio+temporada': K(V, T), 'estadio+techo': K(V, cub), 'estadio+mes': K(V, J.fecha.dt.month), 'estadio+día/noche': K(V, J.dn),
     'árbitro home': idp(J.ump), 'local temporada': K(J.loc_id, T), 'visitante temporada': K(J.vis_id, T), 'día y hora': K(J.fecha.dt.dayofweek, hl)}
def suma(k1, k2, vm, KK):
    """memoria por persona, aparezca como local o visitante; devuelve (m1, m2)"""
    n = len(J); k = np.empty(2 * n, object); k[0::2] = k1; k[1::2] = k2; p, _ = memo(k, np.repeat(zz, 2), np.repeat(dia, 2), vm, KK); return p[0::2], p[1::2]
pl, pv = idp(J.pl), idp(J.pv); temp = J.temp.values
for vm in (365, 730, 1e9):
    for KK in (10, 40):
        e = f'vm {vm:.0f} K {KK}'
        for c, k in C.items():
            if 'temporada' in c and vm != 730: continue
            p, _ = memo(k, zz, dia, vm, KK); memorias(f'mem {c} {e}', p, J.f, J.uM, J.uO, temp)
            if c == 'estadio': memorias(f'mem sede nueva/provisional {e}', np.where(J.nueva, p, np.nan), J.f, J.uM, J.uO, temp)
        a, d = suma(pl, pv, vm, KK); memorias(f'mem abridor local {e}', a, J.f, J.uM, J.uO, temp); memorias(f'mem abridor visitante {e}', d, J.f, J.uM, J.uO, temp); memorias(f'mem suma abridores {e}', a + d, J.f, J.uM, J.uO, temp)
# ---------- reglas fijas
R = lambda n, m, c: fija(n, np.nan_to_num(np.asarray(m, float)).astype(bool), J[c], J.f, temp); ok = J.fecha >= '2012-01-01'
for q, t in ((0, '0'), (3, '≤3')):
    R(f'abridor local debutante {t} → visitante', ok & (J.pl0 <= q), 'uV'); R(f'abridor local debutante {t} → local', ok & (J.pl0 <= q), 'uL')
    R(f'abridor visitante debutante {t} → local', ok & (J.pv0 <= q), 'uL'); R(f'abridor visitante debutante {t} → visitante', ok & (J.pv0 <= q), 'uV')
    x = ok & ((J.pl0 <= q) | (J.pv0 <= q)); R(f'algún abridor debutante {t} → Más', x, 'uO'); R(f'algún abridor debutante {t} → Menos', x, 'uM')
o1, o2 = (J.ol <= 35) & (J.pl0 <= 40), (J.ov <= 35) & (J.pv0 <= 40); R('opener (≤35 envíos la última vez) → Menos', o1 | o2, 'uM'); R('opener → Más', o1 | o2, 'uO'); R('opener local → visitante', o1 & ~o2, 'uV'); R('opener visitante → local', o2 & ~o1, 'uL')
for q in (10, 30): R(f'árbitro home < {q} partidos → Más', ok & (J.u0 < q), 'uO'); R(f'árbitro home < {q} partidos → Menos', ok & (J.u0 < q), 'uM')
for n, m in (('techo retráctil abierto', J.techo_movil & ~J.cubierto), ('techo retráctil cerrado', J.techo_movil & J.cubierto), ('eliminatorias', J.tipo != 'R'), ('primeros 41 en estadio nuevo', (prev < 41) & (J.temp > 2010)), ('sede con < 82 previos', J.nueva & (J.temp > 2010))):
    R(n + ' → Menos', m, 'uM'); R(n + ' → Más', m, 'uO')
ul = {}; hl_, hv_ = [], []
for r in J.itertuples():                                                    # resaca de Coors (estadio 19)
    hl_.append(ul.get(r.loc_id) == 19 and r.venue != 19); hv_.append(ul.get(r.vis_id) == 19 and r.venue != 19); ul[r.loc_id] = ul[r.vis_id] = r.venue
hl_, hv_ = np.array(hl_), np.array(hv_)
R('viene de Coors (alguno) → Menos', hl_ | hv_, 'uM'); R('viene de Coors (alguno) → Más', hl_ | hv_, 'uO'); R('local viene de Coors → visitante', hl_ & ~hv_, 'uV'); R('visitante viene de Coors → local', hv_ & ~hl_, 'uL')
fin('MLB'); J.drop(columns=['ent_l', 'ent_v']).to_pickle(os.path.splitext(sys.argv[1])[0] + '_ctx.pkl')
