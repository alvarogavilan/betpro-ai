# Protocolo — memoria por categoría y causas físicas nuevas en deportes individuales y esports (26/12/2026)

Escrito ANTES de mirar ningún resultado. Complementa `../individuales/` y `../mesa_esports/` (nada de lo allí probado se repite).

**Memoria.** Para cada categoría, media encogida de (resultado − probabilidad del mercado sin margen) usando solo días anteriores:
`mem = Σ(y − p) / (n + 20)`, con n ≥ 10 (n ≥ 5 si la categoría es una persona o equipo). Se apuesta en el sentido de la memoria si |mem| ≥ u, con u = 0,03 y 0,06.
En UFC y golf hay además memorias físicas (duración del combate, golpes) que no dependen del precio, con el umbral que se indica.

**Fases por fecha.** ENTRENO → ELEGIR → CIEGO. UFC ganador: hasta 2019 / 2020-22 / 2023-26. El resto: 50 % / 25 % / 25 % de los partidos con precio, corte por día entero.
**Precio.** UFC ganador: la PEOR cuota de la horquilla de cierre de las casas. UFC total: cuota de la casa que da ESPN. Polymarket: última compra real de ese lado en las 6 h previas
al inicio, más comisión. Kalshi: precio de compra visible (ask) u operación real llevada a compra (+1 c), más comisión 0,07·p·(1−p). Smarkets: cuota de compra real. Coste entre 0,05 y 0,95.
**Pasa** ENTRENO y ELEGIR con ROI > 0 y z > 1 en cada una y n ≥ 60 y ≥ 30. Solo entonces se abre el CIEGO, una vez. Máximo una variante por familia (la de mayor z mínimo).
**Aprueba** con ROI > 0, z ≥ 2,4 y n ≥ 100 en CIEGO, mayoría de años (o meses) en positivo, y aguanta: umbrales vecinos, sin las 2 mejores categorías, cuota un 3 % peor y
≥ 500 repartos al azar de la categoría (p < 0,01). z agrupado por velada, partido o torneo.

## Familias (dirección fijada por la memoria o por la causa; si la causa no fija lado, cuentan los dos)
**UFC, total de asaltos (≈2.800):** A1 árbitro (memoria contra la línea) · A2 árbitro, costumbre de parar (finalizaciones − esperadas por división y nº de asaltos desde 2010, encogida con 40;
u = 0,02 y 0,04) · A3 ciudad · A4 comisión (jurisdicción) · A5 división · A6 hora local de la velada · A7 los dos luchadores (suma de sus memorias) · A8 puesto en el cartel ·
A9 cambio de división (sube / baja) · A10 vuelta rápida (≤ 45 días) · A11 castigo reciente (≥ 90 golpes recibidos en su último combate, hace < 150 días).
**UFC, ganador (≈6.500):** W1 favorito según árbitro · W2 ciudad · W3 comisión · W4 división · W5 hora local · W6 puesto en el cartel · W7 el que derriba más, según árbitro ·
W8 el que derriba más, según comisión (jueces de ese estado) · W9 el que pega más volumen, según comisión · W10 memoria propia de cada luchador · W11 cambio de división · W12 vuelta rápida · W13 castigo reciente.
**Esports (Polymarket, operaciones reales):** mercados ganador de serie, ganador del mapa 1, total de mapas, hándicap de mapas, kills y rondas por mapa, primera sangre. Categorías: E1 torneo · E2 juego×formato ·
E3 equipo · E4 pareja de equipos · E5 hora UTC (tramos de 3 h) por juego · E6 línea del mercado por juego. E7 mapa 2 tras el mapa 1 (5 min después), memoria por torneo y por equipo.
E8 carga: ≥ 2 partidos más que el rival en 72 h.
**Tenis de mesa (Kalshi, Smarkets, Setka):** T1 jugador · T2 pareja · T3 favorito según hora local · T4 favorito según día de la semana. Cada fuente por separado.
**Golf (Kalshi 2026; historia de ESPN 2023-26):** G1 memoria del jugador en ese campo (golpes frente a su nivel, años anteriores; encogida con 8 rondas; u = 0,3 y 0,6 golpes) · G2 total de golpes de ronda:
memoria del propio torneo (rondas ya jugadas contra la línea) · G3 total de golpes: dificultad del campo en años anteriores contra la línea · G4 memoria de cada jugador contra el precio ·
G5 semanas seguidas jugando (≥ 4) y descansado (≥ 3 semanas sin jugar) · G6 cambio de circuito (viene de otro continente la semana anterior) · G7 resaca (top 5 la semana anterior).
En corte, cara a cara 18 h, 3 bolas, top 20/10/5 y golpes de ronda.
**Dardos (Kalshi):** D1 jugador · D2 favorito según torneo.
**Motor, ciclismo, invierno, bádminton (Kalshi, descarga nueva):** M1 piloto en ese circuito o tipo de circuito (puesto final − puesto de salida/nivel, años anteriores) · M2 favorito según circuito (caos) ·
M3 memoria del piloto contra el precio · M4 favorito por tramo de precio según categoría. Si hay menos de 100 apuestas independientes por fase, se declara «sin datos».

