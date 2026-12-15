"""Fútbol: ventajas estructurales «tipo viento NFL» (factores conocidos antes del partido) a la cuota de CIERRE.

Uso: python3 -I estructural.py <biblioteca_datos/futbol> <carpeta_datos_release> <salida.txt>

Datos
- football-data.co.uk (biblioteca del repo): 22 divisiones europeas 2005-2026 + ligas extra (Rusia, Brasil, MLS…, solo 1X2 de cierre).
- ESPN (API pública, release futbol-estructural): calendario UEFA (Champions, Europa, Conference y previas) 2005-2026 con sede.
- transfermarkt-datasets (tabla pública games.csv): copas nacionales, UEFA y entrenador de cada equipo en cada partido (2012-2026).
- Selecciones (martj42, CC0, biblioteca del repo): fechas de parones internacionales.

Precio ejecutable (CIERRE): Pinnacle de cierre si existe, si no Bet365 de cierre (nunca medias ni máximos).
  1X2: PSC* (desde 2012-13) → B365C* (desde 2019-20). Más/menos 2,5 y hándicap asiático: PC* → B365C* (desde 2019-20).
  La apertura (PS*/B365*, viernes) se muestra solo como información.
Método (el del repo): cada variante ordena sus apuestas por fecha; ENTRENO 50 % → ELEGIR 25 % (z > 1 en ambos, n ≥ 30)
→ CIEGO 25 % (ROI > 0, z > 1,65, n ≥ 80). Azar: N × 0,159² pasan entreno+elegir; N × 0,159² × 0,05 aprueban.
Nada se ajusta mirando el CIEGO. Todos los rasgos usan solo información anterior al partido.
"""
import datetime as dt
import gzip
import json
import math
import os
import sys
from collections import defaultdict

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geo  # noqa: E402

BIB, DAT, SAL = sys.argv[1], sys.argv[2], sys.argv[3]
OUT = open(SAL, 'w')


def P(*a):
    s = ' '.join(str(x) for x in a)
    print(s, flush=True)
    OUT.write(s + '\n')


# ───────────────────────── 1. Partidos y precios ─────────────────────────
E = pd.read_parquet(f'{BIB}/fd_europa_2005_2027.parquet')
E = E.rename(columns={'Div': 'div', 'Season': 'season', 'Date': 'date', 'Time': 'time', 'HomeTeam': 'home',
                      'AwayTeam': 'away', 'FTHG': 'hg', 'FTAG': 'ag'})
X = pd.read_parquet(f'{BIB}/fd_ligas_extra.parquet')
X = X.drop_duplicates(['Country', 'Date', 'Home', 'Away'])
X = X.rename(columns={'Season': 'season', 'Date': 'date', 'Time': 'time', 'Home': 'home', 'Away': 'away', 'HG': 'hg', 'AG': 'ag'})
X['div'] = 'X_' + X['Country']
M = pd.concat([E, X], ignore_index=True, sort=False)
M = M[M.hg.notna() & M.ag.notna() & M.home.notna()].copy()
M['date'] = pd.to_datetime(M['date']).dt.normalize()
M['season'] = M['season'].astype(str)
M = M.sort_values(['date', 'div', 'home']).reset_index(drop=True)
M['mid'] = np.arange(len(M))
M['hg'] = M.hg.astype(int); M['ag'] = M.ag.astype(int)


def col(c):
    return M[c].astype(float) if c in M.columns else pd.Series(np.nan, index=M.index)


def ok(o):
    return o.where((o > 1.01) & (o < 60))


def par(pref_a, pref_b, sufs):
    """Toma el juego completo de cuotas de la casa A si están todas; si no, el de B."""
    a = [ok(col(pref_a + s)) for s in sufs]
    b = [ok(col(pref_b + s)) for s in sufs]
    ta = np.logical_and.reduce([x.notna() for x in a])
    return [x.where(ta, y) for x, y in zip(a, b)]


cH, cD, cA = par('PSC', 'B365C', ['H', 'D', 'A'])
oH, oD, oA = par('PS', 'B365', ['H', 'D', 'A'])
cO, cU = par('PC', 'B365C', ['>2.5', '<2.5'])
oO, oU = par('P', 'B365', ['>2.5', '<2.5'])
cAHH, cAHA = par('PCAH', 'B365CAH', ['H', 'A'])
oAHH, oAHA = par('PAH', 'B365AH', ['H', 'A'])
lc, lo = col('AHCh'), col('AHh')
res = np.sign(M.hg - M.ag)
tot = M.hg + M.ag


def win(o, cond):
    return np.where(o.isna(), np.nan, np.where(cond, o - 1, -1.0))


def ah(line, marg, o):
    line = np.asarray(line, float); marg = np.asarray(marg, float); o = np.asarray(o, float)

    def half(h):
        m = marg + h
        return np.where(m > 0, o - 1, np.where(m == 0, 0.0, -1.0))
    q = np.isclose((line * 4) % 2, 1)
    r = np.where(q, (half(line - 0.25) + half(line + 0.25)) / 2, half(line))
    return np.where(np.isnan(o) | np.isnan(line), np.nan, r)


bH, bD, bA, bO, bU, bAHH, bAHA = [ok(col(c)) for c in ('B365CH', 'B365CD', 'B365CA', 'B365C>2.5', 'B365C<2.5', 'B365CAHH', 'B365CAHA')]
for k, (h, d, a, o_, u_, ahh, aha, ln) in {'c': (cH, cD, cA, cO, cU, cAHH, cAHA, lc),
                                           'o': (oH, oD, oA, oO, oU, oAHH, oAHA, lo),
                                           'b': (bH, bD, bA, bO, bU, bAHH, bAHA, lc)}.items():
    M[f'{k}pH'] = win(h, res > 0); M[f'{k}pD'] = win(d, res == 0); M[f'{k}pA'] = win(a, res < 0)
    M[f'{k}pO'] = win(o_, tot > 2.5); M[f'{k}pU'] = win(u_, tot < 2.5)
    M[f'{k}pAHH'] = ah(ln, M.hg - M.ag, ahh); M[f'{k}pAHA'] = ah(-ln, M.ag - M.hg, aha)
M['oddH'], M['oddA'] = cH, cA
P(f'Partidos: {len(M)} ({M.date.min().date()} → {M.date.max().date()}), divisiones {M["div"].nunique()}')
P(f'  con 1X2 de cierre: {M.cpH.notna().sum()} · más/menos de cierre: {M.cpO.notna().sum()} · AH de cierre: {M.cpAHH.notna().sum()}')

