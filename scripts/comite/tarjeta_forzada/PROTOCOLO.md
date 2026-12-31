# Tarjeta forzada (idea del usuario, 31/12/2026; escrito antes de calcular)
Causa: con 4 amarillas en la liga, la 5.ª cuesta un partido. A un jugador le conviene verla cuando el partido SIGUIENTE (el que se perdería) es fácil y el de DESPUÉS es grande. Y le conviene evitarla si el siguiente es el grande.
Datos: Transfermarkt (copia pública), ligas donde la 5.ª sanciona: España, Inglaterra (hasta la jornada 19), Italia, Alemania, Portugal y Bélgica, 2012-2025. Jugadores con ≥ 45 minutos.
Lo esperado de cada uno: regresión logística con su tasa de amarillas anterior (encogida), liga, temporada, casa, jornada, fuerza de los dos equipos, minutos y número de amarillas que lleva. Rival grande = entre los 4 con más Elo de su liga ese día; fácil = mitad de abajo.
**Paso 1 (¿existe?).** Cociente real/esperado con 4 amarillas:
- G1: siguiente fácil y el de después grande → más (la jugada). G2: siguiente grande → menos. G3: todos los que llevan 4.
- Control: los mismos calendarios con 2, 3 y 5-7 amarillas; ahí no debe salir nada.
- Firma de forzarla: tarjetas del minuto 70 en adelante, y por perder tiempo, protestar o antideportivas.
**Paso 2 (¿se puede ganar?).** El mercado «tarjeta de un jugador» cobra mucho: apostando a todos se pierde alrededor de un 40 % en DraftKings. Hace falta un cociente ≥ 1,7 frente a la cuota para ganar allí. Solo si G1 ≥ 1,3 con z ≥ 3 y el control limpio se pasa a precios. Si no, se cierra.

# Resultado del paso 1 (31/12/2026)
535.624 actuaciones; mi cuenta de amarillas coincide con la oficial en el 99,3 %. G1 en general: 1,03 (z 1,1), igual que los controles: **no se nota**. G2: 0,97 (z −1,4). Pero en los equipos grandes (20 % con más Elo) G1 = 1,31 (z 4,1, n 809). Ese corte estaba en el código pero no en el protocolo: es una pista, no una prueba.
# Paso 1b (escrito antes de calcular): ¿es real en los grandes?
Mismos equipos y calendario con 2, 3 y 5-7 amarillas (control ≤ 1,10); por época (las tres > 1,1); por liga; quitando los 3 clubes que más suman; percentil por azar: repartir quién lleva 4 entre los jugadores del mismo club y temporada, 500 veces.

# Resultado 1b y 2 (31/12/2026): existe, pero no se puede cobrar
- Grandes con 4 amarillas, siguiente fácil y después grande: 1,31 (z 4,1); desde el minuto 70, **1,80 (z 5,7)**; por perder tiempo o protestar, 1,80. Épocas 1,20 / 1,43 / 1,34. Azar 0,3 %. Controles 0-2 y 5: 0,95-1,04; el 3 (1,11) y el 6 (1,16) rozan el límite de 1,10. Con el partido grande justo después: 0,86 (z −2,2), se cuidan.
- Precio: 22.071 cuotas de titulares en DraftKings, ago-dic 2026: −31,3 % apostando a todos; hace falta ×1,30 con cuota 2,5-3,5 y ×1,46 de media. La jugada da ×1,31, así que como mucho empata. Con precio y la situación completa solo hay 3 casos (33 contando a todos los equipos: −80 %).
- Pista, elegida después de mirar: jugadores de muchas tarjetas (≥ 0,25 por partido) en equipos grandes, ×1,51 (n 286, unas 20 por temporada). **En papel**; se repite con precios en junio de 2027.
