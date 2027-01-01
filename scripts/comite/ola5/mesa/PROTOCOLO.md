# Tenis de mesa en directo (ola 5) — PROTOCOLO, escrito el 1/01/2027 antes de calcular ganancias
## Inventario (solo recuentos)
- Kalshi TT Elite + Star (26/8-16/10/2026): 12.336 partidos, 450 mil operaciones con segundo exacto, ~370 mil ya empezado el partido. Sin marcador. En directo NO se había mirado nunca (los estudios previos solo usaron el precio de antes).
- DataSportsAPI, copia pública en GitHub (14/11-6/12/2026): 25.637 partidos de Setka, TT Elite, TT Cup, Liga Pro y Czech Liga Pro con los PUNTOS DE CADA SET; sin precio y sin hora por set.
- Smarkets (rama propia, 9/12-1/01): ~11 mil partidos con cuota de ganador; ~500 con mercados de sets, primer set y puntos, con resultado.
- Polymarket Setka: 473 operaciones en directo en 339 partidos: no sirve.
- Dentro de tenismesa__repos.zip hay una base ajena con cuotas de Bet365 (moviodds / odds-api.io, 94.296 filas). NO SE USA: las reglas prohíben datos de Bet365. Se avisa al coordinador.
## Parte A: directo con precio real (Kalshi)
Minuto 0 = hora programada. Precio de a en t = media de la última compra de a y (1 − última compra de b). Señal con lo ocurrido hasta t; compra = PRIMERA operación comprable del lado en [t+10 s, t+100 s]; precio entre 0,04 y 0,96; coste = p + 0,01 + 0,07·p·(1−p); una apuesta por partido y variante (la primera señal). z agrupada por día.
Épocas: ENTRENO 26/8-14/9 · ELEGIR 15/9-24/9 · CIEGO 25/9-16/10. Pasa a CIEGO: ROI>0 y z≥1 en las dos y n≥60 en cada una. Aprueba: ROI ≥ 3 %, n ≥ 100, z ≥ 2 (Bonferroni: p de una cola < 0,05/k si pasan k).
Variantes (lado a favor y en contra siempre):
- A1 nivel: a los 3, 6, 9, 12 y 15 min, comprar el lado que está en [.05-.15, .15-.30, .30-.45, .45-.55, .55-.70, .70-.85, .85-.95].
- A2 sacudida: el precio cambia ≥ .10/.15/.20/.30 en 30/60/120/300 s (min ≥ 2): seguir / ir en contra.
- A3 favorito previo ≥ .60 / ≥ .70 que cae a ≤ .50/.40/.30: comprar favorito / rival.
- A4 remontada: estuvo ≤ .25 / ≤ .15 y vuelve a ≥ .50: comprar al que remonta / rival.
- A5 set decisivo: min ≥ 16 y precio .35-.65: favorito previo / rival / el que sube en los últimos 120 s / el que baja.
- A6 sesión: partido 3.º-5.º del día contra rival con menos; jugador «caliente»; ganador del cruce anterior del mismo día; comprar (y el rival) cuando a partir del min 6 su precio esté entre .35 y .65.
- A7 final: primera vez ≥ .90 / ≥ .95 (min ≥ 6): comprar al que va a ganar / al otro.
- A8 orden grande de ≥ 100 / ≥ 300 contratos en directo: seguir / contra.
- A9 movimiento previo ≥ .05/.10/.15 entre la primera operación de las 3 h previas y el minuto 0: seguir / contra, comprando entre el min −1 y +3 (solo dato de mercado).
- A10 modelo conjunto: regresión logística en ENTRENO (precio, cambio 60/300 s, previo, minuto, caliente, n.º partido, cruce) evaluada a los 6, 9, 12, 15 min; apostar si valor > 2/5/8 %. Coeficientes solo de ENTRENO.
## Parte B: independencia de sets y puntos (sin precio → da el hecho y la cuota mínima)
ENTRENO 14-24/11 · ELEGIR 25-30/11 · CIEGO 1-6/12. Modelo de la casa: fuerza previa calculada solo con partidos anteriores → probabilidad p de ganar cada punto, constante e independiente → deriva sets, totales, set siguiente. Se compara con lo ocurrido por liga. Solo cuenta lo que tenga el mismo signo en las tres épocas y |z| ≥ 3 en total. B1 n.º de sets · B2 puntos totales (70,5-80,5) · B3 primer set (>18,5) · B4 set siguiente tras ganar/perder por poco (2-3), medio (4-6) o mucho (≥7) · B5 marcador 1-0, 1-1, 2-0, 2-1, 2-2 · B6 2-2: quien ganó el 4.º, quien suma más puntos · B7 cansancio, n.º de partido del día y cruce repetido sobre totales y sets.
## Parte C: mercados secundarios de Smarkets con cuota real (9/12-1/01)
Muestra pequeña (~500): solo descriptiva, no puede aprobar. Real frente a cuota (mejor back y 1/(1−1/lay)), comisión 2 %, por mercado y lado; y si la cuota coincide con la fórmula que sale del ganador.
## Resultado A (ENTRENO+ELEGIR): 110 variantes, 99 evaluables, pasan 4 → listón del CIEGO z ≥ 2,24 (p<0,0125) y ROI ≥ 3 %
A1 min12 .85-.95 · A1 min9 .85-.95 · A1 min15 .70-.85 · A7 ≥ .90 ganador. Se abre el CIEGO solo de estas cuatro.
CIEGO (abierto una vez, 2/01): A1 min12 −3,2 % (n 226) · A1 min9 +1,1 % (n 241, z 0,57) · A1 min15 +0,5 % (n 236, z 0,24) · A7 +0,7 % (n 986, z 0,51). NINGUNA APRUEBA. (Con retraso de 60 s la A1 min15 da +5,8 % z 2,4 en el CIEGO, pero no es la regla fijada: no cuenta.)
## Resultado B y C → nueva hipótesis D (escrita antes de mirar su ganancia)
B: la fórmula «punto independiente con p fija» falla por mucho (3 sets real 30,8 % frente a 25,6 %; 5 sets 31,3 % frente a 36,9 %), pero C enseña que el precio (Smarkets) ya lo trae corregido (29,6 % y 32,5 %). Sin hueco visible.
D: el que va 2-0 y pierde el 3.er set gana el 4.º más que el que va 2-1 por otro camino (con fuerza fija el ORDEN de los sets no cambia nada, así que es comparación limpia sin modelo).
D en Kalshi (marcador no disponible, se intuye por el precio): desde el min 6, el jugador alcanzó un máximo ≥ M (M = .80/.85/.90, nunca ≥ .96) y luego su precio baja ≥ .10 desde el máximo y queda entre .58 y .80, y 60 s después sigue en esa franja → comprarlo a los 60 s + 10 s. 3 variantes, más su contraria. Mismas épocas y listón de la parte A. La idea viene de otros datos (14/11-6/12), no de Kalshi.
## Resultados finales (2/01/2027)
- A: 110 variantes, 4 pasan, 0 aprueban en el CIEGO. Seguir el movimiento o pagar al que va ganando da +4 % bruto en ENTRENO+ELEGIR, pero los costes lo dejan en cero.
- D en Kalshi: 6 variantes, ninguna con z ≥ 1 en las dos épocas. CIEGO sin abrir.
- D, el hecho: el que iba 2-0 y pierde el 3.º gana el 4.º el 56,7 % (n 5.634) frente a 53,4 % de los que van 2-1 por otro camino (n 11.481); z 4,1; mismo signo en las 3 épocas; 19 de 23 días. TT Elite 60,8/55,0; TT Cup 58,0/50,4; Setka 57,0/53,8; en Liga Pro y Czech Liga Pro NO existe. WTT (al mejor de 5): 58,6/57,0, sin significación. Aviso: salió mirando ~40 comparaciones y la elección de ligas es posterior.
- B7: cuando los dos llevan 4+ partidos hay menos quintos sets (28,9 % frente a 33,6 %), pero dentro de TT Elite casi no se nota (28,6/30,0): es sobre todo mezcla de ligas.
- C: 161 partidos previos con mercados de sets/puntos; cuotas bien calibradas, márgenes del 9 % (totales, 1.er set) y 20 % (marcador).
- Fallos cuidados: precio fijado solo con operaciones anteriores; compra ≥10 s después (también probado 30 y 60 s); fotos de Smarkets solo anteriores al inicio; la hora programada no es la real.
## Regla D congelada para papel
TT Elite Series, TT Cup y Setka Cup (al mejor de 5). Un jugador gana los sets 1 y 2 y pierde el 3.º → a favor suyo en «ganador del 4.º set», solo a cuota ≥ 1,75 (equilibrio estimado 1,71). Confirmación del hecho: ≥ 2.000 casos nuevos posteriores al 6/12/2026, aprobado si gana el 4.º set ≥ 57,2 % y supera al grupo de control con z ≥ 2. Confirmación del dinero: ≥ 1.200 casos con cuota real anotada, ROI ≥ 3 % y z ≥ 2.
