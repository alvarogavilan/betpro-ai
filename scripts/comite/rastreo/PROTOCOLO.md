# Rastreo mundial: las 10 ideas con datos, escritas ANTES de calcular ningún rendimiento (29/12/2026)
Salen de `REGISTRO.md` (literatura, blogs y repositorios). Ninguna consta en `RESULTADOS.md` ni en la app con esta forma; donde hay una prueba parecida, se dice.

## Reglas comunes
- **Fases por fecha.** NCAAB: ENTRENO ≤ 2015-16 · ELEGIR 2016-17 a 2019-20 · CIEGO 2020-21 a 14/12/2026. NCAAF: 2006-15 · 2016-19 · 2020-26. MLB: 2010-15 · 2016-19 · 2020-26. NHL (temporada de inicio): ≤ 2013 · 2014-18 · ≥ 2019. Son las mismas de los estudios anteriores.
- **Al ciego** solo pasa lo que dé ROI > 0 y z > 1 en las DOS primeras. Se abre una vez.
- **Aprueba** con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas en positivo y además: umbrales vecinos, cuota 3 % peor, línea medio punto (y uno) peor, sin los 3 mejores días ni las 3 mejores categorías, y ≥ 500 repartos al azar dentro de la temporada.
- **Precio.** Cuota de cierre real si existe; si no, 1,909 supuesto (NCAAB antes de 2017, NCAAF). Se dirá.
- Todo dato es de días anteriores o de calendario publicado. Cada idea se prueba en los dos lados y cuentan todas las variantes.
- Los umbrales por percentil salen de ENTRENO.

## Las 10 ideas (causa → variantes)
1. **NCAAF, hora perdida del visitante** (Coleman 2017, JSE): el visitante no favorito juega un huso al este del suyo, semanas ≥ 10. → local, visitante, Menos, Más; y lo mismo en todas las semanas. **8**
2. **NCAAF, clima seco contra húmedo** (Universidad de Miami/Inside Science 2010, «drier edge»): estados secos = AZ, NM, NV, UT, CO, WY, ID, MT. Equipo de estado húmedo de visita en estado seco, y al revés. → local, visitante, Menos, Más. **8**
3. **MLB, árbitro de home cansado o viajado** (Archsmith y otros 2021: la atención se gasta): vuelve a home a los ≤ 3 días naturales de la vez anterior; vuelve tras un partido suyo de ≥ 11 entradas; su último home fue a ≥ 2 husos y ≤ 5 días; ≥ 1 huso al este y ≤ 5 días. → Menos, Más. Solo se conoce el árbitro de home, no el resto de la cuadrilla. **8**
4. **MLB, bateadores sin descanso y día de viaje** (Vanderbilt 2013; FanGraphs, velocidad de bate tras día libre): los dos equipos con ≥ 10 y ≥ 14 días seguidos jugando; los dos libres ayer; último partido de la serie, de día y con viaje de los dos («getaway»). → Menos, Más; y uno con ≥ 10 días seguidos contra otro que descansó en los 3 últimos días → a favor del descansado, en contra. **10**
5. **NCAAB, trío que no se conoce o ajeno a la casa** (estudio de familiaridad de Arkansas en NCAAF): ninguna de las tres parejas del trío ha pitado junta en 2 años; las tres sí (percentil 90 de partidos juntos); el trío no ha pitado a ninguno de los dos equipos en 2 años. → Menos, Más. Los tres con ≥ 15 partidos previos. (La familiaridad con la casa solo se había probado al hándicap.) **6**
6. **NCAAB, listón arbitral de cada conferencia que cambia en la temporada** (cada conferencia nombra y evalúa a sus árbitros; la línea puede ir por detrás). Conferencia = componente conexa de los partidos de conferencia de esa temporada, usando solo el calendario. Memoria dentro de la temporada, solo partidos de conferencia anteriores: a) de puntos − línea; b) de tiros libres − lo esperado de los dos equipos (media de la temporada). K 10 y 40; 10 % bajo → Menos, 10 % alto → Más. **8**
7. **NHL, calor fuera y hielo peor** (Sports Illustrated, The Hockey News; Bowling Green 2019 dice que no): mínima del día ANTERIOR en la ciudad ≥ 12 °C, ≥ 16 °C, y ≥ 16 °C con lluvia. → Menos, Más. Solo pistas con estación en `basket__nieve_pabellon.csv.gz`. **6**
8. **NCAAB, faltas del final** (Predictem, theScore): hándicap |≤ 3|, 3,5-9,5 y ≥ 15 cruzado con total en su tercio bajo, medio y alto de la temporada anterior. → Menos, Más. **18**
9. **NCAAB, hora rara** (estudios de hora de salida y cambio de hora): entre semana antes de las 13 h locales en casa y fuera de torneo («día del colegio», gradas de niños); salida ≥ 21 h locales; domingo y lunes tras el cambio de hora de marzo. → Menos, Más. **6**
10. **NHL, árbitros principales cansados** (Fatigue Science): uno pitó ayer; los dos pitaron ayer; alguno lleva ≥ 3 partidos en 4 días. → Menos, Más. (Solo se había probado la tendencia y el novato.) **6**

**Total: 84 variantes.** Por azar pasarían al ciego ~2 (0,0252 × 84) y aprobarían ~0,02.

## Resultado (29/12/2026)
84 variantes: NCAAF 16, MLB 18, NHL 12, NCAAB 38. **Llega al ciego 1 y no aprueba**: NCAAB, salida ≥ 21 h locales → Menos, +4,9 % (n 1.149, z 1,76) · +8,1 % (n 491, z 1,91) · **ciego −1,2 % (n 742, z −0,36)**, 4 de 7 temporadas en negativo. Salidas completas en `salida/`.
Arreglos hechos antes de tener resultados de esas filas: los husos de la MLB estaban vacíos (se sacan de la longitud del estadio) y `D.sem` chocaba con una función de pandas.