# ───────────────────────── 2. Fuentes externas: transfermarkt y ESPN ─────────────────────────
TOP = {'GB1': 'E0', 'ES1': 'SP1', 'L1': 'D1', 'IT1': 'I1', 'FR1': 'F1', 'NL1': 'N1', 'PO1': 'P1', 'TR1': 'T1', 'BE1': 'B1',
       'SC1': 'SC0', 'GR1': 'G1', 'RU1': 'X_Russia', 'MLS1': 'X_USA', 'BRA1': 'X_Brazil', 'DK1': 'X_Denmark',
       'A1': 'X_Austria', 'C1': 'X_Switzerland', 'PL1': 'X_Poland', 'RO1': 'X_Romania', 'SE1': 'X_Sweden',
       'NO1': 'X_Norway', 'JAP1': 'X_Japan', 'MEX1': 'X_Mexico', 'ARG1': 'X_Argentina'}
UEFA_TM = {'CL', 'CLQ', 'EL', 'ELQ', 'UCOL', 'ECLQ'}


def emparejar(ext, idcol_h, idcol_a, fecha, gh, ga, divcol):
    """ids externos → nombre football-data, por coincidencia de (división, fecha ±1, marcador). Devuelve dict y calidad."""
    cnt = defaultdict(lambda: defaultdict(int)); tot_ = defaultdict(int)
    fd = M[['div', 'date', 'hg', 'ag', 'home', 'away']]
    for off in (0, -1, 1):
        e = ext[[divcol, fecha, gh, ga, idcol_h, idcol_a]].copy()
        e['date'] = e[fecha] + pd.Timedelta(days=off)
        j = e.merge(fd, left_on=[divcol, 'date', gh, ga], right_on=['div', 'date', 'hg', 'ag'])
        w = 3 if off == 0 else 1
        for a, b, c_, d_ in zip(j[idcol_h], j['home'], j[idcol_a], j['away']):
            cnt[a][b] += w; cnt[c_][d_] += w
    mapa = {}
    for k, v in cnt.items():
        best, n = max(v.items(), key=lambda x: x[1])
        s = sum(v.values())
        if n >= 15 and n / s >= 0.5:
            mapa[k] = best
    return mapa


# 2a. transfermarkt
TM = None
if os.path.exists(f'{DAT}/tm_games.csv.gz'):
    TM = pd.read_csv(f'{DAT}/tm_games.csv.gz', parse_dates=['date'])
    TM = TM[TM.home_club_goals.notna()].copy()
    TM['gh'] = TM.home_club_goals.astype(int); TM['ga'] = TM.away_club_goals.astype(int)
    lig = TM[TM.competition_id.isin(TOP)].copy(); lig['div'] = lig.competition_id.map(TOP)
    mapa_tm = emparejar(lig, 'home_club_id', 'away_club_id', 'date', 'gh', 'ga', 'div')
    TM['h_fd'] = TM.home_club_id.map(mapa_tm); TM['a_fd'] = TM.away_club_id.map(mapa_tm)
    # control del cruce: en partidos de liga, el par (local, visitante) debe existir en football-data ese día (±1)
    ll = TM[TM.competition_id.isin(TOP) & TM.h_fd.notna() & TM.a_fd.notna()]
    claves = set(zip(M.home, M.away, M.date))
    okk = sum(any((h, a, d + pd.Timedelta(days=o)) in claves for o in (0, -1, 1)) for h, a, d in zip(ll.h_fd, ll.a_fd, ll.date))
    P(f'transfermarkt: {len(TM)} partidos; {len(mapa_tm)} clubes emparejados; control liga: {okk}/{len(ll)} '
      f'({100 * okk / max(1, len(ll)):.1f} %) pares local-visitante encontrados en football-data')

# 2b. ESPN UEFA (y ligas para emparejar)
ES = None
FES = [f'{DAT}/{x}' for x in sorted(os.listdir(DAT)) if x.startswith('espn_') and x.endswith('.jsonl.gz')
       and os.path.getsize(f'{DAT}/{x}') > 1000]
if FES:
    filas = []
    for fn in FES:
        with gzip.open(fn, 'rt') as f:
            for ln in f:
                r = json.loads(ln)
                try:
                    gh_, ga_ = int(r['h']['g']), int(r['a']['g'])
                except (TypeError, ValueError):
                    gh_ = ga_ = None
                filas.append({'slug': r['slug'], 'fecha_utc': r['fecha'], 'hid': r['h']['id'], 'aid': r['a']['id'],
                              'hnom': r['h']['nom'], 'anom': r['a']['nom'], 'gh': gh_, 'ga': ga_, 'fin': r.get('fin'),
                              'pais': r.get('pais'), 'ciudad': r.get('ciudad'), 'hgana': r['h'].get('gana'), 'agana': r['a'].get('gana'),
                              'notas': ' | '.join(r.get('notas') or [])})
    ES = pd.DataFrame(filas).drop_duplicates(['slug', 'fecha_utc', 'hid', 'aid'])
    ES['ts'] = pd.to_datetime(ES.fecha_utc, utc=True, errors='coerce')
    ES['date'] = ES.ts.dt.tz_convert('Europe/London').dt.tz_localize(None).dt.normalize()
    SLUG_DIV = {'eng.1': 'E0', 'eng.2': 'E1', 'eng.3': 'E2', 'eng.4': 'E3', 'eng.5': 'EC', 'sco.1': 'SC0', 'sco.2': 'SC1',
                'sco.3': 'SC2', 'sco.4': 'SC3', 'esp.1': 'SP1', 'esp.2': 'SP2', 'ger.1': 'D1', 'ger.2': 'D2', 'ita.1': 'I1',
                'ita.2': 'I2', 'fra.1': 'F1', 'fra.2': 'F2', 'ned.1': 'N1', 'bel.1': 'B1', 'por.1': 'P1', 'tur.1': 'T1',
                'gre.1': 'G1', 'rus.1': 'X_Russia', 'bra.1': 'X_Brazil', 'usa.1': 'X_USA'}
    el = ES[ES.slug.isin(SLUG_DIV) & ES.gh.notna()].copy(); el['div'] = el.slug.map(SLUG_DIV)
    el['gh'] = el.gh.astype(int); el['ga'] = el.ga.astype(int)
    mapa_es = emparejar(el, 'hid', 'aid', 'date', 'gh', 'ga', 'div')
    ES['h_fd'] = ES.hid.map(mapa_es); ES['a_fd'] = ES.aid.map(mapa_es)
    ll = ES[ES.slug.isin(SLUG_DIV) & ES.h_fd.notna() & ES.a_fd.notna() & (ES.fin == True)]  # noqa: E712
    ll = ll[~ll.slug.isin(['rus.1', 'bra.1', 'usa.1']) | (ll.date >= '2012-07-01')]  # football-data extra empieza en 2012
    claves = set(zip(M.home, M.away, M.date))
    okk = sum(any((h, a, d + pd.Timedelta(days=o)) in claves for o in (0, -1, 1)) for h, a, d in zip(ll.h_fd, ll.a_fd, ll.date))
    P(f'ESPN: {len(ES)} partidos ({", ".join(f"{k} {v}" for k, v in ES.slug.value_counts().items() if k.startswith("uefa"))}); '
      f'{len(mapa_es)} equipos emparejados; control liga: {okk}/{len(ll)} ({100 * okk / max(1, len(ll)):.1f} %)')

