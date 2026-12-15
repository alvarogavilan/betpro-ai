"""Comité · ventajas físicas en la NHL.
Universo con cuotas: archivo de sportsbookreviewsonline (release biblioteca-datos: sbr__html.zip), temporadas 2007-08 … nov-2022,
dinero (apertura y cierre, americano) y total de cierre con su precio. Porteros titulares: NHL API (descarga_nhl.py → nhl_porteros.csv.gz).
Familias: portero suplente, 2.º partido de back-to-back con viaje, huso horario, altitud (Denver; y Calgary/Utah), hielo de clima cálido.
Precio: cierre de SBR (dinero o total con su precio real; si falta el precio del total, −110). Push del total = devolución.
Comprobación fuera de muestra para lo que apruebe: DraftKings 2024-25 (biblioteca_datos/nhl/nhl_cuotas_jjerlee.parquet),
cierres 2025-27 (minmaxxxer) y operaciones reales de Kalshi/Polymarket 2025-26 (nhl_mercados.py).
Uso: python3 nhl_fisico.py <dir_sbr_html> <nhl_porteros.csv.gz> > salida_nhl.txt"""
import sys, os
from collections import defaultdict
import numpy as np, pandas as pd
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI); sys.path.insert(0, os.path.join(AQUI, '..', 'fisico_otros')); sys.path.insert(0, os.path.join(AQUI, '..', 'sobrerreaccion'))
import metodo as M  # noqa: E402
import datos as SBR  # noqa: E402
from equipos_nhl import EQ, SBR_ABR, calido, AMPLIO  # noqa: E402

S = SBR.limpiar_precios(SBR.sbr_nhl(sys.argv[1]))
S['h'] = [SBR_ABR(n, y) for n, y in zip(S['loc'], S.temp)]
S['a'] = [SBR_ABR(n, y) for n, y in zip(S['vis'], S.temp)]
S = S[S.h.notna() & S.a.notna()].sort_values('fecha').reset_index(drop=True)


def dec(ml):
    return np.where(ml > 0, 1 + ml / 100, 1 + 100 / np.abs(ml))


S['qh'], S['qa'] = dec(S.ml_l), dec(S.ml_v)
S['qho'], S['qao'] = dec(S.mlo_l), dec(S.mlo_v)
S['qo'] = dec(S.q_o.fillna(-110)); S['qu'] = dec(S.q_u.fillna(-110))
ph = (1 / S.qh) / (1 / S.qh + 1 / S.qa); S['ph'] = ph
print(f'SBR NHL: {len(S)} partidos {S.fecha.min().date()} … {S.fecha.max().date()}')

# ------------------------------------------------------------------ porteros
G = pd.read_csv(sys.argv[2]) if len(sys.argv) > 2 and os.path.exists(sys.argv[2]) else pd.DataFrame()
TIT = {}
if len(G):
    G['fecha'] = pd.to_datetime(G.fecha)
    G = G[G.titular == 1].sort_values(['fecha', 'gameId'])
    # nº 1 del equipo: más titularidades en los 20 partidos ANTERIORES del equipo (misma temporada)
    for (eq, tem), x in G.groupby(['equipo', 'temporada']):
        prev = []
        for r in x.itertuples(index=False):
            ult = prev[-20:]
            cnt = pd.Series(ult).value_counts() if ult else pd.Series(dtype=int)
            uno = cnt.index[0] if len(cnt) else None
            cuota_uno = cnt.iloc[0] / len(ult) if len(cnt) else np.nan
            share_yo = (cnt.get(r.playerId, 0) / len(ult)) if ult else np.nan
            TIT[(r.fecha, eq)] = dict(pid=r.playerId, n_prev=len(ult), suplente=int(bool(uno is not None and r.playerId != uno and cuota_uno >= 0.6 and len(ult) >= 8)),
                                      share=share_yo, casa=r.casa)
            prev.append(r.playerId)
    print(f'porteros titulares: {len(TIT)} (equipo-partido) · {G.temporada.min()}…{G.temporada.max()}')


