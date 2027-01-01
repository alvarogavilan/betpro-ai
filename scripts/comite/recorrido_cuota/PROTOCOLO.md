# Comprar a cuota alta con días de antelación y cerrar antes del final (1/01/2027, escrito ANTES de mirar precios)
Idea del dueño del proyecto: entrar a cuota 20-30 varios días antes y retirar cuando la cuota ha bajado, sin esperar al resultado.
**Lo que hay que separar.** Si el precio es justo, una cuota 25 dobla su valor menos de la mitad de las veces y el resto se va a cero: las que suben se ven, las que mueren no. Solo hay ventaja si suben MÁS de lo que toca o si se sabe cuáles.

**Datos.** A) Kalshi, todos los mercados deportivos liquidados que duraron ≥ 5 días, con precio diario de compra y de venta. B) Polymarket, operaciones reales de 4.092 futuros (repetición independiente). C) Polymarket, fotos de partidos de −24 h al final. D) Fútbol: cuota previa y de cierre de Bet365.
**Entrada:** al precio de venta ajeno (se paga la horquilla), al cierre del día, un mercado una sola vez por regla. Se descarta si la horquilla supera el 40 % del precio o no hay volumen.
**Salida:** desde el día SIGUIENTE, orden puesta a 1,5×, 2× o 3× que se cumple si el precio de compra ajeno llega ahí; o vender a los 3, 7 o 30 días; o esperar al final. Si no llega, cobra lo que toque al liquidar.
**Costes:** comisión de Kalshi en la entrada y en la salida. Además se da el resultado a precio medio y sin costes: si ahí no gana, no gana en ninguna casa.
**Variantes:** tipo (golf, tenis, campeón de liga EE. UU., fútbol, motor, premios, universitario, esports, partidos, otros, todos) × precio de entrada (2-4, 4-7, 7-12, 12-20 céntimos; es decir cuotas 25-50, 14-25, 8-14, 5-8) × días hasta el final (3-7, 7-30, 30-90, más de 90) × salida (7) × condición (ninguna; subió ≥ 20 % en 7 días; bajó ≥ 20 % en 7 días).
**Fases por fecha de cierre del evento:** ENTRENO 50 %, ELEGIR 25 %, CIEGO 25 %. Un evento (todos sus candidatos) cuenta como un solo bloque para el error.
Pasa a CIEGO: ROI > 0 con z > 1 en ENTRENO y en ELEGIR, ≥ 30 eventos y ≥ 100 entradas en cada una. **Aprueba:** CIEGO ROI ≥ 5 %, z ≥ 2, significativa al 10 % tras corregir por el número de candidatas, positiva sin su mejor evento, y mismo signo en Polymarket.
**Control:** la misma cuenta vendiendo al azar de día. **Para jugarlo** haría falta además que Bet365 o Betfair ofrezcan el mercado y el cierre.

## Anexo D2: ¿se puede saber qué cuotas de Bet365 van a bajar? (escrito antes de calcular; ya visto: por tramos de cuota, 20-31 baja de media un 10 %)
Fútbol 2019-26. Entrada: cuota previa de Bet365 (1-3 días antes). Cierre: dinero × cuota tomada / cuota de cierre × 0,95 (Bet365 no publica su fórmula; 0,95 es lo que citan las guías, y se da también con 0,90).
Señal A: cuota de Bet365 × probabilidad justa de Pinnacle en el MISMO momento ≥ 1,00 / 1,03 / 1,06 / 1,10. Señal B: lo mismo con la media del mercado. Tramos de cuota: 1-3, 3-8, 8-15, ≥ 15. 32 variantes.
Fases por fecha: 50 / 25 / 25. Pasa con ROI al cerrar > 0 y z > 2 en ENTRENO y ELEGIR, n ≥ 100 y ≥ 50. Aprueba si en CIEGO ROI ≥ 2 %, z ≥ 2,5, y también con 0,90 no baja de −2 %. Se informa aparte del valor justo al cierre (Pinnacle de cierre): si es negativo, la ganancia depende por completo de que la casa pague el cierre con su propia cuota.

## Pruebas para tumbar D2 (señal B ≥ 1,03, cuota ≥ 15), escritas antes de calcularlas
1. Sin los 5 mejores días: ROI ≥ 2 %. 2. Mediana del cierre > 0 (que no sean cuatro casos). 3. Por temporada: ≥ 6 de 8 en verde. 4. Cuota una muesca peor (la siguiente de Bet365 por debajo): ROI > 0. 5. Cierre con 0,90: ROI > 0. 6. Cierre pagado al valor justo de la media del mercado de cierre: ROI > 0 (si falla, todo depende de la fórmula de la casa). 7. Placebo: la misma señal en cuotas ≥ 15 de OTRA casa (media del mercado contra su cierre). 8. Ganancia al año con 50 €.
Falla 6 → no se activa sin saber qué paga Bet365 de verdad.