# ───────────────────────── 3. Calendario completo de cada equipo ─────────────────────────
# filas: equipo fd, fecha, competición ('liga', 'uefa', 'copa'), local, sede país, rival fd
cal = []
for h, a, d, dv in zip(M.home, M.away, M.date, M['div']):
    cal.append((h, d, 'liga', True, None)); cal.append((a, d, 'liga', False, None))
uefa_src = defaultdict(set)
if ES is not None:
    u = ES[ES.slug.str.startswith('uefa') & (ES.fin != False)]  # noqa: E712
    for h, a, d, pais in zip(u.h_fd, u.a_fd, u.date, u.pais):
        if isinstance(h, str):
            cal.append((h, d, 'uefa', True, pais)); uefa_src['espn'].add((h, d))
        if isinstance(a, str):
            cal.append((a, d, 'uefa', False, pais)); uefa_src['espn'].add((a, d))
if TM is not None:
    # país del club local (para la distancia de los viajes UEFA): liga doméstica del club en clubs.csv
    PAIS_COMP = {'GB1': 'England', 'ES1': 'Spain', 'L1': 'Germany', 'IT1': 'Italy', 'FR1': 'France', 'NL1': 'Netherlands',
                 'PO1': 'Portugal', 'TR1': 'Turkey', 'BE1': 'Belgium', 'SC1': 'Scotland', 'GR1': 'Greece', 'RU1': 'Russia',
                 'UKR1': 'Ukraine', 'DK1': 'Denmark', 'A1': 'Austria', 'C1': 'Switzerland', 'PL1': 'Poland', 'RO1': 'Romania',
                 'SE1': 'Sweden', 'NO1': 'Norway', 'SER1': 'Serbia', 'TS1': 'Czech Republic', 'KR1': 'Croatia'}
    pais_club = {}
    if os.path.exists(f'{DAT}/tm_clubs.csv.gz'):
        cb = pd.read_csv(f'{DAT}/tm_clubs.csv.gz')
        pais_club = {i: PAIS_COMP.get(c) for i, c in zip(cb.club_id, cb.domestic_competition_id)}
    t = TM[~TM.competition_id.isin(TOP)]
    for h, a, d, c, hid in zip(t.h_fd, t.a_fd, t.date, t.competition_id, t.home_club_id):
        tipo = 'uefa' if c in UEFA_TM else 'copa'
        for eq, loc in ((h, True), (a, False)):
            if isinstance(eq, str):
                if tipo == 'uefa' and any((eq, d + pd.Timedelta(days=o)) in uefa_src['espn'] for o in (0, -1, 1)):
                    continue  # ya está por ESPN
                cal.append((eq, d, tipo, loc, pais_club.get(hid) if tipo == 'uefa' else None))
ESPN_COPAS = ['eng.fa', 'eng.league_cup', 'esp.copa_del_rey', 'ger.dfb_pokal', 'ita.coppa_italia', 'fra.coupe_de_france',
              'fra.coupe_de_la_ligue', 'ned.cup', 'por.taca.portugal', 'sco.tennents', 'sco.cis', 'bra.copa_do_brazil']
ECOP = None
if ES is not None:
    ECOP = ES[ES.slug.isin(ESPN_COPAS) & (ES.fin == True)]  # noqa: E712
    for h, a, d in zip(ECOP.h_fd, ECOP.a_fd, ECOP.date):
        for eq, loc in ((h, True), (a, False)):
            if isinstance(eq, str):
                cal.append((eq, d, 'copa', loc, None))
C = pd.DataFrame(cal, columns=['team', 'date', 'comp', 'local', 'pais']).drop_duplicates(['team', 'date', 'comp'])
C = C.sort_values(['team', 'date', 'comp']).reset_index(drop=True)
# el mismo partido de copa/UEFA puede venir de dos fuentes con un día de diferencia (hora UTC): se queda uno
dup = (C.team == C.team.shift(1)) & (C.comp == C.comp.shift(1)) & (C.comp != 'liga') & ((C.date - C.date.shift(1)).dt.days <= 1)
C = C[~dup].reset_index(drop=True)
P(f'Calendario: {len(C)} filas equipo-partido; UEFA {int((C.comp == "uefa").sum())} · copas {int((C.comp == "copa").sum())}')

# ───────────────────────── 4. Tabla larga (una fila por equipo y partido) ─────────────────────────
base = ['mid', 'date', 'div', 'season', 'time']
Lh = M[base].copy(); La = M[base].copy()
Lh['team'], Lh['opp'], Lh['local'] = M.home, M.away, True
La['team'], La['opp'], La['local'] = M.away, M.home, False
for k in 'cob':
    Lh[f'{k}_gana'], Lh[f'{k}_pierde'], Lh[f'{k}_ah'], Lh[f'{k}_ahc'] = M[f'{k}pH'], M[f'{k}pA'], M[f'{k}pAHH'], M[f'{k}pAHA']
    La[f'{k}_gana'], La[f'{k}_pierde'], La[f'{k}_ah'], La[f'{k}_ahc'] = M[f'{k}pA'], M[f'{k}pH'], M[f'{k}pAHA'], M[f'{k}pAHH']
    for L_ in (Lh, La):
        L_[f'{k}_empate'], L_[f'{k}_mas'], L_[f'{k}_menos'] = M[f'{k}pD'], M[f'{k}pO'], M[f'{k}pU']
Lh['odd'], Lh['oddopp'] = M.oddH, M.oddA
La['odd'], La['oddopp'] = M.oddA, M.oddH
L = pd.concat([Lh, La], ignore_index=True)
L['fav'] = L.odd < L.oddopp
L = L.sort_values(['date', 'mid', 'local']).reset_index(drop=True)