def tit(f, eq):
    for dd in (0, -1, 1):
        v = TIT.get((f + pd.Timedelta(days=dd), eq))
        if v: return v
    return None


# ------------------------------------------------------------------ calendario por equipo (del propio SBR)
ult = {}   # equipo -> (fecha, sede)
filas = []
for r in S.itertuples(index=False):
    f = {}
    for lado, eq in (('h', r.h), ('a', r.a)):
        p = ult.get(eq)
        f[lado + '_rest'] = (r.fecha - p[0]).days if p else 9
        f[lado + '_viaje'] = int(bool(p and p[1] != r.h))
        f[lado + '_sede_prev'] = p[1] if p else None
        t = tit(r.fecha, eq)
        f[lado + '_sup'] = t['suplente'] if t else np.nan
        f[lado + '_share'] = t['share'] if t else np.nan
    for eq in (r.h, r.a): ult[eq] = (r.fecha, r.h)
    filas.append(f)
S = pd.concat([S, pd.DataFrame(filas)], axis=1)
S['b2b_h'] = (S.h_rest == 1).astype(int); S['b2b_a'] = (S.a_rest == 1).astype(int)
S['tz_d'] = [EQ[h][2] - EQ[a][2] for h, a in zip(S.h, S.a)]          # >0: el visitante viaja al ESTE
S['tz_prev'] = [EQ[h][2] - EQ[p][2] if p in EQ else 0 for h, p in zip(S.h, S.a_sede_prev)]   # cambio desde su último partido
S['elev'] = [EQ[h][3] for h in S.h]
S['calido'] = [calido(h) for h in S.h]; S['calido2'] = [h in AMPLIO for h in S.h]
S['mes'] = S.fecha.dt.month
S['gana_h'] = (S.pl > S.pv).astype(int)
tot = S.pl + S.pv
print('porteros casados:', round(float(S.h_sup.notna().mean()), 3))
C1, C2 = M.cortes(S.fecha.values)
print(f'cortes: entreno < {pd.Timestamp(C1).date()} ≤ elegir < {pd.Timestamp(C2).date()} ≤ ciego')
print('ROI de referencia (cierre): local', round(float((S.gana_h * S.qh - 1).mean()), 4), '· visitante', round(float(((1 - S.gana_h) * S.qa - 1).mean()), 4),
      '· más', round(float(np.where(tot > S.to_c, S.qo - 1, np.where(tot == S.to_c, 0, -1)).mean()), 4),
      '· menos', round(float(np.where(tot < S.to_c, S.qu - 1, np.where(tot == S.to_c, 0, -1)).mean()), 4))

R = []


def apuesta(fam, nombre, m, lado):
    """lado: 'h'/'a' (dinero de cierre), 'ho'/'ao' (dinero de apertura), 'o'/'u' (total de cierre)."""
    m = pd.Series(m, index=S.index).fillna(False).astype(bool)
    s = S[m]
    if lado in ('h', 'a', 'ho', 'ao'):
        g = s.gana_h if lado[0] == 'h' else 1 - s.gana_h
        q = s[{'h': 'qh', 'a': 'qa', 'ho': 'qho', 'ao': 'qao'}[lado]]
    else:
        s = s[s.to_c.notna()]; t = s.pl + s.pv
        push = t == s.to_c
        g = np.where(push, 1, (t > s.to_c) if lado == 'o' else (t < s.to_c)).astype(float)
        q = np.where(push, 1.0, s.qo if lado == 'o' else s.qu)
    ev = M.evaluar(s.fecha.values, np.asarray(g, float), np.asarray(q, float), C1, C2)
    ev.update(familia=fam, variante=nombre, lado=lado)
    R.append(ev)


def ml_y_total(fam, nombre, m, lado_contra):
    """Apuesta al rival del perjudicado (dinero, cierre y apertura) y los dos lados del total."""
    apuesta(fam, nombre + ' · dinero rival (cierre)', m, lado_contra)
    apuesta(fam, nombre + ' · dinero rival (apertura)', m, lado_contra + 'o')
    apuesta(fam, nombre + ' · más', m, 'o')
    apuesta(fam, nombre + ' · menos', m, 'u')