## Resultado de B y C, y anexo A2 (escrito antes de abrir Kalshi)
C (partidos, 51.466 entradas): 245 variantes, 0 pasan. B (Polymarket, 1.649 eventos): 154 variantes, 0 pasan; a > 90 días y cuota 25-50, 62 de cada 100 llegan a 1,5× y a precio medio sale positivo, pero con la horquilla pierde.
**A2, órdenes puestas:** se deja una orden de compra al precio de compra ajeno del día; se cumple solo si AL DÍA SIGUIENTE alguien vende a ese precio o menos (mínimo de venta ≤ orden); si no, se anula. Salida con orden puesta a 1,5× / 2× / 3×, desde el día después de entrar. Comisión de orden puesta: un cuarto. Mismas fases, tramos y listón que A. Cumplirse justo cuando baja es el riesgo de esta vía, y queda medido.
## Anexo D3: otros deportes (escrito antes de mirar)
Cuota de salida frente a cierre de la MISMA casa (ESPN) en el ganador: NCAAF, NCAAB, NBA, NHL, MLB, NFL. Tramos 3-5, 5-8, 8-15, ≥ 15. Se informa de la ganancia al cerrar con 0,95. Pista a seguir solo si ≥ +3 % con z ≥ 3 y n ≥ 200.
**Resultado de A2 en Polymarket:** 16 variantes con muestra, 0 pasan. A menos de 90 días pierde entre un 7 % y un 43 % con salida puesta; a más de 90 días ronda el cero, con 3× +27 % en cuota 25-50 (75 eventos, z 2,2), sin muestra para repartir en fases.
**D3:** no se hace: los datos guardados no traen la cuota de salida del ganador.
## A3, justo al revés (escrito antes de abrir Kalshi; en Polymarket ya se ve que los candidatos a cuota alta pierden un 13-44 % a precio medio a menos de 90 días)
Comprar el «NO gana» pagando la horquilla (1 − precio de compra ajeno) y esperar al final, mismos tramos, tipos, días y condiciones, mismas fases y mismo listón salvo el ROI: CIEGO ≥ 2 % con z ≥ 2 (son cuotas de 1,03-1,25). Se da también el ROI al año, porque el dinero queda parado. Aprueba en Kalshi y mismo signo en Polymarket.
**Resultado de A3 en Polymarket:** acierta 85-99 %, ROI entre −2,6 y +1,7 %; 22 variantes, 7 pasan las dos primeras fases y ninguna llega a z 2 con muestra en la última. Falta Kalshi.
**Resultado de D2 (Bet365, cuota ≥ 15 y ≥ 3 % por encima de la media del mercado):** cerrando antes de empezar ENTRENO +16,2 %, ELEGIR +10,4 %, CIEGO +7,1 % (n 63, z 2,7). Total +12,1 % (n 239, z 5,6), 8 de 8 temporadas en verde, mediana +6,2 %, con 0,90 +6,2 %, al valor justo de Pinnacle +6,1 % (a ciegas −0,7 %). **Falla la 4: un escalón peor de cuota, −0,9 %.** Unas 32 al año. Papel: se recalcula solo con los ficheros de football-data (previa y cierre de Bet365).

**Kalshi, aviso antes de dar resultado:** la primera pasada daba +25/+34 % esperando al final a 3-7 días. Es un error de la muestra: la descarga iba de más a menos volumen FINAL y se cortó por tiempo, así que los hándicaps y totales que entraron son los que acabaron cerca del resultado. Corrección: solo entradas en las que el volumen YA acumulado al entrar supera el corte de volumen de su tramo de descarga (esas habrían entrado en la muestra pasara lo que pasara después). Mismas variantes y mismo listón.

**Resultado en Kalshi, ya corregido (1.524 eventos, 27.981 entradas):** comprar y cerrar, 189 variantes: 2 pasan ENTRENO + ELEGIR (golf 3-7 días a cuota 5-8 esperando al final, que es la misma dos veces) y a ciegas dan −47,7 %: **0 aprueban**. Cuota 25-50 a más de 90 días: 52 de cada 100 llegan a 1,5×, 45 a 2× y 32 a 3×, y aun así el neto es −32 / −22 / −15 %. Órdenes puestas (A2): 36 variantes, 0. El NO (A3): 27 variantes, 2 pasan y a ciegas −1,3 % y +0,8 % (z 0,90): 0 aprueban.
**Mismo signo que en Polymarket. Idea cerrada en mercados de predicción.** Solo queda en papel D2 (Bet365, cuota ≥ 15 por encima de la media).