# 4a. descanso y UEFA (desde el calendario completo)
C['prev_date'] = C.groupby('team').date.shift(1)
C['prev_comp'] = C.groupby('team').comp.shift(1)
C['prev_local'] = C.groupby('team').local.shift(1)
C['prev_pais'] = C.groupby('team').pais.shift(1)
C['next_date'] = C.groupby('team').date.shift(-1)
C['next_comp'] = C.groupby('team').comp.shift(-1)
cl = C[C.comp == 'liga'][['team', 'date', 'prev_date', 'prev_comp', 'prev_local', 'prev_pais', 'next_date', 'next_comp']]
L = L.merge(cl, on=['team', 'date'], how='left')
L['rest'] = (L.date - L.prev_date).dt.days
L['dias_sig'] = (L.next_date - L.date).dt.days
o = L[['mid', 'team', 'rest', 'prev_comp']].rename(columns={'team': 'opp', 'rest': 'rest_opp', 'prev_comp': 'prev_comp_opp'})
L = L.merge(o, on=['mid', 'opp'], how='left')
L['tiene_cal'] = L.team.isin(set(C[C.comp != 'liga'].team))  # equipo con partidos de copa/UEFA en las fuentes
L['opp_cal'] = L.opp.isin(set(C[C.comp != 'liga'].team))
eu_ok = L.date >= (pd.Timestamp('2005-07-01') if ES is not None else pd.Timestamp('2012-07-01'))
L['euro_antes'] = eu_ok & (L.prev_comp == 'uefa') & L.rest.between(2, 4)
L['euro_antes_opp'] = eu_ok & (L.prev_comp_opp == 'uefa')
L['euro_despues'] = eu_ok & (L.next_comp == 'uefa') & L.dias_sig.between(2, 4)


def dist_pais(div, pais):
    a = geo.PAIS.get(geo.DIV_PAIS.get(div, ''), None); b = geo.PAIS.get(pais or '', None)
    return geo.km(a, b) if a and b else np.nan


L['euro_km'] = [dist_pais(d, p) if e and loc is False else np.nan
                for d, p, e, loc in zip(L['div'], L.prev_pais, L.euro_antes, L.prev_local)]

# 4b. parón de selecciones (fechas con ≥8 partidos de selecciones europeas, salvo junio-julio)
I = pd.read_parquet(f'{BIB}/internacional_resultados.parquet')
I['date'] = pd.to_datetime(I.date)
EUR = set(geo.PAIS) - {'England', 'Scotland', 'Wales', 'Northern Ireland'} | {'England', 'Scotland', 'Wales', 'Northern Ireland'}
ie = I[I.home_team.isin(EUR) & ~I.date.dt.month.isin([6, 7]) & (I.date >= '2005-07-01')]
dd = ie.groupby('date').size(); dd = sorted(dd[dd >= 8].index)
ventanas = []
for d in dd:
    if ventanas and (d - ventanas[-1][1]).days <= 4:
        ventanas[-1][1] = d
    else:
        ventanas.append([d, d])
fin_v = pd.Series([v[1] for v in ventanas])
ini_v = pd.Series([v[0] for v in ventanas])
idx = np.searchsorted(fin_v.values, L.date.values) - 1
L['tras_paron'] = False
okv = idx >= 0
fv = pd.Series(pd.NaT, index=L.index); iv = pd.Series(pd.NaT, index=L.index)
fv[okv] = fin_v.values[idx[okv]]; iv[okv] = ini_v.values[idx[okv]]
L['tras_paron'] = okv & ((L.date - fv).dt.days.between(1, 8)) & (L.prev_date < iv) & L['div'].isin(geo.DIV_PAIS)
P(f'Parones internacionales detectados: {len(ventanas)} (p. ej. {[str(v[0].date()) for v in ventanas[-4:]]})')

# 4c. recién ascendidos
NIVEL = {'E0': ('E', 1), 'E1': ('E', 2), 'E2': ('E', 3), 'E3': ('E', 4), 'EC': ('E', 5), 'SC0': ('S', 1), 'SC1': ('S', 2),
         'SC2': ('S', 3), 'SC3': ('S', 4), 'SP1': ('ES', 1), 'SP2': ('ES', 2), 'D1': ('D', 1), 'D2': ('D', 2), 'I1': ('I', 1),
         'I2': ('I', 2), 'F1': ('F', 1), 'F2': ('F', 2)}
eqs = M[M['div'].isin(NIVEL) | M['div'].isin(['N1', 'B1', 'P1', 'T1', 'G1'])].groupby(['div', 'season']).apply(lambda g: set(g.home) | set(g.away)).to_dict()
temps = sorted(set(E.season.astype(str)))
asc = set()
for (dv, s), st in eqs.items():
    if s == temps[0]:
        continue
    sp = temps[temps.index(s) - 1]
    if (dv, sp) not in eqs:
        continue
    nuevos = st - eqs[(dv, sp)]
    if dv in NIVEL:
        p_, n_ = NIVEL[dv]
        inf = [k for k, v in NIVEL.items() if v == (p_, n_ + 1)]
        if inf and (inf[0], sp) in eqs:
            nuevos &= eqs[(inf[0], sp)]
        elif n_ == 5:
            pass
    for t_ in nuevos:
        asc.add((dv, s, t_))
L['n_liga'] = L.groupby(['div', 'season', 'team']).cumcount() + 1
L['ascendido'] = [(d, s, t_) in asc for d, s, t_ in zip(L['div'], L.season, L.team)]
L['ascendido_opp'] = [(d, s, t_) in asc for d, s, t_ in zip(L['div'], L.season, L.opp)]

# 4d. motivación de final de temporada (tabla reconstruida con partidos anteriores al día)
U_ = {'E0': 7, 'E1': 6, 'E2': 6, 'E3': 7, 'EC': 7, 'SC1': 4, 'SC2': 4, 'SC3': 4, 'SP1': 7, 'SP2': 6, 'D1': 7, 'D2': 3,
      'I1': 7, 'I2': 8, 'F1': 5, 'F2': 5, 'N1': 8, 'P1': 5, 'T1': 4}
R_ = {'E0': 3, 'E1': 3, 'E2': 4, 'E3': 2, 'EC': 4, 'SC1': 1, 'SC2': 1, 'SC3': 1, 'SP1': 3, 'SP2': 4, 'D1': 3, 'D2': 3,
      'I1': 3, 'I2': 4, 'F1': 3, 'F2': 3, 'N1': 3, 'P1': 3, 'T1': 3}
estado = {}
for (dv, s), g in M[M['div'].isin(U_)].groupby(['div', 'season']):
    if s == temps[-1]:
        continue
    eq_ = sorted(set(g.home) | set(g.away)); N = len(eq_)
    total = pd.concat([g.home, g.away]).value_counts().to_dict()
    pts = dict.fromkeys(eq_, 0); jug = dict.fromkeys(eq_, 0)
    for d, gd in g.groupby('date'):
        mx = {t_: pts[t_] + 3 * (total[t_] - jug[t_]) for t_ in eq_}
        for t_ in set(gd.home) | set(gd.away):
            p_, m_ = pts[t_], mx[t_]; r = total[t_] - jug[t_]
            otros = [o_ for o_ in eq_ if o_ != t_]
            mas_que_mi_max = sum(pts[o_] > m_ for o_ in otros)
            pueden_pasarme = sum(mx[o_] >= p_ for o_ in otros)
            seguro_abajo = sum(mx[o_] < p_ for o_ in otros)
            arriba_alc = mas_que_mi_max < U_[dv]; arriba_seg = pueden_pasarme < U_[dv]
            tit_alc = mas_que_mi_max == 0; tit_seg = pueden_pasarme == 0
            salvado = seguro_abajo >= R_[dv]; descendido = mas_que_mi_max >= N - R_[dv]
            lucha_arr = (arriba_alc and not arriba_seg) or (tit_alc and not tit_seg)
            lucha_abj = (not salvado) and (not descendido)
            estado[(dv, s, d, t_)] = (r, lucha_arr, lucha_abj)
        for h, a, x, y in zip(gd.home, gd.away, gd.hg, gd.ag):
            jug[h] += 1; jug[a] += 1
            pts[h] += 3 if x > y else (1 if x == y else 0); pts[a] += 3 if y > x else (1 if x == y else 0)