# N1 portero suplente
for lado, otro in (('h', 'a'), ('a', 'h')):
    nom = 'local' if lado == 'h' else 'visitante'
    sup, sup_o = S[f'{lado}_sup'] == 1, S[f'{otro}_sup'] == 1
    ml_y_total('N1 portero suplente', f'suplente {nom}, rival con su nº1', sup & ~sup_o, otro)
    ml_y_total('N1 portero suplente', f'suplente {nom} no en back-to-back', sup & ~sup_o & (S[f'{lado}_rest'] >= 2), otro)
    apuesta('N1 portero suplente', f'suplente {nom} y su equipo favorito · dinero rival', sup & ~sup_o & ((S.ph > 0.5) if lado == 'h' else (S.ph < 0.5)), otro)
    apuesta('N1 portero suplente', f'portero con <25 % de titularidades ({nom}) · dinero rival', (S[f'{lado}_share'] < 0.25) & (S[f'{otro}_share'] >= 0.5), otro)
# N2 back-to-back con viaje
for lado, otro in (('h', 'a'), ('a', 'h')):
    nom = 'local' if lado == 'h' else 'visitante'
    b2bv = (S[f'{lado}_rest'] == 1) & (S[f'{lado}_viaje'] == 1)
    ml_y_total('N2 b2b con viaje', f'{nom} en b2b con viaje, rival descansado (≥2 d)', b2bv & (S[f'{otro}_rest'] >= 2), otro)
    ml_y_total('N2 b2b con viaje', f'{nom} en b2b con viaje (cualquier rival)', b2bv, otro)
    if lado == 'a':
        apuesta('N2 b2b con viaje', 'visitante b2b con viaje y cambio de huso ≥1 h, rival descansado · dinero rival',
                b2bv & (S.h_rest >= 2) & (S.tz_prev.abs() >= 1), otro)
    apuesta('N2 b2b con viaje', f'{nom} b2b con viaje y portero suplente · dinero rival', b2bv & (S[f'{lado}_sup'] == 1) & (S[f'{otro}_rest'] >= 2), otro)
ml_y_total('N2 b2b con viaje', 'los dos en b2b', (S.h_rest == 1) & (S.a_rest == 1), 'h')
# N3 huso horario (visitante)
for u in (2, 3):
    ml_y_total('N3 huso', f'visitante viaja ≥{u} h al ESTE', S.tz_d >= u, 'h')
    ml_y_total('N3 huso', f'visitante viaja ≥{u} h al OESTE', S.tz_d <= -u, 'h')
    apuesta('N3 huso', f'visitante cambia ≥{u} h desde su último partido (≤2 d) · dinero local', (S.tz_prev.abs() >= u) & (S.a_rest <= 2), 'h')
    apuesta('N3 huso', f'visitante ≥{u} h al este y b2b · dinero local', (S.tz_d >= u) & (S.a_rest == 1), 'h')
