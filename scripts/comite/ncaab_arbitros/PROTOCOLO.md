# NCAAB: trío que pita poco → Menos puntos. Examen para pasar a dinero (escrito el 25/12/2026, antes de calcular)
**Regla congelada el 15/12/2026** (la del registro en papel, `papel_ncaab_arbitros.py`): tendencia reciente del trío en tiros libres o en faltas dentro del 10 % más bajo de los 6.000 partidos previos, los tres con ≥ 15 partidos → Menos del total. No se toca nada.
**Ya visto:** las dos mitades por separado (TL y faltas) hasta 14/12/2026. La unión de las dos, la línea segura y la prueba de azar no se habían mirado.
**Aprueba si se cumple todo:**
1. Periodo posterior a la elección (dic-2018 a dic-2026): beneficio > 0 con z ≥ 2,8 (corrección por las 13 variantes que llegaron).
2. Los dos tramos (2018-21 y 2021-26) positivos, y al menos 2 de cada 3 temporadas.
3. Prueba de azar: barajando los tríos entre partidos del mismo mes, menos del 1 % de las veces sale igual de bien.
4. Ejecutable: en los partidos en papel, la línea del Menos en directo al avisar no es peor que la previa por más de 1 punto de media, y el precio real de compra (Kalshi) deja beneficio esperado > 0.
5. Sin las 3 mejores semanas y sin la mejor conferencia sigue > 0.
**Línea segura:** +4, +6 y +8 puntos con precio real de Kalshi del mismo partido. Se elige por la época de elección, no por la posterior.

## Resultado de la regla congelada: NO aprueba por poco (punto 1: z 2,65 y pedía 2,8; el resto de puntos medidos, sí). No se baja el listón.
En el punto 5 la conferencia no está en los datos; se miraron en su lugar los árbitros y los locales más rentables (solo informativo: quitar lo mejor siempre baja el resultado).
## Afinado (escrito antes de calcularlo)
**Idea:** el trío pesa más cuando los dos equipos provocan muchas faltas. Regresión lineal con regularización de (puntos − línea) sobre: tendencia del trío en TL y faltas (reciente y carrera), tendencia de TL y faltas de cada equipo en la temporada (partidos anteriores), línea del total y hándicap.
- **Ajuste** solo con partidos anteriores al 16/12/2018. Umbral: el que deje el 5 % o el 10 % de los partidos con predicción más baja; se elige el mejor en validación cruzada por temporadas ANTES de 2018.
- **Examen, una sola vez:** 16/12/2018 a 14/12/2026. Aprueba con z ≥ 2,8, los dos tramos positivos, ≥ 2 de cada 3 temporadas positivas y beneficio > 0 al precio real de Kalshi.
- Comparación informativa: «los dos percentiles ≤ 10 %» (ya vista en el examen: +5,3 %, z 3,00, así que no puede aprobar por sí sola).

## Más exigencia y menos fallos (26/12/2026, petición del usuario; escrito antes de calcular)
Misma fórmula congelada. Se cruzan umbral (10 %, 5 %, 3 %, 2 %, 1 % de predicciones más bajas, fijado con partidos anteriores al 16/12/2018) y margen (0, +4, +6, +8, +10), con el precio real de Kalshi al avisar.
- **Se elige con los partidos anteriores a dic-2018** (validación cruzada): la combinación con más acierto entre las que rinden ≥ +3 % a precio real. Los posteriores solo la confirman: tiene que rendir > 0 y acertar más que la actual (+4 y 10 %: 65 %).
- También se mira el tope de apuestas al día (las 1, 2 o 3 de predicción más baja) y el porcentaje de días y meses verdes. El tope solo se pone si mejora los días verdes en las dos etapas.
- **Corrección antes de decidir:** el tope «las N de predicción más baja del día» no se puede jugar (los tríos salen partido a partido). Se mide el tope real: las N PRIMERAS del día por hora de inicio que cumplen el umbral, día de España. Mismo criterio: mejora de días verdes en las dos etapas sin rendir menos que sin tope.

## Tamaño del partido (1/01/2027, tras el aviso de Canisius–Marist, que no estaba en Bet365)
Informativo: se miró para decidir si se quitaban los partidos pequeños. Equipos «grandes» = los de las 10 conferencias grandes (lista en `radar-betfair/src/donde.mjs`).

| Equipos grandes | 2018-26 | desde 2021 |
|---|---|---|
| 0 | 927 apuestas, +7,6 %, z 2,47 | 723, +8,2 %, z 2,33 |
| 1 | 1.457, +3,9 %, z 1,57 | 1.090, +2,4 %, z 0,85 |
| 2 | 709, +10,1 %, z 2,85 | 453, +13,4 %, z 3,05 |

**Decisión:** no se quita ninguno; el aviso dice si el partido puede faltar. **Regla en papel, congelada hoy:** importe alto (100 €) cuando juegan dos grandes. Se ha visto después de mirar, así que solo vale con avisos desde el 2/01/2027: pasa con 60 o más liquidados, ROI ≥ 5 % y z ≥ 1. Se mira el 29/03/2027.

## Revisión por las pérdidas en partidos muy desiguales (2/01/2027, petición del usuario; escrito antes de calcular)
**Sospecha, nacida SOLO de los 25 avisos reales** (favorito < 18 puntos: 10-2; ≥ 18: 5-8): la fórmula resta predicción por el tamaño del hándicap, en línea recta, y en los partidos de 30-48 puntos se sale de lo que vio al ajustarse. Ahí entraría por el favorito y no por los árbitros.
**Qué se mide en 2018-26** (el corte no se ha mirado nunca en el historial): beneficio a la línea y acierto con +4 por hándicap (<10, 10-18, 18-25, ≥25) y cuántos avisos entran SOLO por el hándicap (predicción con |hándicap| topado en 18 por encima del umbral).
**Decisión escrita antes:** se dejan de avisar los partidos con hándicap ≥ 18 si en el historial su beneficio con +4 a precio real es menor de +1 % en 2018-26 o en 2021-26, aunque en conjunto la regla siga siendo buena. Si es mayor en las dos, no se quitan. Además se comprueba que lo que queda (< 18) rinde más que el total en las dos mitades.

### Resultado (2/01/2027, `salida/desiguales.txt`)
| Hándicap | 2018-26, línea normal | 2018-26, +4 | 2021-26, +4 |
|---|---|---|---|
| < 18 | n 1.863, 58,2 %, +8,9 % (z 4,2) | +5,3 % | +4,3 % |
| ≥ 18 | n 1.222, 52,7 %, −1,4 % | +0,7 % | +2,5 % |

Con ≥ 18 el +4 rinde menos de +1 % en 2018-26 → **se cumple el criterio: esos partidos pasan a papel** (`MAX_HANDICAP` en `ncaab-aviso.mjs`). De las 3.085 apuestas, 531 entraban SOLO por el hándicap (−3,7 %). Lo que queda rinde más que el total en las dos mitades.
**Peldaños** (hándicap < 18, a la cuota mínima del aviso): +2 a 1,70 → +7,1 % (z 3,7), peor racha 16,6 importes, 74 % de meses en verde; +4 a 1,57 → +4,3 %, peor racha 17,8, 62 %. Antes de 2018, +2,2 % y +0,4 %. Gana en todas las épocas salvo casi empate en 2018-21 (+7,3 y +6,6): el aviso propone primero +2, luego la línea normal a 1,87 y por último +4, que ahora pide 1,62.
**Ojo:** la sospecha nació de los avisos reales, pero el historial es el mismo del examen de la regla; la confirmación de verdad son los avisos desde el 2/01/2027.
