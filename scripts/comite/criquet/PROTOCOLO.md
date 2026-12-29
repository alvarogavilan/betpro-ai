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
**E. En directo con precio real de Betfair en momentos conocidos (añadido antes de mirar ninguna ganancia).** Los ficheros «Match_Odds» de BBL10-16 (310 partidos) y WBBL08-12 (229) traen la mejor
 compra y venta en la primera bola, tras los overs 4, 6, 10, 15 y final de la 1.ª entrada, y tras los overs 4, 6, 10 y 15 de la 2.ª. Fases por temporada: BBL10-11 (120) · BBL12-13 y WBBL08-09 (210) ·
 BBL14-16 y WBBL10-12 (209). Precio: la compra (back) del equipo, comisión 5 %; se descarta el momento si 1/compra A + 1/compra B está fuera de 0,97-1,06. Una apuesta por partido y regla (el primer momento que la cumple).
 Riesgo: que la foto del precio se tome antes que la última bola del over; por eso toda regla debe aguantar también con el estado de UN OVER ANTES y con la cuota un 3 % peor.
 E1 modelo propio (regresión logística con cricsheet T20 anterior a cada temporada: carreras, wickets, bolas, objetivo, par del estadio con memoria, Elo) frente al precio: ventaja ≥3, ≥5 y ≥8 puntos; 1.ª entrada, 2.ª, ambas; precio <0,5 y ≥0,5.
 E2 señales, SIEMPRE los dos lados: (1) powerplay ±10 carreras frente al par del estadio, over 6 de cada entrada; (2) ≥2 wickets en los dos últimos overs; (3) final de la 1.ª entrada con par del estadio ≥5 por encima/debajo del general;
 (4) ritmo necesario ≥ +1,5 / ≤ −1,5 por over frente a lo que se anota desde ese punto en ese estadio; (5) lanzadores que quedan: calidad media de los overs restantes en el cuartil malo/bueno (over 10 y 15);
 (6) bateadores que quedan (≥3 wickets caídos) en el cuartil bueno/malo; (7) el precio cae o sube ≥15 puntos entre dos momentos seguidos; (8) favorito claro del inicio (≥60 %) que ahora está <45 %;
 (9) últimos 5 overs de la 1.ª entrada ≥60 / ≤35 carreras; (10) Power Surge (2 overs con campo cerrado que elige quien batea desde el over 11): ya gastado o sin gastar en el over 15 de cada entrada.
**E3 (añadido tras ver ENTRENO y ELEGIR de E1/E2, con el CIEGO cerrado).** La foto del precio incluye todo el over N y parte del N+1 (`alineacion.py`): el precio ya sabe MÁS que nuestro estado. Desde el descanso el modelo
 propio añade información al precio en las dos fases. Regla nueva: p = logística(a·logit(precio) + b·logit(modelo)), con a y b ajustados solo con fases anteriores (ENTRENO → se prueba en ELEGIR; ENTRENO+ELEGIR → CIEGO), en el
 descanso y tras los overs 4, 6 y 10 de la 2.ª entrada; se compra si p × cuota neta ≥ 1 + e, e ∈ {0,03; 0,06; 0,10}; una apuesta por partido (primer momento). El modelo se mejora mirando SOLO la log-pérdida en cricsheet (sin precios) en otras ligas.
 Contraste independiente: la misma receta en el descanso con Polymarket T20 (antes solo previsto con el modelo solo) y Kalshi ODI.

**D. Mercados derivados de Polymarket.** Más seises: modelo de seises por equipo (memoria k = 5, estadio y quién batea primero) frente al precio, ventaja ≥5 y ≥10 puntos. Doble sorteo+partido: precio frente a 0,5 × ganador, ventaja ≥3 y ≥6.
 Mejor bateador: once inicial/puesto en el orden no publicado en los datos → no se prueba.

## Aprobación
z > 1 y ROI > 0 en ENTRENO y en ELEGIR (n ≥ 30 y ≥ 15); el CIEGO se abre una vez solo para esas. Aprueba con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas (o trimestres) en positivo, y
aguanta: umbrales vecinos, quitar las 2 mejores categorías, línea un punto (cuota un 3 %) peor y ≥ 500 repartos al azar. Se cuenta el total de variantes.

**Detalles de E3 fijados antes de calcular su ROI (26/12):** modelo «log por over» (el de menor log-pérdida en los 10 casos de cricsheet sin precios). a y b se ajustan juntos para todos los momentos; en ENTRENO, cruzado
(BBL10 → BBL11 y al revés). Tres variantes (e = 0,03/0,06/0,10) por dos alcances (solo descanso; descanso + 2.ª entrada) = 6. En Polymarket/Kalshi: a y b de Betfair ENTRENO+ELEGIR, sin tocar nada, primera
operación ejecutable entre +115 y +125 min (T20) y entre +255 y +270 min (50 overs) del inicio, cada lado con su coste; fases 50/25/25 por fecha. Sin nada que pase, no se abre el CIEGO.

**F. En directo con hora exacta de cada bola (ESPN) y precio por minuto de Kalshi T20 (escrito el 29/12/2026 tras ver solo cuántos partidos casan: 854 enlazados, 305 con hora de bola; ninguna ganancia vista).**
 Precio: mejor venta (ask) del minuto completo que sigue a bola + 60 s (o + 180 s), más comisión 0,07·p(1−p); solo si las dos ventas suman ≤ 1,08 y el precio está entre 0,04 y 0,96. Se guarda hasta el final. Fases por fecha 50/25/25 % de los partidos con hora.
 F1 mezcla a·logit(precio) + b·logit(modelo «log por over») en el descanso y tras los overs 4, 6, 10 y 15 de la 2.ª entrada; a y b solo con ENTRENO; e ≥ 0,03/0,06/0,10; solo descanso o todo (6). En ENTRENO la mezcla se ajusta dejando fuera cada quinta parte.
 F2 reacción del mercado, SIEMPRE los dos lados: (1) wicket, (2) dos wickets en 12 bolas, (3) over de ≥18, (4) over de ≤2; entrada 1 y 2; retraso 60 y 180 s (32). Todas las señales del partido, con el error calculado por partido.
 F3 el precio de un equipo sube ≥15 puntos en 10 min: seguirlo o ir en contra; 1.ª y 2.ª entrada (4).
 F4 foto por tramos en el descanso y tras el over 10 de la 2.ª: comprar al que está en 0,75-0,95 y al que está en 0,05-0,25 (4).
 Total 46. Mismas condiciones de aprobación; con tan pocos partidos, lo que pase va a papel, no a dinero.
