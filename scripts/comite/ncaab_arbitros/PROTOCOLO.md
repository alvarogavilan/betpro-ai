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
