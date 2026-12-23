# Aprender de los que ganan: especialistas ANTES del partido (escrito el 23/12/2026, sin mirar resultados)
**Por qué.** El estudio del 18/12 (29 % del historial) eligió ganadores por su beneficio total: ganan por velocidad en directo y no se les puede copiar. Aquí solo cuentan sus apuestas
previas al inicio, que sí dan tiempo a seguir, y se usa el 100 % del historial de Polymarket. Carteras siempre con seudónimo.
**Aciertos de cada cartera**, por deporte: compras de tomador antes del inicio, una nota por mercado y lado. Dos medidas: resultado (pago − precio) y cierre (último precio previo − precio pagado).
Cada mes se recalcula solo con partidos empezados al menos 7 días antes.
**Tipos.** A: resultado, n ≥ 30 mercados y z ≥ 2 · B: cierre, n ≥ 30 y z ≥ 3 · C: los dos con n ≥ 30 y z ≥ 1,5 · P (al revés): perdedores, n ≥ 30 y z ≤ −2 en resultado, y se apuesta contra ellos.
**Señal.** A −360, −60 y −10 min: carteras del tipo a favor de un lado menos en contra ≥ 1, 2 o 3. Ámbito: especialistas del mismo deporte, o de cualquiera. 4 × 3 × 3 × 2 = 72 variantes.
**Precio.** Primera compra real posterior a la foto (+30 s como mínimo), coste = precio + 0,01 + comisión. Una apuesta por partido: la de más carteras a favor.
**Fases.** Partidos de 2026 por fecha: ENTRENO 50 %, ELEGIR 25 %, CIEGO 25 %. Pasa: ROI > 0 y z > 1 en las dos primeras, n ≥ 100 y ≥ 50.
Aprueba: CIEGO ROI > 0, z > 1,65, n ≥ 50, Benjamini-Hochberg al 10 % y ROI > 0 al peor precio de los 2 min siguientes.

## Segunda parte (escrita tras ver que las 72 variantes fallan y antes de mirar esto)
Seguir la apuesta **en el momento**: cuando la 1.ª, 2.ª o 3.ª cartera especialista distinta (tipos A, B, C de su deporte) compra un lado, se compra en la primera operación real de ese lado
al menos 1 o 5 min después (máximo 60 min y siempre antes del inicio). Con cualquier importe o solo si la cartera puso ≥ 500 $. Todos los deportes juntos y cada deporte por separado.
Una apuesta por partido, la primera señal. Mismas fases y mismos requisitos. Se cuenta también cuántas pasarían por azar.

## Tercera parte (escrita tras ver que seguirles pagando más caro falla y antes de mirar esto)
Dejar una **oferta al precio que pagó el especialista** (en Betfair: «pedir cuota»), 1 minuto después y hasta el inicio. Se da por aceptada solo si después alguien vende ese lado ≥ 0,5 céntimos por debajo
(exigente: solo tocar el precio no cuenta). Si no se acepta, no hay apuesta. Coste: 5 % de comisión sobre lo ganado, como Betfair; se enseña también al 2 %.
Tipos A, B, C de su deporte × 1.ª o 2.ª cartera × cualquier importe o ≥ 500 $ × todos los deportes o cada uno. Mismas fases y requisitos (cierre a la par: z frente a 0).
Control: la misma oferta copiando al azar a una cartera NO especialista en los mismos mercados. Si el control gana igual, la ventaja sería de la oferta y no del especialista.
