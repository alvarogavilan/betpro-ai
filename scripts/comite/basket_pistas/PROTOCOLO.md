# Baloncesto fuera del universitario: pistas, tríos y causas físicas (26/12/2026; escrito ANTES de calcular ningún resultado)

No se repite lo ya probado: tendencias del trío NBA (puntos, tiros libres, faltas), calendario/altitud/viajes/husos NBA y WNBA, mediodía NBA, Copa NBA, eliminatorias por número, meta-regla del nivel goleador en NBA, regla del trío en WNBA, noticias de última hora, directo.

## Datos y precio
- NBA 2007-08 a dic-2026 (ESPN: trío, sede, box). Cierre: SBR hasta 2016-17 (cuota SUPUESTA 1,909); ESPN core con cuota real desde 2017-18.
- WNBA 2017-26 y pretemporada NBA 2020-26 con cuota de ESPN.
- Nuevo (descarga): ligas de verano NBA (Las Vegas, Utah, California/Sacramento…), G League, NBL y torneos FIBA/JJ. OO. en ESPN, con línea si existe.
- Euroliga y Eurocup 2015-26 con trío (API oficial ya bajada); sin línea histórica: solo efecto físico y un vistazo a Kalshi 2026.

## Fases (por temporada en que termina)
- NBA: ENTRENO ≤ 2016 · ELEGIR 2017-2020 · CIEGO 2021 a dic-2026.
- WNBA: ENTRENO ≤ 2021 · ELEGIR 2022-2023 · CIEGO 2024-2026. Pretemporada: ≤ 2022 · 2023-24 · 2025-27.
- Ligas nuevas: 40 % / 30 % / 30 % de los partidos con línea, cortando por fecha.
- Al ciego solo pasa z > 1 y ROI > 0 en las dos primeras. Se abre UNA vez. Aprueba: ciego ROI > 0, z ≥ 2,4, n ≥ 100, mayoría de temporadas positivas y robustez (umbrales vecinos, sin las 3 mejores categorías, línea 1 punto peor, ≥ 500 repartos al azar).

## Familias (cada una con su causa)
**A. Memoria** (igual que en universitario): media encogida S/(n+K) de (puntos − línea) de los días ANTERIORES por categoría; vida media 730 días o ninguna; K 10 o 40; Menos en el 10 % más bajo y Más en el 10 % más alto (corte = percentil de la fase anterior). Categorías NBA: pista, local en temporada, visitante en temporada, pareja, hora local, día+hora. WNBA: pista, local, visitante, pareja. 8 variantes por categoría.
**A2. Puntería de la pista** (fondo, luz, aros): lo mismo con el residuo de acierto de los VISITANTES (tiros libres, y triples) frente a su media previa de la temporada; Menos/Más al 10 %. Mide la causa directamente y tiene menos ruido que los puntos.
**B. Trío, versiones nuevas**
 B1. La fórmula universitaria afinada (trío + faltas que provocan los equipos + línea) reajustada en ENTRENO NBA; 10 % y 5 % más bajo → Menos, más alto → Más.
 B2. Árbitro debutante o con < 50 partidos en el trío → Menos y Más. B3. Árbitros que pitaron ayer (≥ 1, ≥ 2, los 3) → Menos/Más. B4. Trío incompleto (2).
 B5. Pareja árbitro-equipo: memoria del hándicap del equipo con ese árbitro, 10 % extremos a favor / en contra.
**C. Suelo sobre hielo**: pista compartida con la NHL y partido de hockey allí el día anterior, el mismo día o en los 2 días previos (cambio de suelo, frío y humedad) → Menos/Más. Placebo: pistas compartidas sin hockey reciente.
**D. Pista rara**: neutral o que no es la habitual del local (NBA, WNBA y pretemporada) → Menos/Más; primera temporada de un equipo en pabellón nuevo (primeros 20 partidos) → Menos/Más.
**E. Sueño**: 1 y 3 días tras el cambio de hora de marzo → Menos/Más.
**F. Matinal WNBA** (empieza antes de las 14 h local en laborable, «día de los campamentos» con niños) → Menos/Más.
**G. Mismo rival en ≤ 3 días y misma pista**: el total sigue o va contra el residuo del primer partido.
**H. Inicio**: WNBA y pretemporada: primeros 7/14 días → Menos/Más. Ligas de verano: primeros 3 días, primer partido de cada equipo, 2.º día o más seguido, pista principal frente a secundaria, altitud (Salt Lake City) → Menos/Más.
**I. Euroliga/Eurocup**: ¿el trío mueve los puntos una vez descontados los equipos? Modelo con días anteriores. Si el efecto quintil a quintil es ≥ 3 puntos y estable en dos mitades, se prueba en Kalshi/registro en papel.
Todo a Total de puntos salvo B5. Se anota el número de variantes de cada familia en la salida.
