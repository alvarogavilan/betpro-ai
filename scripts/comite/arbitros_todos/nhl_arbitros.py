"""NHL: la pareja de árbitros (referees) → penalizaciones menores / power plays → goles frente al total de cierre; sesgo local → línea.
Datos: NHL API (descarga.py nhl → arb__nhl_arbitros.jsonl.gz: árbitros, power play «g/opp», PIM, lista de penaltis, goles por fuerza).
Cuotas (total de cierre con su precio real): SBR 2007-08 … 2021-22 (sbr__html.zip), ESPN core 2022-10 … hoy (Bet365/DraftKings/ESPN BET;
arb__nhl_espn_cuotas*.jsonl.gz). Se casan por fecha (ET) + local.
OJO: la NHL publica los árbitros al empezar el partido (la API no los trae antes; ver SONDEO del workflow). El precio del cierre es una
aproximación (optimista) del total en directo a 0-0 en el primer minuto.
Uso: python3 -I nhl_arbitros.py <arb__nhl_arbitros.jsonl.gz> <dir_sbr_html> <espn1.jsonl.gz> [<espn2.jsonl.gz>]"""
import gzip, json, os, sys
import numpy as np, pandas as pd
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI); sys.path.insert(0, os.path.join(AQUI, '..', 'sobrerreaccion')); sys.path.insert(0, os.path.join(AQUI, '..', 'tenis_nhl_fisico'))
from comun import Comite, res_total, etapas, tendencias, percentil_previo, media_movil_previa, corr_etapas, quintiles
import datos as SBR  # noqa
from equipos_nhl import SBR_ABR  # noqa

R = []
for ln in gzip.open(sys.argv[1], 'rt'):
    g = json.loads(ln)
    if not g.get('refs') or g.get('gh') is None: continue
    t = g.get('tgs') or {}
    pp = t.get('powerPlay') or [None, None]
    def opp(x):
        try: return float(str(x).split('/')[1])
        except Exception: return np.nan
    def ppg(x):
        try: return float(str(x).split('/')[0])
        except Exception: return np.nan
    pen = g.get('pen') or []
    mn = lambda eq: sum(1 for p in pen if p[2] == eq and p[3] == 'MIN')
    R.append(dict(gameId=g['gameId'], fecha=g['fecha'], tipo=g['tipo'], h=g['h'], a=g['a'], gh=g['gh'], ga=g['ga'], fin=g.get('fin'),
                  ofic_s='|'.join(sorted(r for r in g['refs'] if r)), ppo_a=opp(pp[0]), ppo_h=opp(pp[1]), ppg_a=ppg(pp[0]), ppg_h=ppg(pp[1]),
                  pim=sum(v or 0 for v in (t.get('pim') or [None, None])) if t.get('pim') else np.nan,
                  min_h=mn(g['h']) if pen else np.nan, min_a=mn(g['a']) if pen else np.nan))
D = pd.DataFrame(R).drop_duplicates('gameId')
D['fecha'] = pd.to_datetime(D.fecha)
D = D.sort_values(['fecha', 'gameId']).reset_index(drop=True)
D['goles'] = D.gh + D.ga
print(f'NHL partidos con árbitros {len(D)} ({D.fecha.min().date()} … {D.fecha.max().date()}), árbitros {D.ofic_s.str.split("|").explode().nunique()}, '
      f'con PP {D.ppo_h.notna().sum()}, con lista de penaltis {D.min_h.notna().sum()}')

# cuotas
D['to_c'] = np.nan; D['q_o'] = np.nan; D['q_u'] = np.nan; D['fuente'] = ''
key = D.fecha.dt.strftime('%Y-%m-%d') + '_' + D.h
S = SBR.limpiar_precios(SBR.sbr_nhl(sys.argv[2]))
S['hh'] = [SBR_ABR(n, y) for n, y in zip(S['loc'], S.temp)]
S['k'] = S.fecha.dt.strftime('%Y-%m-%d') + '_' + S.hh.astype(str)
S = S.drop_duplicates('k', keep=False).set_index('k')
m = key.isin(S.index)
for c_ in ('to_c', 'q_o', 'q_u'): D.loc[m, c_] = S.loc[key[m], c_].values
D.loc[m, 'fuente'] = 'sbr'
ESPN_ABR = {'NJ': 'NJD', 'SJ': 'SJS', 'TB': 'TBL', 'LA': 'LAK', 'UTAH': 'UTA', 'UTA': 'UTA', 'WSH': 'WSH', 'MON': 'MTL', 'LV': 'VGK', 'VGS': 'VGK', 'CLB': 'CBJ', 'NAS': 'NSH', 'ARI': 'ARI', 'PHX': 'ARI'}
E = []
for f in sys.argv[3:]:
    if not os.path.exists(f): continue
    for ln in gzip.open(f, 'rt'):
        r = json.loads(ln)
        if not r.get('tot'): continue
        h = (r['eq'].get('home') or {}).get('abr')
        fe = pd.Timestamp(r['fecha']).tz_convert('America/New_York').strftime('%Y-%m-%d')
        tt = r['tot']
        f_ = lambda x: float(x) if x not in (None, '', 'EVEN') else (100.0 if x == 'EVEN' else np.nan)
        E.append(dict(k=fe + '_' + ESPN_ABR.get(h, h), to_c=f_(tt.get('to_c')), q_o=f_(tt.get('q_o')), q_u=f_(tt.get('q_u')), casa=tt.get('casa')))