st = [estado.get((d, s, dt_, t_), (np.nan, None, None)) for d, s, dt_, t_ in zip(L['div'], L.season, L.date, L.team)]
L['quedan'] = [x[0] for x in st]
L['lucha_arr'] = [x[1] for x in st]; L['lucha_abj'] = [x[2] for x in st]
L['nada'] = (L.lucha_arr == False) & (L.lucha_abj == False)  # noqa: E712
o = L[['mid', 'team', 'nada', 'lucha_arr', 'lucha_abj']].rename(columns={'team': 'opp', 'nada': 'nada_opp',
                                                                        'lucha_arr': 'arr_opp', 'lucha_abj': 'abj_opp'})
L = L.merge(o, on=['mid', 'opp'], how='left')

# 4e. entrenador (transfermarkt): partidos (todas las competiciones) desde el cambio
L['n_entr'] = np.nan
if TM is not None:
    ent = []
    for c_eq, c_ent in (('h_fd', 'home_club_manager_name'), ('a_fd', 'away_club_manager_name')):
        e = TM[[c_eq, c_ent, 'date']].dropna(); e.columns = ['team', 'entr', 'date']; ent.append(e)
    ent = pd.concat(ent).drop_duplicates(['team', 'date']).sort_values(['team', 'date'])
    ent['cambio'] = ent.entr != ent.groupby('team').entr.shift(1)
    ent['primero'] = ~ent.duplicated('team')
    ent['bloque'] = ent.groupby('team').cambio.cumsum()
    ent['k'] = ent.groupby(['team', 'bloque']).cumcount() + 1
    ent.loc[ent.groupby(['team', 'bloque']).primero.transform('max'), 'k'] = 999  # entrenador inicial: sin cambio visto
    # cambios a mitad de temporada (no en verano): el partido previo fue hace < 45 días
    ent['gap'] = (ent.date - ent.groupby('team').date.shift(1)).dt.days
    ent.loc[ent.groupby(['team', 'bloque']).gap.transform('first') > 45, 'k'] = 999
    L = L.merge(ent[['team', 'date', 'k']].rename(columns={'k': 'n_entr_'}), on=['team', 'date'], how='left')
    L['n_entr'] = L.n_entr_
    o = L[['mid', 'team', 'n_entr']].rename(columns={'team': 'opp', 'n_entr': 'n_entr_opp'})
    L = L.merge(o, on=['mid', 'opp'], how='left')
    P(f'Entrenadores: {int((ent.k == 1).sum())} cambios a mitad de temporada detectados')

# 4f. eliminación copera/UEFA (transfermarkt): último partido del equipo en esa competición y temporada
L['dias_elim_copa'] = np.nan; L['dias_elim_uefa'] = np.nan
if TM is not None:
    t = TM[~TM.competition_id.isin(TOP) & (TM.competition_type != 'national_team_competition')]
    t = t[~t.competition_id.isin(['GBCS', 'SUC', 'SCI', 'DFL', 'FRCH', 'NLSC', 'POSU', 'RUSS', 'BESC', 'USC', 'KLUB', 'CGB'])]
    filas = []
    for c_eq, gf, gc in (('h_fd', 'gh', 'ga'), ('a_fd', 'ga', 'gh')):
        e = t[[c_eq, 'date', 'competition_id', 'season', 'round', gf, gc]].dropna(subset=[c_eq])
        e.columns = ['team', 'date', 'comp', 'season', 'round', 'gf', 'gc']; filas.append(e)
    if ECOP is not None:  # copas que solo trae ESPN (Copa de la Liga inglesa, Coupe de France, Copa do Brasil…)
        for c_eq in ('h_fd', 'a_fd'):
            x = ECOP[[c_eq, 'date', 'slug']].dropna(subset=[c_eq]).copy()
            x.columns = ['team', 'date', 'comp']
            x['season'] = np.where((x.date.dt.month >= 7) | (x.comp == 'bra.copa_do_brazil'), x.date.dt.year, x.date.dt.year - 1)
            filas.append(x)
    e = pd.concat(filas).sort_values('date')
    ult = e.groupby(['team', 'comp', 'season']).tail(1)
    finmax = e.groupby(['comp', 'season']).date.max()
    ult = ult[ult.date.values < finmax.loc[list(zip(ult.comp, ult.season))].values]  # no la final (ni el campeón)
    ult = ult[ult.date < e.date.max() - pd.Timedelta(days=30)]
    ult['tipo'] = np.where(ult.comp.isin(UEFA_TM), 'uefa', 'copa')
    for tipo in ('copa', 'uefa'):
        u = ult[ult.tipo == tipo][['team', 'date']].rename(columns={'date': 'd_elim'}).sort_values('d_elim')
        Ls = L[['team', 'date']].reset_index().sort_values('date')
        j = pd.merge_asof(Ls, u, left_on='date', right_on='d_elim', by='team', direction='backward')
        j = j.set_index('index').sort_index()
        dias = (j.date - j.d_elim).dt.days
        # solo el primer partido de liga tras la eliminación
        L[f'dias_elim_{tipo}'] = np.where((dias >= 1) & (dias <= 8) & (L.prev_date <= j.d_elim), dias, np.nan)
    P(f'Eliminaciones: {int((ult.tipo == "copa").sum())} coperas, {int((ult.tipo == "uefa").sum())} UEFA')

# 4g. viaje y huso (Rusia, Turquía, Brasil, MLS)
L['viaje_km'] = np.nan; L['huso'] = np.nan
for dv, tab in geo.EQUIPOS.items():
    m = (L['div'] == dv) & (~L.local)
    a = [tab.get(t_) for t_ in L.loc[m, 'team']]; h = [tab.get(t_) for t_ in L.loc[m, 'opp']]
    L.loc[m, 'viaje_km'] = [geo.km(x, y) if x and y else np.nan for x, y in zip(a, h)]
    L.loc[m, 'huso'] = [(y[2] - x[2]) if x and y else np.nan for x, y in zip(a, h)]  # >0: viaja al este
