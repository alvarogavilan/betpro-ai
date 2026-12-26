# NFL: memoria y causas visibles que el total no cuenta (escrito el 26/12/2026, antes de mirar ningún resultado)
**Antes de escribir solo se ha mirado** qué columnas y años hay y si las etiquetas de baja «filtran» el futuro (sí: el estado de `weekly_rosters` hasta 2015 no vale; el parte de lesiones Out/Doubtful sí: juega < 2 %).
**No se repite** (nfl, nfl_estructural, nfl_viento_*, arbitros_todos, mlb_nfl_mundial): Elo, EPA, ritmo, árbitros, jueves/noche, descanso, husos, internacional (hándicap y Menos), QB suplente, entrenador nuevo, números clave, cúpula → más, calor ≥ 80 °F, frío con equipos de techo, viento con eje/rachas/nieve/pase, patada de 2024.

## Datos y fases
nflverse: `games.csv` (línea y cuota de cierre), jugador por semana, parte de lesiones (2009+), alineación prevista semanal (`depth_charts`, 2001+), ERA5/previsión archivada; calendario universitario con sede (2006+).
Fases por temporada: **ENTRENO ≤ 2014 · ELEGIR 2015-19 · CIEGO 2020-26**. Las 1999-2005 no traen cuota: 1,909 supuesto. Total por equipo: línea = (total ± hándicap)/2 al medio punto y cuota 1,87, **todo supuesto** (nunca aprueba dinero por sí solo).
Dirección fijada por la causa; donde se prueban las dos, cuentan como dos variantes.

## Familias
A. **Memoria del total** = media encogida (K = 20) de (puntos − línea) de partidos de días anteriores, vida media 2 años o sin olvido; Menos si está en el 15 % más bajo de la fase anterior, Más si en el 15 % más alto. Categorías: estadio; estadio × techo; estadio × tramo (sep-oct / nov-feb); local en su temporada; visitante en su temporada; entrenador local; entrenador visitante; suma de los dos entrenadores; suma de los dos QB; superficie; hora; día y hora; pareja de equipos; suma de los dos pateadores.
B. **Memoria del hándicap** (margen − línea): estadio (local), entrenadores (local − visitante), QB (local − visitante). A favor y en contra.
C. **Techo retráctil** abierto (Más/Menos) y cerrado (Más/Menos).
D. **Sede fuera de EE. UU.** → Más (el Menos ya se probó); **sede neutral** Menos/Más.
E. **Césped compartido** (hierba natural): partido universitario en la misma sede el día antes o ≤ 2 días → Menos; y desde noviembre.
F. **Pateador**: estrena equipo con la temporada empezada → Menos y en contra; acierto sobre lo esperado por distancia (memoria encogida, 40 patadas) de los dos: malos → Menos, buenos → Más; acierto por estadio (misma cuenta) malo → Menos, bueno → Más. Centrador de patadas (LS) nuevo → Menos y en contra. Puntuador (P) nuevo → en contra.
G. **Línea ofensiva**: titulares habituales (n.º 1 en ≥ 50 % de las semanas previas de la temporada, mínimo 2) que hoy son baja (Out/Doubtful o fuera de la alineación semanal, y en 2016+ estado no activo): ≥ 2, ≥ 3; centro; tackle izquierdo; suma de los dos equipos ≥ 3 → Menos / en contra / Menos del equipo. Visitante con ≥ 2 en cúpula → local.
H. **Defensa**: esquinas ≥ 2; secundaria ≥ 2, ≥ 3; frente ≥ 2, ≥ 3; toda la defensa ≥ 4 → Más / en contra / Más del rival.
I. **Ataque**: receptores ≥ 2; WR+TE+RB ≥ 2, ≥ 3 → Menos / Menos del equipo. **Todo el equipo**: diferencia de bajas ≥ 4, ≥ 6 → en contra; suma ≥ 8 → Menos.
J. **QB tocado**: titular en el parte como Questionable o con entrenamiento limitado → Menos, en contra, Menos del equipo. **QB que vuelve** tras ≥ 3 semanas sin ser titular (y ya lo era) → Menos, en contra.
K. **Virus en el vestuario**: ≥ 2, ≥ 3 jugadores con «illness» → Menos, en contra.
L. **Defensa agotada**: ≥ 75, ≥ 80 jugadas defendidas en el partido anterior, con ≤ 7 días → Más, en contra; con ≤ 6 días.
M. **Segundo cruce de división** → Menos; a ≤ 21 días; y si el primero acabó ≥ 14 puntos sobre la línea → Menos / ≥ 14 por debajo → Más.
N. **Superficie que no es la suya**: visitante de hierba en artificial y al revés → local, Menos.
O. **Banda al sol**: visitante de clima frío o de cúpula en MIA/TAM/JAX, septiembre-octubre, 13 h → local, Menos. **Semana después de la altura** (Denver, México) → en contra.
P. **Lluvia por horas** (ERA5 hasta 2021, previsión 2022+): ≥ 3 mm en el partido; ≥ 1,5 mm en una hora; con viento < 10; sobre hierba → Menos.
Q. **Viento ≥ 10 con** pateadores malos, equipos de carrera, o línea ofensiva con ≥ 2 bajas: ¿mejora la regla vigente? (subconjunto − resto).
Sin prueba posible: césped recién puesto (sin fechas públicas), coordinador que estrena la llamada de jugadas (nflverse no lo trae y son ~3 al año), patada nueva (ya probado: el total no tardó).

