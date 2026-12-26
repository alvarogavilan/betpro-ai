# Memoria por categoría en fútbol (26/12/2026; escrito ANTES de mirar ningún resultado)
Idea que ya ganó en baloncesto universitario: la costumbre de una categoría (pista, trío) frente a la línea se repite y la línea no la usa. Se prueba en fútbol.

**Datos.** football-data.co.uk: 22 ligas europeas 2005-dic 2026 y 16 países extra 2012-dic 2026 (solo ganador). transfermarkt-datasets (tabla pública `games`, release): árbitro, estadio y entrenador de 14 primeras divisiones 2012-2026 (Inglaterra, España, Italia, Alemania, Francia, Países Bajos, Bélgica, Portugal, Turquía, Grecia, Escocia, Dinamarca, Rusia, …). Inglaterra 1.ª-5.ª y Escocia: árbitro de football-data.
**Residuo** (resultado − línea): goles − λ (λ = Poisson que iguala el Más 2,5 sin margen); hándicap: margen + línea, recortado a ±3; ganador: 1(local) − p, 1(empate) − p. p sin margen por el método de potencia, con el cierre de Pinnacle; si falta, la media de cierre; si falta, la media previa.
**Memoria** = suma(residuo con olvido)/(n con olvido + 20), SOLO días anteriores. Vida media: 2 años o sin olvido.

**Categorías (causa visible, conocida antes del partido)**
1 estadio (equipo en su casa) · 2 visitante (equipo fuera) · 3 pareja de equipos en esa casa · 4 pareja en cualquier campo · 5 árbitro · 6 árbitro por liga pequeña (fuera de las 5 grandes) · 7 árbitro × equipo local · 8 entrenador local (toda su carrera) · 9 entrenador visitante · 10 entrenador local recién llegado (≤ 10 partidos en el club, memoria de sus clubes anteriores) · 11 lo mismo visitante · 12 suma de los dos entrenadores · 13 estadio por nombre (incluye compartidos) · 14 estadio compartido por dos equipos · 15 equipo × mes en su casa · 16 equipo × entre semana en su casa · 17 liga × hora · 18 liga × día de la semana · 19 liga × mes · 20 liga × tramo de jornada (1-5, 6-10, …, últimas 5) · 21 liga × primer partido tras parón de ≥ 12 días · 22 liga × recién ascendido en casa / fuera · 23 liga × distancia del viaje (<50 km derbi, 50-300, 300-1000, >1000) · 24 visitante × viaje largo (>800 km) · 25 liga con memoria corta (vida media 60 y 180 días: puerta cerrada, balón o reglas nuevas) · 26 suma estadio + visitante.
Altitud y césped quedan dentro de «estadio» y de «visitante × viaje» (ya se probaron como factor fijo y no aprobaron). Dimensiones del campo: van dentro de «estadio».

**Apuestas.** Más/Menos 2,5, hándicap local/visitante, local, empate, visitante. Se apuesta si la memoria está en el 10 % o el 3 % más extremo de la fase ANTERIOR (umbral en valor, nunca de la propia fase). Con menos de 8 partidos efectivos en la categoría no se apuesta.
**Precio real.** Goles y hándicap: cierre de Bet365. Ganador: cierre de Bet365; si no existe, cierre de Pinnacle (dicho en el informe). Betfair con 2 % de comisión: cierre de Betfair Exchange (solo existe desde 2024-25: informativo dentro del ciego).
**Fases.** Goles y hándicap: ENTRENO jul-2019 a jun-2022, ELEGIR jul-2022 a jun-2024, CIEGO jul-2024 a dic-2026 (umbral de ENTRENO = 2012-2019). Ganador: ENTRENO jul-2012 a jun-2018, ELEGIR jul-2018 a jun-2022, CIEGO jul-2022 a dic-2026 (umbral de ENTRENO: 2005-2012; si no hay, el propio ENTRENO).
**Paso al ciego.** z > 1 y ROI > 0 en ENTRENO y en ELEGIR, n ≥ 60 en cada una. El ciego se abre una vez, sin retoques.
**Aprueba.** ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas en positivo; y luego umbrales vecinos (5, 15, 20 %), quitar las 3 mejores categorías, cuota un 3 % peor y 500 repartos al azar.
**Diagnóstico** (sin dinero, no decide): correlación memoria → residuo en 2008-19 y en cada fase NO ciega.