L['viaje_km_local'] = L.groupby('mid').viaje_km.transform('max')
falt = {dv: sorted(set(M[M['div'] == dv].home) - set(tab)) for dv, tab in geo.EQUIPOS.items()}
P('Equipos sin coordenadas:', {k: v for k, v in falt.items() if v})

# 4h. Ramadán
dts = L.date.dt.date
L['ramadan'] = [geo.en_ramadan(d) for d in dts]
L['musulman'] = L.team.isin(geo.RUS_MUSULMAN)


# 4i. hora local de inicio (football-data da hora del Reino Unido)
def uk_utc(d):
    y = d.year
    a = max(dt.date(y, 3, k) for k in range(25, 32) if dt.date(y, 3, k).weekday() == 6)
    b = max(dt.date(y, 10, k) for k in range(25, 32) if dt.date(y, 10, k).weekday() == 6)
    return 1 if a <= d < b else 0


def us_dst(d):
    y = d.year
    a = [dt.date(y, 3, k) for k in range(1, 15) if dt.date(y, 3, k).weekday() == 6][1]
    b = [dt.date(y, 11, k) for k in range(1, 8) if dt.date(y, 11, k).weekday() == 6][0]
    return 1 if a <= d < b else 0


hora = []
for d, tm_, dv, hm in zip(dts, L.time, L['div'], np.where(L.local, L.team, L.opp)):
    if not isinstance(tm_, str) or ':' not in tm_:
        hora.append(np.nan); continue
    hh, mm = tm_.split(':')[:2]
    h = int(hh) + int(mm) / 60
    utc = h - uk_utc(d)
    if dv in geo.DIV_OFFSET_UK:
        loc = h + geo.DIV_OFFSET_UK[dv]
    elif dv == 'T1':
        loc = utc + 3 if d >= dt.date(2016, 9, 7) else h + 2
    elif dv in geo.EQUIPOS and geo.EQUIPOS[dv].get(hm):
        z = geo.EQUIPOS[dv][hm][2] + (us_dst(d) if dv == 'X_USA' else 0)
        loc = utc + z
    else:
        loc = np.nan
    hora.append(loc % 24 if loc == loc else np.nan)
L['hora'] = hora
# antes de 2019-20 football-data no trae hora: se toma de ESPN (hora UTC → hora local del país)
TZ = {'E': 'Europe/London', 'S': 'Europe/London', 'SP': 'Europe/Madrid', 'D': 'Europe/Berlin', 'I': 'Europe/Rome',
      'F': 'Europe/Paris', 'N': 'Europe/Amsterdam', 'B': 'Europe/Brussels', 'P': 'Europe/Lisbon', 'T': 'Europe/Istanbul',
      'G': 'Europe/Athens'}
if ES is not None:
    el = ES[ES.slug.isin(SLUG_DIV) & ES.h_fd.notna() & ES.a_fd.notna() & ES.ts.notna()]
    k = {}
    for h, a, d, ts in zip(el.h_fd, el.a_fd, el.date, el.ts):
        for o_ in (0, -1, 1):
            k.setdefault((h, a, d + pd.Timedelta(days=o_)), ts)
    falta = L.hora.isna() & L['div'].isin(geo.DIV_PAIS) & (L['div'] != 'X_Russia')
    hm = np.where(L.local, L.team, L.opp); am = np.where(L.local, L.opp, L.team)
    nuevas = []
    for i in np.where(falta)[0]:
        ts = k.get((hm[i], am[i], L.date.iat[i]))
        if ts is None:
            continue
        dv = L['div'].iat[i]
        z = TZ.get(dv[:2] if dv.startswith('SP') else dv[0])
        lt = ts.tz_convert(z)
        nuevas.append((i, lt.hour + lt.minute / 60))
    for i, v in nuevas:
        L.iat[i, L.columns.get_loc('hora')] = v
    P(f'Hora tomada de ESPN para {len(nuevas) // 2} partidos sin hora en football-data')
P(f'Hora local disponible: {int(L.hora.notna().sum() / 2)} partidos')

# ───────────────────────── 5. Familias y variantes ─────────────────────────
APUESTAS_EQ = [('gana', 'a favor 1X2'), ('pierde', 'en contra 1X2'), ('empate', 'empate'),
               ('ah', 'a favor AH'), ('ahc', 'en contra AH')]
APUESTAS_P = [('mas', 'más 2,5'), ('menos', 'menos 2,5')]
VAR = []


def z_(x):
    x = np.asarray(x, float)
    if len(x) < 2 or x.std(ddof=1) == 0:
        return 0.0
    return x.mean() / x.std(ddof=1) * math.sqrt(len(x))


def stats(x):
    x = np.asarray(x, float)
    return (len(x), 100 * x.mean() if len(x) else float('nan'), z_(x))


def var(fam, nom, mask, apuestas=None, partido=True):
    """mask: filas (equipo foco) de L. Apuestas de equipo sobre el foco; de partido (más/menos) una vez por partido."""
    mask = mask.fillna(False).astype(bool)
    sel = L[mask]
    dobles = sel.mid.duplicated(keep=False)  # partidos donde ambos equipos cumplen: no hay foco claro
    for b, nb in (apuestas or APUESTAS_EQ) + (APUESTAS_P if partido else []):
        s = sel if b in ('mas', 'menos') else sel[~dobles]
        s = s.drop_duplicates('mid') if b in ('mas', 'menos') else s
        s = s[s[f'c_{b}'].notna()].sort_values(['date', 'mid'])
        x = s[f'c_{b}'].values; xo = s[f'o_{b}'].values; xb = s[f'b_{b}'].values
        n = len(x); i1, i2 = int(n * 0.5), int(n * 0.75)
        if n < 40:  # mercado sin cuotas en esa liga/época (p. ej. AH y más/menos en Rusia, Brasil y MLS): no cuenta
            continue
        VAR.append({'fam': fam, 'var': f'{nom} → {nb}', 'n': n,
                    'tr': stats(x[:i1]), 'el': stats(x[i1:i2]), 'ci': stats(x[i2:]),
                    'ci_ap': stats(xo[i2:][~np.isnan(xo[i2:])]), 'ci_b': stats(xb[i2:][~np.isnan(xb[i2:])]), 'b': b,
                    'fechas': (s.date.iloc[i1].date() if n else None, s.date.iloc[i2].date() if n else None),
                    'idx': s.index[i2:], 'idx_all': s.index})