## Criterio
Pasa al ciego solo con ROI > 0 y **z > 1 en ENTRENO y en ELEGIR** (n ≥ 30 en cada una). Aprueba con ROI > 0, **z ≥ 2,4**, n ≥ 100 y mayoría de temporadas positivas; después umbrales vecinos, quitar las mejores categorías, línea un punto peor y 500 repartos al azar. El ciego no se imprime para lo que no pase. Se cuentan todas las variantes.

## Resultado de la 1.ª ronda: 169 variantes, 1 llega al ciego (receptores ≥ 2 bajas → Menos) y falla (−1,6 %, n 156). La memoria no predice nada en el total de la NFL (correlación entre −0,02 y +0,02 en las 14 categorías).

# 2.ª ronda: mercados de la NFL con menos ojos (escrita el 26/12/2026 antes de bajar o mirar nada)
**R. Segunda mitad, en el descanso** (línea «2H» de SBR 2007-21, −110). Causa: el cansancio y las bajas pesan al final. Fases ENTRENO 2007-13 · ELEGIR 2014-17 · CIEGO 2018-21; mismo criterio (n ciego ≥ 100, z ≥ 2,4).
Memoria (K 20, vida media 2 años, 15 %) de (puntos 2.ª mitad − línea 2H) por estadio, dos entrenadores, dos QB → Menos/Más (6). Defensa ≥ 3 bajas → Más; línea ofensiva ≥ 2 bajas → Menos; ≥ 2 con enfermedad → Menos; defendió ≥ 75 jugadas la semana anterior con ≤ 7 días → Más; visitante en Denver → Más; Florida en sep-oct a las 13 h → Más; lluvia ≥ 3 mm → Menos (7). Total 13.
**S. Pretemporada.** Causa: cada entrenador decide si se la juega o no y lo repite cada agosto; el mercado es pequeño. Datos: ESPN (workflow propio en esta rama, solo lectura pública). El entrenador es el de la semana 1 de esa temporada en nflverse. Las reglas van fijas, sin nada que ajustar, así que **todo el periodo es ciego**: memoria con días anteriores, vida media 4 años, K = 6, y se apuesta si |memoria| ≥ 1 punto.
S1 hándicap: seguir a (memoria del entrenador local − la del visitante). S2 total: suma de las dos memorias → Más/Menos según signo. S3 primera semana de pretemporada (y partido del Salón de la Fama) → Menos. S4 última semana de pretemporada → Menos.
Cuota real de ESPN o 1,909. Aprueba con z ≥ 2,4, n ≥ 100, mayoría de temporadas y aguantando umbral 0,5 y 1,5, vida media 2 y 8, y sin los 3 mejores entrenadores.

## Veredicto final (26/12/2026): NO aprueba nada. 186 variantes (169 + 13 + 4)
- 1.ª ronda: por azar deberían haber pasado ENTRENO+ELEGIR ~3,8 de 149 evaluables; pasó 1 y falló a ciegas. 2.ª mitad: 0 de 13 pasan. Pretemporada (939 partidos, 678 con total; todo ciego): S1 −0,3 % (n 572), S2 −3,3 % (n 480), S3 −3,9 % (n 222), S4 −2,2 % (n 203).
- **La memoria que funciona en universitario no existe en la NFL**: la línea ya recoge estadio, techo, entrenador, QB, superficie y pateador.
- Límite: con ~270 partidos por temporada, llegar a z 2,4 exige un ROI de +13 % en 290 apuestas. Se descartan ventajas grandes, no una de 2-4 %.
- Avisos de datos: el estado de `weekly_rosters` hasta 2015 filtra el futuro (jugadores «RES» que sí jugaron ese día) y no se ha usado. El techo abierto o cerrado se anota al empezar, así que esa prueba era optimista. La lluvia y el viento de 2006-21 son ERA5 (tiempo real, no previsión).
