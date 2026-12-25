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

## Papel hacia delante, congelado el 25/12/2026 (papel.py, jugadores-proximos.yml)
Motivo: fueras de juego por jugador, última cuota, umbral 1,05: ENTRENO +27,0 % (n 135), ELEGIR +73,9 % (n 66), CIEGO +75,8 % (n 32, z 1,13). NO aprueba (se exige z ≥ 1,65) y sale de probar muchos mercados. A cuotas de 6 a 16 sin Sustituto+ pierde (−22,4 %), y no está confirmado que ese mercado tenga Sustituto+.
- **Principal:** fueras de juego, probabilidad × cuota ≥ 1,05, pesos.json fijo (hasta 30/09/2026), probable titular (3 de los 5 últimos).
- **Vigilancia:** los otros mercados con el mismo umbral; ya fallaron a ciegas y solo se siguen.
- Se liquida a cuota DraftKings, con y sin Sustituto+. Nula si no juega; si entra de suplente, cuentan solo sus números.
- **Examen:** 01/04/2027, o antes con 150 cerradas de fueras de juego. Aprueba si rinde > 0 con z ≥ 1,65, también SIN Sustituto+ salvo que se confirme que lo tiene. Nada va a Telegram antes.

## Bet365 frente a DraftKings (un partido, 25/12/2026)
Aston Villa – Leeds, cuota Bet365 / DraftKings. Gol: Jackson 2,37 / 2,30, Wilson 4,00 / 4,70, McGinn 4,75 / 7,50. Asistencia: 6,50 / 8,00, 6,00 / 5,50, 5,00 / 5,50. Media geométrica 0,87: Bet365 paga igual o menos. Solo seis cuotas; faltas y remates sin comparar.

## Segundo examen a ciegas: 10/03 a 31/07/2026 (escrito el 25/12/2026 ANTES de descargar)
ESPN conserva cuotas de jugadores de DraftKings desde alrededor de abril de 2026; no se habían usado (la descarga empezaba el 01/08; del Mundial había 104 partidos, que se excluyen aquí por haber estado en ELEGIR/ENTRENO).
- **Única hipótesis principal:** fueras de juego, titulares, última cuota, pesos.json sin tocar, probabilidad × cuota ≥ 1,05, liquidación A. Historia de cada jugador desde el 01/12/2025.
- **Aprueba** si rinde > 0 con z ≥ 1,65 (agrupado por partido) y n ≥ 60. Se da también sin Sustituto+; si solo gana con Sustituto+, no se puede usar hasta confirmar que ese mercado lo tiene.
- Secundario, sin valor de prueba: umbral 1,00 y los demás mercados con sus pesos.

**Resultado del segundo examen (25/12):** 74 apuestas, +27,6 % con Sustituto+ (z 0,74), −12,8 % sin él. NO aprueba.

## Modelo 2: quién entra por quién (escrito antes de mirar resultados)
La casa pone el precio por el titular; el suplente previsible puede ser mucho más ofensivo. P = 1 − (1 − titular)(1 − suplente). Titular: cuota + ritmo propio. Suplente: ritmo de los jugadores que en los 8 últimos partidos entraron por él (peso 3) o por su puesto (peso 1), sin contar a los que hoy son titulares, y minutos que suele dejar.
- APRENDER abr–sep 2026 · ELEGIR 01/10–14/11 · CIEGO 15/11–21/12 (ya usado con el modelo 1, así que un aprobado aquí exige además papel nuevo).
- 8 mercados × umbral 1,00/1,05/1,10 elegido en ELEGIR (n ≥ 60, z máximo). Aprueba con ELEGIR > 0 y CIEGO z ≥ 1,65.
