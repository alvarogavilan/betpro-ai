"""Entrenamiento de primavera de la MLB 2020-25 y pretemporada NHL 2022-26 (PROTOCOLO B). Precio: última línea previa de ESPN, Bet365 si está; sin casas «Live».
Uso: python3 pretemporada.py <mlb_ctx.pkl> <espn_odds> <espn_nhl1> <espn_nhl2> <rel_espn_nhl> [spring_tiempo.jsonl.gz]"""
import sys, os, json, gzip, re; import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from motor import *; import motor
fl = lambda x: np.nan if x in (None, '') else 100. if x == 'EVEN' else float(x)
J = pd.read_pickle(sys.argv[1]); R = set(J.espn_id.dropna().astype(str).str.replace(r'\.0$', '', regex=True)); ini = J[J.tipo == 'R'].groupby('temp').fecha.min()
AZ = 'Salt River|Peoria|Goodyear|Surprise|Camelback|Hohokam|Scottsdale|Sloan|Tempe|American Family Fields'; FLO = 'Roger Dean|CACTI|Marchant|LECOM|JetBlue|Steinbrenner|CoolToday|Ed Smith|BayCare|Charlotte Sports|TD Ballpark|Clover|Lee |Spectrum|Champion|Dunedin'
PR = ['Bet365', 'ESPN BET', 'DraftKings', 'Caesars Sportsbook (New Jersey)', 'MGM', 'Unibet', 'Westgate', 'Caesars Sportsbook', 'DraftKings (old)', 'BetfairSportsbook', 'PointsBet']
X = []
for l in gzip.open(sys.argv[2], 'rt'):
    r = json.loads(l); y = int(r['fecha'][:4])
    if r['id'] in R or pd.Timestamp(r['fecha'][:10]) >= ini[y]: continue
    c = {o['provider']['name']: o for o in r['odds'] if o.get('overUnder') and o.get('overOdds') and o.get('underOdds') and float(o['overUnder']) > 5}
    p = next((p for p in PR if p in c), None)
    if not p: continue
    o = c[p]; s = r['sede'] or ''
    X.append(dict(t=pd.Timestamp(r['fecha']), temp=y, h=r['local'], a=r['visitante'], gl=r['gl'], gv=r['gv'], comp=len(r['periodos']['v']) >= 9, sede=s or None, lig='AZ' if re.search(AZ, s) else 'FL' if re.search(FLO, s) else 'MLB' if s else '?', casa=p, to=float(o['overUnder']),
                  qo=fl(o['overOdds']), qu=fl(o['underOdds']), ml=fl((o.get('homeTeamOdds') or {}).get('moneyLine')), mv=fl((o.get('awayTeamOdds') or {}).get('moneyLine')), id=r['id']))
D = pd.DataFrame(X).sort_values('t').reset_index(drop=True)
def prep(D, z):
    D['qo'], D['qu'], D['ql'], D['qv'] = [am(D[c].values) for c in ('qo', 'qu', 'ml', 'mv')]
    ok = (1 / D.qo + 1 / D.qu).between(1, 1.13); ok2 = (1 / D.ql + 1 / D.qv).between(1, 1.13); D['z'] = np.where(ok, z, np.nan); D['uM'], D['uO'] = total(D.z.values, D.qo.values, D.qu.values)
    D['uL'] = np.where(ok2, np.where(D.gl > D.gv, D.ql - 1, np.where(D.gl == D.gv, 0, -1)), np.nan); D['uV'] = np.where(ok2, np.where(D.gl < D.gv, D.qv - 1, np.where(D.gl == D.gv, 0, -1)), np.nan)
    D['uN'] = np.where(D.ql > D.qv, D.uL, D.uV); D['uF'] = np.where(D.ql > D.qv, D.uV, D.uL); D['dia'] = (D.t.dt.tz_convert('America/New_York').dt.tz_localize(None).dt.normalize() - pd.Timestamp('2000-01-01')).dt.days; return D
