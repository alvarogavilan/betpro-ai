"""Tabla de cuotas JUSTAS (modelo B «sin previa», ajuste con todo 2017-26) y mínimas (justa × 1,03) de los estados aprobados:
  · «Sin más goles» al final: Menos de k+0,5 goles del partido con k goles (k = 1, 2, 3), min 76-89.
  · 1ª parte Menos de 0,5 con 0-0, min 26-30.
Por marcador exacto y media de goles de la liga 2,7 (normal) o 3,0 (goleadora). Salida JSON para el sistema en directo.
Uso: python3 -I tabla_justa.py <modelo_goles.json> <salida.json>"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import modelo_goles as MG  # noqa: E402
mod = json.load(open(sys.argv[1]))['B']['todo']
MARGEN = 1.03
out = dict(margen=MARGEN, fuente='scripts/comite/laboratorio_directo (modelo B, todo)', sin_mas_goles={}, ht_menos05={})
for tasa, col in ((2.7, 'normal'), (3.0, 'goleadora')):
    x = [math.log(tasa)]
    for M in range(76, 90):
        for h, a in ((1, 0), (2, 0), (1, 1), (3, 0), (2, 1)):
            k = h + a; pr = MG.probs(mod, M, h, a, x, x)
            p = 1 - pr[f'ft{k}.5']   # Menos de k+0,5 = no hay más goles
            out['sin_mas_goles'].setdefault(col, {}).setdefault(str(M), {})[f'{h}-{a}'] = dict(p=round(p, 4), justa=round(1 / p, 3), minima=round(MARGEN / p, 2))
    for M in range(26, 31):
        p = 1 - MG.probs(mod, M, 0, 0, x, x)['ht0.5']
        out['ht_menos05'].setdefault(col, {})[str(M)] = dict(p=round(p, 4), justa=round(1 / p, 3), minima=round(MARGEN / p, 2))
json.dump(out, open(sys.argv[2], 'w'), indent=1)
for col in ('normal', 'goleadora'):
    print(f'== {col} · Menos de k+0,5 (sin más goles): cuota justa / MÍNIMA ==')
    for M in range(76, 90, 2):
        print(f'  min {M}: ' + ' · '.join(f"{s} {v['justa']:.2f}/{v['minima']:.2f}" for s, v in out['sin_mas_goles'][col][str(M)].items()))
    print(f'== {col} · 1ª parte Menos de 0,5 con 0-0 ==  ' + ' · '.join(f"min {M} {v['justa']:.2f}/{v['minima']:.2f}" for M, v in out['ht_menos05'][col].items()))