# N4 altitud
COL = S.h == 'COL'
ml_y_total('N4 altitud', 'en Denver (visitante)', COL, 'h')
ml_y_total('N4 altitud', 'en Denver, visitante en b2b', COL & (S.a_rest == 1), 'h')
apuesta('N4 altitud', 'en Denver, visitante viene del nivel del mar (≤1,5 d) · dinero local', COL & (S.a_rest <= 2) & S.a_sede_prev.map(lambda x: EQ.get(x, (0, 0, 0, 0))[3] < 300), 'h')
ml_y_total('N4 altitud', 'altitud ≥1000 m (COL, CGY, UTA)', S.elev >= 1000, 'h')
apuesta('N4 altitud', 'en Denver, local no favorito · dinero local', COL & (S.ph < 0.5), 'h')
apuesta('N4 altitud', 'Colorado de visitante a nivel del mar tras jugar en casa (≤1 d) · dinero local', (S.a == 'COL') & (S.a_rest == 1) & (S.a_sede_prev == 'COL'), 'h')
# N5 hielo de clima cálido
for nm, mk in (('cálido estricto', S.calido), ('cálido amplio', S.calido2)):
    for meses, mm in (('todo el año', True), ('oct + abr-jun', S.mes.isin([10, 4, 5, 6])), ('dic-feb', S.mes.isin([12, 1, 2]))):
        apuesta('N5 hielo cálido', f'{nm} · {meses} · más', mk & mm, 'o')
        apuesta('N5 hielo cálido', f'{nm} · {meses} · menos', mk & mm, 'u')
    apuesta('N5 hielo cálido', f'{nm} · visitante de clima frío · dinero local', mk & ~S.a.map(lambda x: x in AMPLIO), 'h')
    apuesta('N5 hielo cálido', f'{nm} · playoffs abr-jun · menos', mk & S.mes.isin([5, 6]), 'u')

D = M.informe(R, 'NHL físico (cierre SBR)')
with pd.option_context('display.width', 250, 'display.max_rows', 400, 'display.float_format', '{:.3f}'.format):
    print('\nTodas las variantes:')
    print(D[['familia', 'variante', 'n', 'roi', 'n_e', 'roi_e', 'n_l', 'roi_l', 'n_c', 'roi_c', 'z_c', 'pasa', 'aprueba']].to_string(index=False))
D.to_csv(os.path.join(AQUI, 'nhl_variantes.csv'), index=False)
ev = D[D.n_e >= 30]
print(f'\nRESUMEN NHL: {len(D)} variantes ({len(ev)} evaluables) · pasan {int(D.pasa.sum())} (azar ~{len(ev) * 0.0256:.1f}) · '
      f'aprueban {int(D.aprueba.sum())} (azar ~{len(ev) * M.P_AZAR:.2f})')
S.to_pickle(os.path.join(os.environ.get('TMPDIR', '/tmp'), 'nhl_sbr_features.pkl'))

# ------------------------------------------------------------------ ¿existe el efecto físico? (sin precio: resultado frente a lo que esperaba el cierre)
print('\nEFECTO FÍSICO frente al cierre (toda la muestra): goles − total de cierre, y victorias − prob. implícita (sin margen) del equipo afectado')
tt = S.pl + S.pv - S.to_c
pa = 1 - S.ph
CASOS = [('todos', pd.Series(True, index=S.index), 'h'),
         ('suplente local (rival con nº1)', (S.h_sup == 1) & (S.a_sup == 0), 'h'), ('suplente visitante (rival con nº1)', (S.a_sup == 1) & (S.h_sup == 0), 'a'),
         ('visitante b2b con viaje, local descansado', (S.a_rest == 1) & (S.a_viaje == 1) & (S.h_rest >= 2), 'a'),
         ('local b2b con viaje, visitante descansado', (S.h_rest == 1) & (S.h_viaje == 1) & (S.a_rest >= 2), 'h'),
         ('visitante ≥2 h al este', S.tz_d >= 2, 'a'), ('visitante ≥2 h al oeste', S.tz_d <= -2, 'a'),
         ('en Denver (visitante)', S.h == 'COL', 'a'), ('en Denver, visitante b2b', (S.h == 'COL') & (S.a_rest == 1), 'a'),
         ('pabellón cálido (estricto)', S.calido, 'h'), ('pabellón cálido oct+abr-jun', S.calido & S.mes.isin([10, 4, 5, 6]), 'h')]
for nom, m, lado in CASOS:
    m = m.fillna(False).astype(bool)
    g = S.gana_h[m] if lado == 'h' else 1 - S.gana_h[m]
    p = S.ph[m] if lado == 'h' else pa[m]
    print(f'  {nom:45s} n {int(m.sum()):5d} · goles−línea {tt[m].mean():+.3f} · victorias−implícita ({ "local" if lado == "h" else "visitante"}) {float((g - p).mean()):+.3f}')