## Enmienda 1 (escrita tras ver ENTRENO y ELEGIR, con todos los CIEGO de estas familias sin abrir)
En tenis de mesa la memoria del jugador pierde en las dos fases (z −3,2 y −4,0 en Kalshi; −2,1 y −3,5 en Smarkets): el que ha rendido por encima del precio rinde luego por debajo.
Causa posible: el mercado persigue los resultados de los últimos días. Hipótesis nueva «CONTRA la memoria», mismos umbrales, para TODAS las familias de memoria (cuenta como variantes
adicionales, no solo donde parece ir bien). Mismas exigencias de paso, y para abrir el CIEGO además |z| > 1 en ENTRENO y ELEGIR comprando de verdad el lado contrario a su precio.

## Enmienda 2 (escrita ANTES de descargar los años anteriores a 2023)
«Mala memoria de campo → No al top 20» pasa ENTRENO (+3,6 %, z 1,52) y ELEGIR (+8,0 %, z 1,37) y da +20,9 % en CIEGO, pero con n 58 < 100: no aprueba por muestra. La causa física existe
(13.850 rondas: quien ha rendido ≥ 0,3 golpes peor que su nivel en ese campo vuelve a rendir 0,17-0,39 golpes peor). La memoria solo empieza en 2023; con ediciones desde 2013 habrá apuestas NUEVAS.
**Examen único, regla congelada:** mercado «top 20» de Kalshi 2026 (PGA y DP World Tour); memoria = Σ(golpes − media de la ronda − nivel previo de 730 días) / (n + 8) en todas las ediciones anteriores del
campo (≥ 60 días antes, desde 2013), con n ≥ 4 rondas; si es ≥ +0,3 se compra el No, con el mismo precio y comisión de antes. Cuentan SOLO las apuestas que no estaban en el conjunto original de 396.
Aprueba si n ≥ 100, ROI > 0 y z ≥ 2,4 (agrupado por torneo); además se informa del conjunto completo. Si n < 100, queda en papel. No se prueba ningún otro umbral ni mercado para decidir.

## Enmienda 3 (escrita antes de tener los años 2013-2022)
G8 debutante en el campo: 0 rondas del jugador en ese campo desde 2013, campo con ≥ 3 ediciones anteriores y jugador con ≥ 40 rondas en la base → No (corte, top 20, top 10) y contra él en los duelos con un
rival que tenga ≥ 8 rondas allí. G9 memoria larga buena (≤ −0,3, n ≥ 8 rondas) → Sí (corte, top 20, top 10) y a favor en duelos por ≥ 0,3. G10 memoria larga mala (≥ +0,3, n ≥ 4) → No en corte y top 10, y en contra en
los duelos (mejor rival por ≥ 0,3). Fases y criterio de siempre; el CIEGO solo si pasan.

## Enmienda 4 (motor; escrita tras ver solo nombres de series y número de mercados, sin precios ni resultados)
Foto: última vela de Kalshi cerrada ≥ 10 min antes de la hora de ESPN (≤ 12 h), horquilla ≤ 0,10. M1: memoria del piloto en el circuito = Σ(puesto − su puesto medio en las 36 carreras previas) / (n + 4), años
anteriores (≥ 60 días), n ≥ 3; buena (≤ −2 y ≤ −4 puestos) → Sí, mala → No. M2: circuitos de pelotón (Daytona, Talladega, Atlanta), donde el caos iguala: No a los que cotizan ≥ 0,40 y Sí a los de < 0,40 (top 3/5/10/20).
M3: memoria del piloto contra el precio (u 0,03 y 0,06), a favor y en contra. M4: Sí y No por tramo de precio. NASCAR (tres series juntas) y F1 por separado; ciclismo, MotoGP e IndyCar solo M4.

## Enmienda 5 (datos del examen de golf; escrita antes de correrlo)
El examen de la enmienda 2 se corre UNA vez, al acabar esta descarga (PGA 2013-26 y circuito europeo 2015-26), con lo que ESPN haya dado; no se repite con más ni con menos años.
Nota: el primer intento del examen se cortó por un error de programa sin imprimir nada; al revisarlo faltaba PGA 2023 (no pedido por error mío) y se baja antes de correrlo. ESPN no da jugadores del circuito europeo de casi todo 2018 y de 2019.
La enmienda 3 (G8-G10) sí se había visto sin PGA 2023 (0 pasan); se repite igual con los datos completos.
