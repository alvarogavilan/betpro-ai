# «Sustituto+» (bet365.es y Betfair.es): protocolo escrito el 25/12/2026, antes de ver ningún resultado con cuota
**Oferta.** En mercados de jugador con el icono, si sustituyen a tu jugador la apuesta pasa a su sustituto directo con la misma cuota.
**Hipótesis.** El tiempo que juega el suplente es gratis si la cuota se calcula solo con el titular. Se prevé: hay titulares que salen siempre hacia el 60.
**Datos.** Cuotas reales de DraftKings por ESPN (ago-dic 2026; rama futbol-derivados-datos). Tiros, tiros a puerta, faltas, goles y cambios por jugador: resumen de ESPN. DraftKings es la referencia de precio, no Bet365.
**Reglas de medida.** Solo titulares. Mercados: tiros a puerta, remates, faltas cometidas, faltas recibidas (1+, 2+, 3+), goleador, tarjeta.
 1. Liquidación A (prudente): gana si el titular llega a la línea, o si el sustituto llega él solo a la línea completa.
 2. Liquidación B: se suman los dos. Solo informa; con 1+ las dos coinciden.
**Periodos.** ENTRENO < 1/10/2026 · ELEGIR 1/10-14/11 · CIEGO desde 15/11. Previsión de la subida solo con partidos anteriores del jugador y del equipo.
**Aprobado** si con la liquidación A el rendimiento a cuota DraftKings es > 0 en los tres periodos y z ≥ 1,65 en CIEGO con n ≥ 100 (errores agrupados por partido).
Si no llega por el margen de DraftKings, se publica la cuota mínima: 1,03 / probabilidad con sustituto.

## Añadido el 25/12/2026, tras ver que la regla sola no aprueba a cuota DraftKings
**Modelo + regla.** Por jugador: ritmo por 90 min (encogido hacia su posición), minutos que suele jugar, rival y campo, más lo que aporta el suplente. Se combina con la cuota en una regresión ajustada solo en ENTRENO.
Se apuesta si probabilidad × cuota ≥ umbral (1,00 / 1,05 / 1,10 / 1,20); el umbral se elige en ELEGIR por mercado (z máximo, n ≥ 60) y CIEGO se mira una vez. Se prueba con la cuota de apertura y con la última, y con liquidación A y B.
