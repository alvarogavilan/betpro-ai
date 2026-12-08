"""Calendario dic-2026 → nov-2027 corregido con el VOLUMEN REAL del sistema en marcha (5/12/2026).
Error que corrige: el calendario anterior contaba el directo como en la prueba de 2025-26 (34 ligas, ~50 avisos/mes),
pero el vigilante cubre 71 ligas (tabla directo_1t_ligas.json: 6.935 casos «2 goles en el min 22-26» en 64.057
partidos 2023-26 → ~10,8 % de los partidos) → ~135 avisos/mes de media (sábados 15-20).
Ventajas por apuesta = las ENCOGIDAS del cálculo total (calculo_total/salida.txt), nunca las del historial bruto.
Importes = cartera en marcha con base 100 €: directo 150 €, resto 50 € (plan.mjs CARTERA).
Uso: python3 proyeccion.py > salida.json"""
import json, numpy as np
rng = np.random.default_rng(7)
MES = ['2026-12'] + [f'2027-{m:02d}' for m in range(1, 12)]
# volumen mensual por estrategia (mes 1..12)
def vol(m, base, perfil): return base * perfil.get(m, 1.0)
FUT = {6: 0.55, 7: 0.6, 8: 0.9, 12: 0.95}
EST = {  # nombre: (importe, cuota media, ventaja encogida, base/mes, perfil estacional)
    'directo':  (150, 2.02, 0.0211, 135, FUT),
    # LiveScore (6/12, revisado): 296 ligas menores (fases de cada liga juntas); prueba a ciegas sep-dic: 441 casos/mes
    # (255 de media jul-dic) y +8,8 % a la cuota mínima con colchón del 3 % (cuota media 2,02). Se supone que Bet365
    # ofrece el mercado y paga la mínima en ~1 de cada 3,5 casos (100/mes) y se usa la MISMA ventaja encogida del
    # directo (+2,1 %), no el +8,8 %.
    'directo_ls': (150, 2.02, 0.0211, 100, FUT),
    # NFL viento (7/12): a ciegas 2021-25 +13,6 % con el viento medido; aquí se usa la previsión, así que se encoge a +3 %.
    # ~57 partidos por temporada con 10+ mph (sep-ene, ~11/mes; febrero solo playoffs).
    # 8/12: con previsiones ARCHIVADAS 2022-25 (lo que de verdad se usa): +14,3 % a cuota 1,87 en 162 partidos, ~41 por
    # temporada (~7,7/mes sep-ene). Ventaja encogida a +7 % (entre el +5,7 % del historial medido 2006-25 a 1,87 y el
    # +14,3 % previsto). Importe 1× la base (100 €), sin el ×1,5 de 15+ mph.
    'nfl':      (100, 1.87, 0.07, 7.7, {2: 0.3, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0}),
    'nba':      (50, 1.91, 0.0093, 17, {5: 0.5, 6: 0.1, 7: 0, 8: 0, 9: 0, 10: 0.6}),
    'tenis':    (50, 2.20, 0.0149, 7.5, {12: 0, 1: 1.2}),
    'empates':  (50, 3.30, 0.0022, 8, {6: 0.25, 7: 0.25}),
}
N = 100_000
out = {'meses': [], 'supuestos': {k: dict(importe=v[0], cuota=v[1], ventaja=v[2], por_mes=v[3]) for k, v in EST.items()}}
anual = np.zeros(N)
for s in MES:
    m = int(s[5:]); dias = 31 if m in (1, 3, 5, 7, 8, 10, 12) else 30 if m != 2 else 28
    tot = np.zeros(N); fila = {'mes': s, 'apuestas': {}}
    for k, (imp, q, e, base, perf) in EST.items():
        lam = vol(m, base, perf); p = (1 + e) / q
        n = rng.poisson(lam, N); w = rng.binomial(n, p)
        tot += imp * (w * q - n); fila['apuestas'][k] = round(lam / dias, 2); fila.setdefault('mes_apuestas', {})[k] = round(lam)
    anual += tot
    fila.update(media=round(float(tot.mean())), p_verde=round(100 * float((tot > 0).mean())),
                p10=round(float(np.percentile(tot, 10))), p90=round(float(np.percentile(tot, 90))),
                apostado=round(sum(EST[k][0] * fila['mes_apuestas'][k] for k in EST)))
    # día típico (sábado = 3× directo de un día medio)
    for tag, f in (('dia', 1.0), ('sabado', 3.0)):
        d = np.zeros(N)
        for k, (imp, q, e, base, perf) in EST.items():
            lam = vol(m, base, perf) / dias * (f if k.startswith('directo') else 1); p = (1 + e) / q
            n = rng.poisson(lam, N); d += imp * (rng.binomial(n, p) * q - n)
        fila[f'p_{tag}_verde'] = round(100 * float((d > 0).mean())); fila[f'p_{tag}_sin'] = round(100 * float((d == 0).mean()))
    out['meses'].append(fila)
out['anual'] = dict(media=round(float(anual.mean())), p_verde=round(100 * float((anual > 0).mean())),
                    p10=round(float(np.percentile(anual, 10))), p90=round(float(np.percentile(anual, 90))),
                    apostado=sum(f['apostado'] for f in out['meses']))
# peor racha (bache) esperada en el año: simulación día a día del directo
print(json.dumps(out, ensure_ascii=False, indent=1))