if E:
    E = pd.DataFrame(E).drop_duplicates('k', keep=False).set_index('k')
    m2 = (D.fuente == '') & key.isin(E.index)
    for c_ in ('to_c', 'q_o', 'q_u'): D.loc[m2, c_] = E.loc[key[m2], c_].values
    D.loc[m2, 'fuente'] = 'espn'
    print('Casas ESPN:', E.casa.value_counts().head(6).to_dict())
D.loc[(D.to_c < 3) | (D.to_c > 9), 'to_c'] = np.nan
D['temp'] = np.where(D.fecha.dt.month >= 8, D.fecha.dt.year, D.fecha.dt.year - 1)
print('Con total de cierre por temporada y fuente:', pd.crosstab(D.temp[D.to_c.notna()], D.fuente[D.to_c.notna()]).to_dict('index'))
okc = D.to_c.notna()
print(f'corr(total, goles) {np.corrcoef(D.to_c[okc], D.goles[okc])[0, 1]:.3f}')

fe = D.fecha.values
D['ppo'] = D.ppo_h + D.ppo_a; D['mins'] = D.min_h + D.min_a
D['r_ppo'] = D.ppo - media_movil_previa(D.ppo.values, fe, 600)
D['r_min'] = D.mins - media_movil_previa(D.mins.values, fe, 600)
D['r_tot'] = D.goles - D.to_c
D['r_hb'] = (D.ppo_h - D.ppo_a) - media_movil_previa((D.ppo_h - D.ppo_a).values, fe, 600)
T = tendencias(D, ['r_ppo', 'r_min', 'r_tot', 'r_hb'], k=20.0, lam=0.98, min_ofic=2)
D = pd.concat([D, T], axis=1)
NMIN = 20
PC = {c_: percentil_previo(D[c_].where(D.r_ppo_nmin >= NMIN).values, fe, w=3000, minimo=500) for c_ in T.columns if not c_.endswith('nmin')}
oc, uc = res_total(D.goles.values.astype(float), D.to_c.values, D.q_o.values, D.q_u.values)
ok = (D.r_ppo_nmin >= NMIN).values & ~np.isnan(oc) & ~np.isnan(PC['r_ppo_car'])
et, c1, c2 = etapas(D.fecha.values, ok)
print(f'Evaluables {ok.sum()} · ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO (hasta {str(D.fecha.max())[:10]})')
print(f'Control: más {np.nanmean(oc[ok]) * 100:+.1f}% · menos {np.nanmean(uc[ok]) * 100:+.1f}%')
print('\nDiagnóstico (correlación ENTRENO | ELEGIR | CIEGO):')
D['r_ppg'] = (D.ppg_h + D.ppg_a)
for s in ('car', 'rec'):
    for m_, y, nom in (('r_ppo', 'r_ppo', 'PP − media'), ('r_min', 'r_min', 'menores − media'), ('r_ppo', 'r_ppg', 'goles en PP'),
                       ('r_ppo', 'r_tot', 'goles − cierre'), ('r_min', 'r_tot', 'goles − cierre'), ('r_tot', 'r_tot', 'goles − cierre'),
                       ('r_hb', 'r_hb', 'PP pro-local')):
        print(f'   {m_}_{s:3s} → {nom:15s}: ' + corr_etapas(D, f'{m_}_{s}', y, et, ok))
quintiles(D, PC['r_ppo_car'], 'r_ppo', et, nombre='Pareja por PP (carrera) → PP')
quintiles(D, PC['r_ppo_car'], 'r_tot', et, nombre='Pareja por PP (carrera) → goles − cierre')
quintiles(D, PC['r_ppo_rec'], 'r_tot', et, nombre='Pareja por PP (reciente) → goles − cierre')

EX = (D.fecha >= '2022-10-01').values
C = Comite('NHL árbitros', ex_en_ciego=True, ex_nombre='2022-27 (ESPN, cuota real)')
for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    for m_, mn in (('r_ppo', 'power plays'), ('r_min', 'menores'), ('r_tot', 'goles−cierre')):
        sc = PC[f'{m_}_{s}']; base = ok & ~np.isnan(sc)
        for q in (0.10, 0.20, 0.33):
            C.var(f'H1 Árbitros → total ({mn}, {sn})', f'top {int(q * 100)}% → más', oc, base & (sc >= 1 - q), et, EX)
            C.var(f'H1 Árbitros → total ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uc, base & (sc <= q), et, EX)
C.resumen()
print('\nSesgo local de la pareja (PP a favor del local): correlación de su tendencia con el PP pro-local del partido ≈ 0,00-0,02 '
      '(ver diagnóstico) → no se prueba en dinero/puck line.')