EUR_DIV = L['div'].isin(geo.DIV_PAIS)
# F1 acumulación: UEFA entre semana
f = '1 UEFA entre semana'
base_e = L.euro_antes & ~L.euro_antes_opp.fillna(False)
var(f, 'jugó UEFA 2-4 días antes (rival no)', base_e)
var(f, 'jugó UEFA 2-3 días antes (rival no)', base_e & (L.rest <= 3))
var(f, 'UEFA antes y es favorito', base_e & L.fav)
var(f, 'UEFA antes y juega fuera en liga', base_e & ~L.local)
var(f, 'UEFA fuera antes (viaje de vuelta)', base_e & (L.prev_local == False))  # noqa: E712
var(f, 'UEFA fuera a >2000 km (viaje largo)', base_e & (L.euro_km > 2000))
var(f, 'UEFA fuera a >2000 km y juega fuera en liga', base_e & (L.euro_km > 2000) & ~L.local)
var(f, 'tiene UEFA 2-4 días después (rotación)', L.euro_despues & ~L.euro_antes)
# F2 descanso
f = '2 Días de descanso'
r, ro = L.rest, L.rest_opp
cal_ok = L.tiene_cal | L.opp_cal | (L.date < '2012-07-01')
var(f, 'descanso ≤3 vs rival ≥6', (r <= 3) & (ro >= 6) & (L.date >= '2012-07-01'))
var(f, 'descanso ≤3 vs rival ≥5, rival favorito', (r <= 3) & (ro >= 5) & ~L.fav & (L.date >= '2012-07-01'))
var(f, 'descanso ≥3 días menos que el rival', (ro - r >= 3) & (L.date >= '2012-07-01'))
var(f, 'descanso ≥3 días menos, juega fuera', (ro - r >= 3) & ~L.local & (L.date >= '2012-07-01'))
var(f, 'descanso ≤2 días (cualquier rival)', (r <= 2) & (L.date >= '2012-07-01'))
var(f, 'descanso ≥10 días vs rival ≤4 (oxidado)', (r >= 10) & (ro <= 4) & ~L.tras_paron & (L.date >= '2012-07-01'))
# F3 parón de selecciones
f = '3 Vuelta de parón de selecciones'
var(f, 'tras parón, favorito', L.tras_paron & L.fav, partido=False)
var(f, 'tras parón, favorito claro (cuota <1,6)', L.tras_paron & (L.odd < 1.6), partido=False)
var(f, 'tras parón, favorito fuera', L.tras_paron & L.fav & ~L.local, partido=False)
var(f, 'tras parón, local', L.tras_paron & L.local)
var(f, 'tras parón, grande con UEFA esa temporada', L.tras_paron & L.fav & L.team.isin(set(C[C.comp == 'uefa'].team)), partido=False)
# F4 final de temporada
f = '4 Final de temporada: nada en juego vs se juega algo'
q = L.quedan
for k in (5, 3):
    var(f, f'nada en juego vs rival que se juega algo (quedan ≤{k})', (q <= k) & L.nada & (L.nada_opp == False))  # noqa: E712
var(f, 'nada vs rival que lucha por no bajar (quedan ≤5)', (q <= 5) & L.nada & (L.abj_opp == True), partido=False)  # noqa: E712
var(f, 'nada vs rival que lucha arriba (quedan ≤5)', (q <= 5) & L.nada & (L.arr_opp == True), partido=False)  # noqa: E712
var(f, 'nada en juego y es favorito (quedan ≤5)', (q <= 5) & L.nada & (L.nada_opp == False) & L.fav, partido=False)  # noqa: E712
var(f, 'ambos sin nada en juego (quedan ≤5)', (q <= 5) & L.nada & (L.nada_opp == True) & L.local, apuestas=[('empate', 'empate'), ('gana', 'local 1X2')])  # noqa: E712
# F5 entrenador nuevo
f = '5 Cambio de entrenador reciente'
ne, neo = L.n_entr, L.n_entr_opp
var(f, 'entrenador nuevo, 1.er partido', (ne == 1) & ~(neo <= 3))
var(f, 'entrenador nuevo, partidos 1-3', ne.between(1, 3) & ~(neo <= 3))
var(f, 'entrenador nuevo, partidos 4-10', ne.between(4, 10) & ~(neo <= 10))
var(f, 'entrenador nuevo 1-3 y es no favorito', ne.between(1, 3) & ~L.fav & ~(neo <= 3), partido=False)
# F6 recién ascendidos
f = '6 Recién ascendidos'
na = L.n_liga
var(f, 'ascendido, jornadas 1-5 (rival no ascendido)', L.ascendido & (na <= 5) & ~L.ascendido_opp)
var(f, 'ascendido, jornadas 1-10', L.ascendido & (na <= 10) & ~L.ascendido_opp)
var(f, 'ascendido, jornadas 1-5 en 1.ª división', L.ascendido & (na <= 5) & ~L.ascendido_opp & L['div'].isin(['E0', 'SP1', 'D1', 'I1', 'F1', 'N1', 'P1', 'T1', 'B1', 'G1', 'SC0']))
var(f, 'ascendido, jornadas 1-10, fuera', L.ascendido & (na <= 10) & ~L.ascendido_opp & ~L.local, partido=False)
var(f, 'ascendido, jornadas 11-19', L.ascendido & na.between(11, 19) & ~L.ascendido_opp)
# F7 tras eliminación copera
f = '7 Tras eliminación copera'
var(f, 'eliminado de copa nacional 1-8 días antes', L.dias_elim_copa.notna())
var(f, 'eliminado de copa, 1-4 días antes', L.dias_elim_copa <= 4)
var(f, 'eliminado de UEFA 1-8 días antes', L.dias_elim_uefa.notna())
var(f, 'eliminado de copa o UEFA y es favorito', (L.dias_elim_copa.notna() | L.dias_elim_uefa.notna()) & L.fav, partido=False)
# F8 viaje y huso horario
f = '8 Huso horario y desplazamiento'
vk, hu = L.viaje_km, L.huso
for dv, nom in (('X_Russia', 'Rusia'), ('T1', 'Turquía'), ('X_Brazil', 'Brasil'), ('X_USA', 'MLS')):
    m = L['div'] == dv
    var(f, f'{nom}: visitante viaja >1500 km', m & (vk > 1500), apuestas=[('gana', 'visitante 1X2'), ('pierde', 'local 1X2'), ('ah', 'visitante AH'), ('ahc', 'local AH')])
    if dv != 'T1':
        var(f, f'{nom}: visitante cruza ≥2 husos', m & (hu.abs() >= 2), apuestas=[('gana', 'visitante 1X2'), ('pierde', 'local 1X2'), ('ah', 'visitante AH'), ('ahc', 'local AH')])
