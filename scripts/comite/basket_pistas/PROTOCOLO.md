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

## Resultado A y A2 (26/12/2026): no. 96 variantes, 0 llegan al ciego. En NBA la memoria de pista no predice nada (corr −0,002 a +0,003 con 16.575 partidos) y la puntería de los visitantes apenas se repite (0,03-0,06)

## Añadido antes de calcular la familia C
 C2. La misma causa al revés: NHL (total de goles) cuando en esa pista hubo baloncesto NBA el día anterior o el mismo día (hielo tapado y peor) → Menos/Más. Fases como la NBA.
 C3. Universitario masculino jugado en pabellón de la NHL con hockey allí el día anterior / el mismo día / en 2 días → Menos/Más. Fases del universitario: ≤ 2015-16, 2016-17 a 2019-20, ciego desde 2020-21.

## Resultado C, D, E, F, G y H en NBA, WNBA, pretemporada, NHL y universitario (26/12/2026): no. 98 variantes, 0 llegan al ciego
El suelo sobre hielo NO resta puntos (NBA +0,77 sobre la línea con hockey la víspera; justo al revés de la idea).

## Añadido antes de calcular las ligas menores
- Línea encontrada: Las Vegas 2021-26 (413 partidos), Sacramento/San Francisco (17), NBL 2023-25 (306), JJ. OO. masculinos 2021 y 2024 (36). G League, Utah y FIBA no tienen línea en ESPN: no se pueden probar.
- Ligas de verano (todas juntas): familia H tal cual + partido tardío (≥ 19 h local) y movimiento de la línea (seguir / ir contra si ≥ 2 puntos). Fases 40/30/30 por fecha.
- NBL: **confirmación independiente, un solo intento**, de la pista de `basket_hockey_mundo` («no favorito a ganador», +20 % con 205 partidos de oct-2025 en adelante): el no favorito con la cuota real de ESPN BET en los partidos ANTERIORES a octubre de 2025. Confirma con ROI > 0 y z > 1,65. Además, memoria de pista y de equipo local (K 10), Menos/Más.

## Resultado de las ligas menores (26/12/2026): no. 41 variantes, 0 llegan al ciego. NBL no favorito: +11,5 % (n 224, z 1,01), mismo signo en 3 temporadas pero NO confirma (pedía z > 1,65): sigue en papel

## Resultado de los tríos (26/12/2026): no. 54 variantes, 0 llegan al ciego. Euroliga/Eurocup: el quintil de tríos que más «suben» anota +0,6 puntos (error 0,7) sobre el que menos: el trío no mueve el marcador en Europa, no hay nada que buscar ahí

## Dos familias más, escritas antes de tener los datos
**N. Temporal de nieve o frío extremo en la ciudad del partido** (causa: viaje en autobús del visitante, grada vacía, pabellón frío; previsión pública). Datos: estaciones GHCN de la NOAA a ≤ 30 km del pabellón (mediana entre estaciones).
- Universitario masculino y NBA por separado, fases ya fijadas. Nieve del día anterior + la del día ≥ 5, 10 y 20 cm → Menos, Más, local, visitante (3 × 4). Mínima del día ≤ −10 y ≤ −18 °C → lo mismo (2 × 4). Total 20 por liga. Femenino solo confirma si algo aprueba.
- Placebo: la misma nieve 7 días después (no puede influir).
**K. Ligas del mundo en Kalshi** (totales de unas 20 ligas, desde septiembre de 2026; precio real de compra previo, comisión incluida). Línea principal = mercado con precio más cercano a 0,50 entre 6 h y 10 min antes. Fases por fecha 40/30/30.
- Memoria de (puntos − línea) de los dos equipos (media encogida K 3, sumada): 20 % más bajo → Menos, más alto → Más. Solo local en casa: igual. Pista: igual.
- Todo Menos / todo Más; nivel de la liga: media de (puntos − línea) de los 10 últimos días de la liga, 20 % extremo, seguir. Total 10 variantes. Un «pasa» con una sola media temporada es pista para papel, no dinero.
**M. Memoria del hándicap y del mes** (NBA y WNBA; escrito antes de calcular): (margen + hándicap) de días anteriores por local en su pista, visitante fuera y equipo en ese mes del año → 10 % alto a favor, 10 % bajo en contra; total: equipos en ese mes (suma de los dos) → Menos/Más. Vida media 730 días, K 20. 8 variantes por liga.

## Resultado M y N (26/12/2026): no. Hándicap y mes: 16 variantes, 0 al ciego. Nieve y frío: 40 variantes, 0 al ciego (NBA con ≥ 10 cm, local al hándicap +5,6 % y +15,8 %, z 0,77 y 1,36: no pasa). En el universitario nieva y se anota MÁS que la línea en entreno y MENOS en elegir: ruido

## Resultado K (26/12/2026): no. 1.163 partidos de 21 ligas con precio real, 10 variantes, 0 al ciego (la memoria de los equipos no predice nada: corr 0,00-0,07)
Corrección de datos hecha tras la primera pasada, con el ciego cerrado: 9 compras con precio imposible (0,01 o 0,99 con el mercado en 0,50) inflaban «Menos» a +22 %; sin ellas, −9,8 %.
## Balance: 355 variantes, 0 abren el ciego, 0 aprueban
Sin muestra para decidir (no es un «no» demostrado): NBA en pista neutral (60 y 19 partidos), WNBA fuera de su pista (34 y 13), matinal WNBA (31 y 21), estreno de las ligas de verano. Sin línea gratis: G League, Utah, FIBA, y Euroliga/ACB antes de 2026.
