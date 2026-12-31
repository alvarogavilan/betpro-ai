# Tiempo raro en mercados de jugador y parciales (31/12/2026, escrito ANTES de calcular ninguna ganancia)
**Idea.** Si la casa no mete del todo el viento o el calor raros en el total, menos aún en los mercados pequeños.
**Ya hecho y qué cambia.** `eeuu_props` (22/12) probó estas mismas cuotas con tiempo ABSOLUTO y medido (jonrones −17 %, bases −9 %; NFL pase con viento medido −7 / +23 %) y miró el ciego de 2026 en otras ideas; `mlb_fisico` miró F5 y 1.ª entrada en Kalshi con viento absoluto; `viento_props`, Kalshi NFL con Open-Meteo. Aquí: RAREZA frente a lo normal del campo y mes, con el GFS original de la víspera. El ciego, por tanto, no es virgen del todo: las cuotas son las mismas, la señal no.
**Señal MLB** (sin tocar, de `temperatura_rara` F1/F2): I = 3 × viento hacia fuera raro (mph) + 0,33 × temperatura rara (°F); alto ≥ 29,7, bajo ≤ −29,7. Calor/frío raro: ±14,1 °F. Solo campos abiertos. **Señal NFL:** GFS de las 12 UTC de la víspera Y de la antevíspera ≥ 10 mph en el estadio a la hora del saque, sin techo.
**Precio.** Cuota REAL de APERTURA de ESPN BET (2024-25) y DraftKings (2026) guardada por ESPN; par con margen entre 1 y 20 %; una apuesta por jugador/equipo, mercado y partido: la línea más equilibrada. Kalshi: ask de la última vela ya cerrada antes de empezar, horquilla ≤ 0,10, ≥ 20 contratos, comisión 0,07·p·(1−p). Bateadores: titulares; lanzadores: el abridor. La hora de apertura no se guarda: no se sabe si había ya alineación.

## 12 variantes, lado fijado por la causa
| | Mercado | I alto (o calor / viento) | I bajo (o frío) |
|---|---|---|---|
| 1 | Total de las 5 primeras entradas | Más | Menos |
| 2 | Carreras del equipo (los dos) | Más | Menos |
| 3 | Bases totales del bateador | Más | Menos |
| 4 | Hits + carreras + impulsadas | Más | Menos |
| 5 | Jonrón «Sí» (0,5 o hito de 1+) | Sí | — |
| 6 | Carreras limpias del abridor | Más | Menos |
| 7 | Outs del abridor | Menos | Más |
| 8 | Ponches del abridor (por TEMPERATURA rara) | calor: Menos | frío: Más |
| 9 | Carrera en la 1.ª entrada, Kalshi | Sí | No |
| 10 | NFL pase: yardas y touchdowns de pase, yardas y número de recepciones | Menos | — |
| 11 | NFL pateador: goles de campo y puntos | Menos | — |
| 12 | NFL puntos parciales: por equipo, 1.ª mitad y cuartos | Menos | — |
Los dos lados cuentan juntos; por separado es solo informativo. Sin datos con cuota: distancia del gol de campo, golf, tenis (el viento en golf y tenis ya está probado aparte).

## Fases
MLB: ENTRENO 2024-25 · ELEGIR marzo-junio 2026 · CIEGO julio-octubre 2026. Variante 9 (solo 2026): ENTRENO mar-may · ELEGIR junio-julio · CIEGO desde agosto. NFL: ENTRENO temporada 2024 · ELEGIR sep-nov 2025 · CIEGO dic 2025 - dic 2026 con el ask real de Kalshi (ESPN ya no da cuota; a 1,87 supuesto, informativo).
Pasa al ciego: ROI > 0 y z por día > 1 en ENTRENO y ELEGIR. Aprueba: ciego ROI > 0, z ≥ 2, n ≥ 100, y total con años positivos, una cuota 3 % peor y sin los 3 mejores días en verde. Por azar pasan al ciego 12 × 0,16² ≈ 0,3.
**Control y placebo:** mismo lado los días normales; y el índice del mismo día barajado entre los campos, 500 veces. Se cuenta también cuánto cambian el resultado y la línea en días raros (¿la casa ya lo mete?).

# Tras ENTRENO y ELEGIR (31/12/2026)
Las variantes 1-11 no pasan (`salida_mlb.txt`, `salida_nfl.txt`): su ciego queda CERRADO. La 12 (NFL, puntos parciales) no tiene ENTRENO: ESPN solo guarda esos mercados desde 2025. En sep-nov 2025 da +21,6 % (222 apuestas en 34 partidos, z 3,24).
**Enmienda, escrita antes de mirar Kalshi:** la 12 se examina una vez en el ciego (dic 2025 - dic 2026) con el ask real de Kalshi: total del equipo, total de la 1.ª mitad y por equipo, y total de cada cuarto. Una línea por mercado (precio medio más cercano a 0,50), última vela cerrada antes del saque, horquilla ≤ 0,10, ≥ 20 contratos, comisión 0,07·p·(1−p), GFS ≥ 10 mph la víspera y la antevíspera. Aprueba con ROI > 0, z por día ≥ 2 y n ≥ 100, y si además rinde más que el Menos del partido entero en los MISMOS partidos: si no, solo es repetir la apuesta de viento que ya se hace. Aviso: `viento_props` ya miró parte de esos precios con otra previsión (0 de 154).

# Resultado (31/12/2026): NINGUNA aprueba
- **MLB 1-9: 0 pasan al ciego** (queda cerrado). En ELEGIR 8 de 9 pierden (de −5 a −23 %); la 9 (1.ª entrada, Kalshi) +4,4 % con 48 apuestas y z 0,39. Bases totales en días raros perdía menos que en días normales (−3,3 frente a −5,9 % del placebo) en 2024-25 y al revés en 2026: el efecto existe, pero el margen de estos mercados (6-8 % por par, según `eeuu_props`) es mayor. La línea ya se mueve en días raros (5 entradas: 5,05 / 4,64 / 4,41 carreras con índice alto / normal / bajo).
- **NFL 10 y 11: no pasan** (2024 negativo). El +12,1 % de pase de sep-nov 2025 es una racha de 34 partidos en 15 días en la que también ganó el total (+29,6 %).
- **NFL 12 (parciales) en el ciego de Kalshi:** +11,6 %, 219 apuestas en solo 31 partidos, z por día 1,40; sin los 3 mejores días −1,4 %. No aprueba. En los mismos partidos el Menos del partido ENTERO dio +31,7 %: los parciales no añaden nada a la regla que ya se juega.
Salidas: `salida_mlb.txt`, `salida_nfl.txt`, `salida_nfl_ciego.txt`, `salida_total_mlb.txt`. Orden: `indice.py`, `base_mlb.py`, `examen.py`; `gfs_nfl.py`, `nfl.py`, `nfl_ciego.py`. `base_mlb.py` y `nfl.py` leen los pares de `eeuu_props/tab.py` guardados como pickle.
