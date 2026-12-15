"""PMU Francia 2010-2026 (zone-turf): precio = dividendo real del simple ganador (paris mutuels, ~16-27 % de retención).
Familias: cajón por hipódromo×disciplina×distancia (celdas elegidas en ENTRENO), primeras orejeras, favorito-longshot por
cuota de la mañana (cuota de referencia, conocida antes) y disciplina.
Uso: python3 -I pmu_estructural.py pmu_runners.parquet"""
import sys, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from comun import *
P = pd.read_parquet(sys.argv[1])
P = P[P.groupby('race_id').div_g.transform('max') > 0].copy()
P['fecha'] = pd.to_datetime(P.fecha); P['per'], cortes = periodos(P.fecha)
P['r'] = P.div_g - 1; P['gana'] = P.div_g > 0
P['p'] = np.where(P.cuota_final > 0, 1 / P.cuota_final, np.nan); P['p'] = P.p / P.groupby('race_id').p.transform('sum')
P['disc'] = P.disciplina.replace({'Haies': 'Obstacle', 'Steeple-chase': 'Obstacle', 'Cross': 'Obstacle', 'Trot': 'Trot attelé'})
print(f'PMU: {P.race_id.nunique()} carreras, {len(P)} participantes; cortes {pd.Timestamp(cortes[0]).date()} / {pd.Timestamp(cortes[1]).date()}')
for p in ['ENTRENO', 'ELEGIR', 'CIEGO']: print(f'  {p}: apostar a todos {P[P.per == p].r.mean()*100:+.1f}%')
FAM = []
# F1 cajón
Q = P[P.cajon.notna() & P.p.notna()].copy()
Q['dist'] = pd.cut(Q.distancia, [0, 1300, 1700, 2100, 2500, 2900, 99999], labels=['<1300', '1300-1699', '1700-2099', '2100-2499', '2500-2899', '2900+'])
T = Q[Q.per == 'ENTRENO']; k = ['hipodromo', 'disc', 'dist', 'cajon']
a = T.groupby(k, observed=True).agg(n=('gana', 'size'), w=('gana', 'sum'), e=('p', 'sum'), r=('r', 'mean')); a['ae'] = a.w / a.e
for minN in (300, 1000):
    for thr in (1.1, 1.2):
        sel = a[(a.n >= minN) & (a.ae > thr) & (a.r > 0)].index
        m = Q.set_index(k).index.isin(sel); e = evaluar(Q[m], 'r')
        FAM.append((f'PMU cajón×hipódromo×disc×dist A/E>{thr} n>={minN} ({len(sel)})', e, veredicto(e, True)))
# F2 primeras orejeras (historial del caballo en el dataset; al menos 2 carreras previas sin orejeras)
P = P.sort_values(['caballo', 'fecha', 'hora'])
g = P.groupby('caballo')
P['nprev'] = g.cumcount(); P['ojeras_prev_max'] = g.ojeras.transform(lambda s: s.shift().cummax()).fillna(0)
P['ojeras_ant'] = g.ojeras.shift().fillna(-1)
P['primera'] = (P.ojeras > 0) & (P.ojeras_prev_max == 0) & (P.nprev >= 2)
P['primera_aus'] = (P.ojeras == 2) & (P.ojeras_ant == 0) & (P.nprev >= 2)
P['quita'] = (P.ojeras == 0) & (P.ojeras_ant > 0) & (P.nprev >= 2)
for nombre, m in [('primeras orejeras (todas)', P.primera), ('primeras orejeras Plat', P.primera & P.disc.eq('Plat')),
                  ('primeras orejeras Trot attelé', P.primera & P.disc.eq('Trot attelé')), ('primeras orejeras obstáculos', P.primera & P.disc.eq('Obstacle')),
                  ('pasa a orejeras australianas', P.primera_aus), ('quita las orejeras', P.quita)]:
    e = evaluar(P[m], 'r'); FAM.append((f'PMU {nombre}', e, veredicto(e)))
    q = P[m]; print(f'  {nombre}: n {len(q)}, gana {q.gana.mean()*100:.1f}% vs esperado {q.p.mean()*100:.1f}%')
# F3 favorito-longshot por cuota de la mañana
Q = P[P.cuota_1.notna()].copy()
Q['banda'] = pd.cut(Q.cuota_1, [0, 3, 5, 8, 15, 30, 1e9], labels=['<3', '3-5', '5-8', '8-15', '15-30', '30+'])
t = Q.groupby(['disc', 'banda', 'per'], observed=True).r.mean().unstack().mul(100).round(1)
print('\nPMU: ROI por cuota de la mañana y disciplina (dividendo real)\n' + t.to_string())
T = Q[Q.per == 'ENTRENO']; k = ['hipodromo', 'disc', 'banda']
a = T.groupby(k, observed=True).agg(n=('gana', 'size'), r=('r', 'mean'))
for thr in (0.0, 0.10):
    sel = a[(a.n >= 1000) & (a.r > thr)].index
    m = Q.set_index(k).index.isin(sel); e = evaluar(Q[m], 'r')
    FAM.append((f'PMU FLB hipódromo×disc×cuota mañana ROI ENT>{thr:.0%} ({len(sel)})', e, veredicto(e, True)))
P.to_parquet(Path(sys.argv[1]).parent / 'base_pmu.parquet')
print(f'\n=== {len(FAM)} variantes ===')
for nombre, e, v in FAM: print(linea(nombre, e, v))
pe = sum(v[1] for _, _, v in FAM); ap = sum(v[2] for _, _, v in FAM)
print(f'\nPasan ELEGIR: {pe} de {len(FAM)}; aprueban CIEGO: {ap} (esperadas por azar ≈ {pe*0.05:.2f})')
