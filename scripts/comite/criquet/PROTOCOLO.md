# Críquet: protocolo fijado ANTES de mirar resultados (26/12/2026)

Escrito tras mirar solo la cobertura (mercados, número de partidos, columnas), nunca ganancias. Lo ya probado (rocío y noche, perseguir por
región, lluvia prevista, «Completed match», nubes y swing, tramos de cuota en BBL/WBBL, sorteo, más seises y mejor bateador por tramos) no se repite.

## Datos
- **Betfair Exchange BBL/WBBL 2020/21-2026/27** (ficheros públicos «All Markets»; mejor back y lay a −60, −30 y −1 min): líneas de carreras a los 4, 6, 10,
  15 y 20 overs de la 1.ª y la 2.ª entrada, seises y cuatros.
- **Polymarket** (todas las operaciones reales de los mercados de ganador, y las de más seises, doble sorteo+partido y mejor bateador) 2025-26.
- **Kalshi ODI/lista A** (todas las operaciones reales) 05-12/2026.
- **cricsheet**: 23.541 partidos bola a bola hasta el 4/12/2026; solo se usan partidos con fecha ANTERIOR al día de la apuesta.
- Pendiente (bloqueado): hora de cada bola (ESPN) y velas de Kalshi T20; hace falta fusionar un workflow de descarga (PR 2028).

## Fases
- BBL/WBBL: ENTRENO BBL10-11/WBBL06-07 · ELEGIR BBL12-13/WBBL08-09 · CIEGO BBL14-16/WBBL10-12 (los mismos cortes del estudio anterior).
- Polymarket/Kalshi: por fecha 50/25/25 % de los partidos con precio, cortes comunes a todas las reglas del bloque.

## Precio
- Líneas Betfair: se compra el Más en el extremo alto y el Menos en el bajo de la horquilla, a cuota 2,00 con 5 % de comisión sobre ganancia (paga +0,95 / −1);
  empate con la línea = devuelta. Horquilla máx. max(3, 25 % de los overs).
- Polymarket: operación real de un tomador que COMPRA ese lado (o vende el contrario, 1 − p) + 0,01 + 0,05·p(1−p). Kalshi: operación en que el tomador compra ese lado
  + 0,07·p(1−p). Nunca precio medio.
- En directo: primera operación ejecutable entre 60 s y 10 min después del momento de decisión.

## Bloques y variantes
**A. Memoria en las líneas de carreras (BBL/WBBL).** m = Σ(resultado − línea media)/(n + k), k = 10, con solo días anteriores, dentro de la misma liga y mercado. Categorías (10):
estadio; estadio×sorteo no (no se usa); equipo que batea; equipo que lanza; árbitro (media de los dos de campo); tarde/noche; días desde el último partido en ese estadio (≤3, 4-10, >10);
partido n.º en el estadio esa temporada (1, 2-3, ≥4); local/visitante que batea; liga entera (sesgo general); mes del torneo; suma estadio + bateador + lanzador + árbitro. Umbrales |m| ≥ 1 % y ≥ 2 % de la
línea. Mercados (8): 1.ª entrada 6, 10, 15 y 20 overs; 2.ª entrada 6 y 20 overs; seises; cuatros. El lado lo dice el signo de m.
**B. Ganador antes del partido, con el sorteo hecho (−25 min a 0).**
 B1 memoria de perseguir del estadio (victorias del que persigue menos lo esperado por Elo, k = 20; umbral ±4 y ±8 puntos) → perseguidor o defensor.
 B2 decisión equivocada: el ganador del sorteo elige lo contrario de lo que dice la memoria del estadio → el otro equipo (umbral 4 y 8).
 B3 desgaste: ≥4 y ≥7 partidos en el mismo estadio en los 21 días previos → el que defiende (y el que persigue).
 B4 modelo propio (Elo por equipo + fuerza de los once jugadores + perseguir en el estadio) frente al precio: ventaja ≥5 y ≥10 puntos, todo y por precio <0,5 / ≥0,5.
**C. En directo, descanso entre entradas (sin hora de bola: se usa un momento TARDÍO, cuando la 1.ª entrada seguro que ha acabado).** Modelo propio de victoria del que persigue según objetivo,
 par del estadio con memoria, y fuerza de los equipos. Ventaja ≥5 y ≥10 puntos en T20 (+115 min) y en ODI (+255 min); y solo por estadio: objetivo frente a la media del formato correcto
 pero estadio de muchas/pocas carreras (|par del estadio − par general| ≥10 en T20 / ≥20 en ODI) → el lado que favorece el estadio.
**D. Mercados derivados de Polymarket.** Más seises: modelo de seises por equipo (memoria k = 5, estadio y quién batea primero) frente al precio, ventaja ≥5 y ≥10 puntos. Doble sorteo+partido: precio frente a 0,5 × ganador, ventaja ≥3 y ≥6.
 Mejor bateador: once inicial/puesto en el orden no publicado en los datos → no se prueba.

## Aprobación
z > 1 y ROI > 0 en ENTRENO y en ELEGIR (n ≥ 30 y ≥ 15); el CIEGO se abre una vez solo para esas. Aprueba con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas (o trimestres) en positivo, y
aguanta: umbrales vecinos, quitar las 2 mejores categorías, línea un punto (cuota un 3 %) peor y ≥ 500 repartos al azar. Se cuenta el total de variantes.