**Bloque 2, modelo conjunto (4 variantes por mercado).** Regresión con todas las memorias a la vez, ajustada solo con partidos anteriores a la fase, que predice el residuo; se apuesta si la probabilidad corregida × cuota − 1 > 0 % o > 3 %, a cierre de Bet365. Mismas fases y listón.

## Resultado del bloque 1 (26/12/2026)
756 variantes, 589 con muestra: pasa 1 (por azar, sin ventaja, saldrían 15) y falla a ciegas: «local × mes, memoria baja → Menos» +5,6 % (n 137, z 0,68). Correlaciones memoria → residuo casi nulas; la única con el mismo signo y z ≥ 2 en dos fases es el **árbitro de ligas pequeñas** (empate +0,015 y +0,016).

## Bloques 3 y 4 (escritos antes de calcularlos)
**Bloque 3, precio temprano.** Las mismas memorias, a la cuota de Bet365 recogida 1-2 días antes (columnas B365H, B365>2.5, B365AHH), que es más blanda y se puede jugar. Solo Europa. Misma selección y mismo listón. Ganador: ENTRENO jul-2008 a jun-2014, ELEGIR jul-2014 a jun-2020, CIEGO jul-2020 en adelante; goles y hándicap con las fases del bloque 1. El árbitro no siempre se conoce 2 días antes: si algo de árbitro pasa, se dice.
**Bloque 4, árbitro en muchas más ligas.** La única pista. Se amplía con los árbitros que publica ESPN en segundas divisiones y ligas de fuera de Europa (descarga con workflow). Hipótesis fijadas: memoria del árbitro alta en empates → Empate; memoria de goles alta → Más; baja → Menos; memoria de victorias locales alta → Local. Categoría «árbitro» en ligas fuera de E0-E1, SP1, D1, I1, F1; cortes 10 % y 3 %; vida media 2 años o sin olvido (16 variantes). Mismas fases y listón. **Confirmación independiente:** las ligas nuevas por separado, que no se han mirado nunca.

## Resultado de los bloques 2 y 3
Modelo conjunto: 14 variantes, 0 pasan. Precio temprano: 756 variantes, 550 con muestra, pasa la misma (local × mes → Menos) y falla a ciegas igual (+5,6 %, z 0,68).

## Bloque 5, «local fuera de su casa» y «puertas cerradas por sanción» (escrito antes de calcularlo)
**Causa:** la pista neutral del baloncesto. Un club que juega de local en un campo que no es el suyo (obras, sanción, venta del partido) pierde parte de la ventaja de casa.
- 5a **campo prestado**: el estadio de hoy no es el habitual (el más usado en sus 19 partidos anteriores de casa, con ≥ 10 jugados y ≥ 60 % en él) y ya había recibido antes a otro club.
- 5b **campo nunca visto** en los datos (mudanza o cambio de nombre; primeros 10 partidos en él).
- 5c **sin público fuera de la pandemia**: partido sin asistencia en una liga-temporada con ≥ 90 % de asistencias publicadas (se sabe antes por la sanción; el dato en sí es posterior: aproximación).
Apuestas: los 7 lados. 21 variantes. Datos transfermarkt 2012-2026; cierre de Bet365 (o Pinnacle en ganador antes de 2019). Fases y listón como en el bloque 1, con n ≥ 40 en entreno y elegir. **Confirmación:** los mismos 5a y 5b con los estadios de ESPN en las ligas que transfermarkt no cubre.

## Resultado de los bloques 4 y 5 y veredicto (26/12/2026): NO APRUEBA NADA
- **Bloque 4 (árbitro):** ESPN añade 25.421 partidos con árbitro, casi todos desde 2022: las ligas nuevas apenas tienen muestra en ENTRENO y ELEGIR. De 16 variantes pasan 2, las dos de empate, y fallan a ciegas: 2 años y 10 % −7,2 % (n 3.776, z −2,74; Betfair −4,8 %); sin olvido y 3 % −8,9 % (n 1.189, z −1,88; Betfair −6,5 %).
- **Bloque 5 (local fuera de su casa, sin público):** 21 variantes, 0 pasan. Con ESPN (14 más), 0 pasan y el signo sale al revés: el local en campo prestado ganó más de lo esperado al elegir.
- **Total: 1.577 variantes, 4 llegan al ciego (la de local × mes, dos veces con distinta cuota) y 0 aprueban.** Sin robustez porque nada llegó a ella.
- No cubierto: dimensiones y césped híbrido como dato propio (solo dentro de la memoria del estadio); goles y hándicap en los 16 países extra (no hay cuotas); Betfair antes de 2024-25.