var(f, 'Rusia/MLS: visitante viaja hacia el este ≥2 husos', L['div'].isin(['X_Russia', 'X_USA']) & (hu >= 2), apuestas=[('gana', 'visitante 1X2'), ('pierde', 'local 1X2'), ('ah', 'visitante AH'), ('ahc', 'local AH')])
var(f, 'Rusia/MLS: visitante viaja hacia el oeste ≥2 husos', L['div'].isin(['X_Russia', 'X_USA']) & (hu <= -2), apuestas=[('gana', 'visitante 1X2'), ('pierde', 'local 1X2'), ('ah', 'visitante AH'), ('ahc', 'local AH')])
var(f, 'Turquía: visitante viaja >800 km', (L['div'] == 'T1') & (vk > 800), apuestas=[('gana', 'visitante 1X2'), ('pierde', 'local 1X2'), ('ah', 'visitante AH'), ('ahc', 'local AH')])
# F9 Ramadán
f = '9 Ramadán'
var(f, 'Turquía en Ramadán (local)', (L['div'] == 'T1') & L.ramadan & L.local, apuestas=[('gana', 'local 1X2'), ('pierde', 'visitante 1X2'), ('empate', 'empate'), ('ah', 'local AH'), ('ahc', 'visitante AH')])
var(f, 'Turquía en Ramadán, favorito', (L['div'] == 'T1') & L.ramadan & L.fav, partido=False)
var(f, 'Rusia: equipo musulmán en Ramadán vs no musulmán', (L['div'] == 'X_Russia') & L.ramadan & L.musulman & ~L.opp.isin(geo.RUS_MUSULMAN))
var(f, 'Turquía en Ramadán, partido de día (<18 h)', (L['div'] == 'T1') & L.ramadan & L.local & (L.hora < 18), apuestas=[('gana', 'local 1X2'), ('pierde', 'visitante 1X2'), ('empate', 'empate')])
# F10 horario
f = '10 Horario'
h = L.hora
for nom, m in (('Europa', EUR_DIV), ('Brasil/MLS', L['div'].isin(['X_Brazil', 'X_USA']))):
    var(f, f'{nom}: partido 11-14 h (local)', m & (h >= 11) & (h < 14) & L.local, apuestas=[('gana', 'local 1X2'), ('pierde', 'visitante 1X2'), ('empate', 'empate'), ('ah', 'local AH'), ('ahc', 'visitante AH')])
    var(f, f'{nom}: partido ≥20 h (local)', m & (h >= 20) & L.local, apuestas=[('gana', 'local 1X2'), ('pierde', 'visitante 1X2'), ('empate', 'empate'), ('ah', 'local AH'), ('ahc', 'visitante AH')])
var(f, 'Europa: favorito a mediodía (11-14 h)', EUR_DIV & (h >= 11) & (h < 14) & L.fav, partido=False)
var(f, 'Europa: favorito de noche (≥20 h)', EUR_DIV & (h >= 20) & L.fav, partido=False)
var(f, 'MLS/Brasil: visitante de huso más al este jugando de noche', L['div'].isin(['X_Brazil', 'X_USA']) & ~L.local & (L.huso < 0) & (h >= 19), apuestas=[('gana', 'visitante 1X2'), ('pierde', 'local 1X2')], partido=False)

# ───────────────────────── 6. Resultado ─────────────────────────
def fmt(r):
    k, roi, z = r
    return f'{roi:+6.1f}% n{k:5d} z{z:+5.2f}' if k else '     — n    0        '


def pasa_te(v):
    return v['tr'][0] >= 30 and v['el'][0] >= 30 and v['tr'][2] > 1 and v['el'][2] > 1


def aprueba(v):
    return pasa_te(v) and v['ci'][0] >= 80 and v['ci'][1] > 0 and v['ci'][2] > 1.65


P('\n=== Todas las variantes (ENTRENO | ELEGIR | CIEGO a cierre) · [CIEGO a apertura, informativo] ===')
fam_act = None
for v in VAR:
    if v['fam'] != fam_act:
        fam_act = v['fam']; P(f'\n[{fam_act}]')
    marca = '✅' if aprueba(v) else ('· ' if pasa_te(v) else '  ')
    P(f' {marca}{v["var"][:72]:72s} {fmt(v["tr"])} | {fmt(v["el"])} | {fmt(v["ci"])}  [ap {fmt(v["ci_ap"])}]')

Nv = len(VAR)
ev = [v for v in VAR if v['tr'][0] >= 30 and v['el'][0] >= 30 and v['ci'][0] >= 80]
pas = [v for v in VAR if pasa_te(v)]
apr = [v for v in VAR if aprueba(v)]
PT, PA = 0.159 ** 2, 0.159 ** 2 * 0.05
fams = sorted(set(v['fam'] for v in VAR))
P(f'\n=== RESUMEN: {Nv} variantes en {len(fams)} familias ===')
P(f'Evaluables (n≥30 en entreno y elegir, n≥80 a ciegas): {len(ev)}')
P(f'Pasan ENTRENO+ELEGIR: {len(pas)} (por azar ~{Nv * PT:.1f} sobre todas · ~{len(ev) * PT:.1f} sobre evaluables)')
P(f'Aprueban a ciegas: {len(apr)} (por azar ~{Nv * PA:.2f} sobre todas · ~{len(ev) * PA:.2f} sobre evaluables)')
for v in pas:
    a = aprueba(v); sos = v['ci'][1] > 30
    P(f'   {"✅ APRUEBA" if a else "✗ falla  "}{" (SOSPECHOSA >30 %)" if sos else ""} [{v["fam"]}] {v["var"]}: '
      f'CIEGO {fmt(v["ci"])} · Bet365 cierre {fmt(v["ci_b"])} · apertura {fmt(v["ci_ap"])} · cortes {v["fechas"][0]} / {v["fechas"][1]}')
P('\nTop 10 por z a ciegas (todas, informativo, sin filtro previo):')
for v in sorted([v for v in VAR if v['ci'][0] >= 80], key=lambda v: -v['ci'][2])[:10]:
    P(f'   [{v["fam"]}] {v["var"]}: entreno {fmt(v["tr"])} | elegir {fmt(v["el"])} | CIEGO {fmt(v["ci"])}')
P('\nPor familia (variantes · pasan E+E · aprueban · mejor z a ciegas):')
for fm in fams:
    vv = [v for v in VAR if v['fam'] == fm]
    P(f'   {fm:55s} {len(vv):3d} · {sum(pasa_te(v) for v in vv):2d} · {sum(aprueba(v) for v in vv):2d} · '
      f'{max((v["ci"][2] for v in vv if v["ci"][0] >= 30), default=float("nan")):+.2f}')

# detalle de las que pasan entreno+elegir: ROI por temporada (todas las apuestas) a cierre
for v in pas:
    s_ = L.loc[v['idx_all']]
    P(f'\nDetalle [{v["fam"]}] {v["var"]} por temporada (ROI a cierre, n):')
    P('   ' + ' · '.join(f'{k}: {100 * g.mean():+.0f}% ({len(g)})' for k, g in s_.groupby('season')[f'c_{v["b"]}']))
OUT.close()