D = prep(D, np.where(D.comp, D.gl + D.gv - D.to, np.nan)); D['f'] = np.where(D.temp <= 2022, 1, np.where(D.temp == 2023, 2, 3))
print('PRIMAVERA MLB', len(D), D.groupby('temp').z.count().to_dict(), D.casa.value_counts().to_dict(), D.lig.value_counts().to_dict())
Rg = lambda n, m, c: fija(n, np.asarray(m, bool), D[c], D.f, D.temp); tod = np.ones(len(D), bool); md = D.t.dt.strftime('%m-%d')
med = np.array([np.median(D.to.values[:i]) if i > 50 else np.nan for i in range(len(D))]); G = {'todo': tod, 'Arizona': D.lig == 'AZ', 'Florida': D.lig == 'FL', 'antes del 10/3': md < '03-10', 'desde el 10/3': md >= '03-10', 'línea alta': D.to >= med, 'línea baja': D.to < med}
for n, m in G.items(): Rg(f'primavera {n} → Más', m, 'uO'); Rg(f'primavera {n} → Menos', m, 'uM')
for n, c in (('local', 'uL'), ('visitante', 'uV'), ('no favorito', 'uN'), ('favorito', 'uF')): Rg(f'primavera {n}', tod, c)
zz = D.z.clip(-9, 9).values
def teq(D, zz, vm, K):
    n = len(D); k = np.empty(2 * n, object); k[0::2] = D.h; k[1::2] = D.a; return memo(k, np.repeat(zz, 2), np.repeat(D.dia.values, 2), vm, K)[0].reshape(n, 2).sum(1)
for vm in (365, 1e9):
    for K in (10, 40):
        memorias(f'mem estadio primavera vm {vm:.0f} K {K}', memo(D.sede, zz, D.dia.values, vm, K)[0], D.f, D.uM, D.uO, D.temp); memorias(f'mem equipos primavera vm {vm:.0f} K {K}', teq(D, zz, vm, K), D.f, D.uM, D.uO, D.temp)
D.to_pickle(os.path.join(os.path.dirname(sys.argv[1]), 'prim.pkl'))
# ---- pretemporada NHL
X = {}
for f in sys.argv[3:5]:
    for l in gzip.open(f, 'rt'):
        r = json.loads(l); t = r.get('tot'); d = r['fecha'][:10]; y = int(d[:4]); lim = {2022: '10-11', 2023: '10-10', 2024: '10-08', 2025: '10-07', 2026: '10-07'}.get(y)
        if t and lim and '09-01' < d[5:] < lim: X[r['id']] = dict(id=r['id'], t=pd.Timestamp(r['fecha']), temp=y, h=r['eq']['home']['abr'], a=r['eq']['away']['abr'], gl=float(r['eq']['home']['g'] or -1), gv=float(r['eq']['away']['g'] or -1), casa=t['casa'], to=fl(t['to_c']), qo=fl(t['q_o']), qu=fl(t['q_u']), ml=np.nan, mv=np.nan, sede=None)
for l in gzip.open(sys.argv[5], 'rt'):
    r = json.loads(l)
    if r['temp'] != 1 or r['est'] != 'STATUS_FINAL': continue
    c = {x[1]: x[2] for x in r['odds'] if 'Live' not in x[1]}; p = next((p for p in PR if p in c and c[p].get('overOdds')), None); H = next(q for q in r['cab'] if q[0] == 'home'); A = next(q for q in r['cab'] if q[0] == 'away')
    if p: o = c[p]; X[r['e']] = dict(id=r['e'], t=pd.Timestamp(r['t']), temp=int(r['t'][:4]), h=H[2], a=A[2], gl=float(H[3]), gv=float(A[3]), casa=p, to=fl(o['overUnder']), qo=fl(o['overOdds']), qu=fl(o['underOdds']), ml=fl((o.get('homeTeamOdds') or {}).get('moneyLine')), mv=fl((o.get('awayTeamOdds') or {}).get('moneyLine')), sede=r['sede'][1])
D = pd.DataFrame(X.values()).sort_values('t').reset_index(drop=True); D = D[D.gl >= 0].reset_index(drop=True); D = prep(D, D.gl + D.gv - D.to); D['f'] = np.where(D.temp <= 2023, 1, np.where(D.temp == 2024, 2, 3))
print('PRETEMPORADA NHL', len(D), D.groupby('temp')[['z', 'uL']].count().to_dict(), D.casa.value_counts().to_dict())
tod = np.ones(len(D), bool)
for n, m in (('todo', tod), ('línea ≥ 6', D.to >= 6), ('línea < 6', D.to < 6)): Rg(f'pretemporada NHL {n} → Más', m, 'uO'); Rg(f'pretemporada NHL {n} → Menos', m, 'uM')
for n, c in (('local', 'uL'), ('visitante', 'uV'), ('no favorito', 'uN'), ('favorito', 'uF')): Rg(f'pretemporada NHL {n}', tod, c)
for K in (10, 40): memorias(f'mem equipos pretemporada NHL K {K}', teq(D, D.z.clip(-5, 5).values, 1e9, K), D.f, D.uM, D.uO, D.temp)
D.to_pickle(os.path.join(os.path.dirname(sys.argv[1]), 'pre_nhl.pkl')); fin('Pretemporadas')
