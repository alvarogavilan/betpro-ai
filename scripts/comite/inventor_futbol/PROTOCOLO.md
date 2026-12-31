# Protocolo del inventor de fútbol (31/12/2026, escrito y subido ANTES de mirar resultados)
Se prueban 31 ideas de `IDEAS.md` con el lado YA fijado por la causa. Cada fila cuenta como una prueba.

## Paso 1: ¿se nota en el deporte?
- Partido: lo esperado sale de un modelo sin cuotas (goles a favor y en contra de cada equipo con olvido, Elo, liga, casa), ajustado en todos los partidos. Se mira resto de margen o de goles en la dirección anunciada. «Se nota» = z ≥ 2.
- Jugador (TM 2012-26): lo esperado sale de una logística con su tasa de goles anterior, posición, minutos previos, casa y fuerza de los equipos. Titulares. Cociente real/esperado y z.
## Paso 2: ¿lo descuenta la cuota?
- Partido: cierre de Bet365; si no hay, cierre de Pinnacle (1X2, 2012-19). Goles y hándicap antes de 2019: solo existe la media del mercado → se dice «estimada».
- Jugador: «Marca en cualquier momento» de DraftKings, ago-dic 2026, titulares. Se compara con TODOS los titulares de la misma banda de cuota (para saber si quita el margen) y se da la ganancia real.
## Variantes (lado fijado)
P01 empate; menos · P02 empate; menos · P03 más; en contra AH · P04 más; en contra AH · P05 en contra AH · P06 en contra AH · P07 en contra AH; más · P08 en contra AH · P09 en contra AH · P10 menos; empate · P11 en contra AH · P12 en contra AH; menos · P13 en contra AH; más · P14 menos · P15 a favor AH · P16 más; en contra del filial fuera (AH) · P17 menos; local AH · P18 en contra AH · P19 en contra AH · P20 en contra AH · P21 menos 1.ª parte · J01-J07 marca · E01-E03 solo paso 1 (no hay cuotas de directo). Total: 31 ideas, 41 filas.
Definiciones exactas en `partidos.py` y `jugadores.py` (constantes arriba del fichero), escritas con las de `IDEAS.md`.
- Titular habitual: ≥ 5 de los últimos 10 onces de liga. Portero titular: ≥ 60 % de los últimos 20 onces; suplente: otro distinto; tercero/debutante: no ha sido titular con el club en 365 días. Lanzador: quien marcó más de los últimos 5 penaltis del equipo en 400 días (mínimo 2); sustituto: el siguiente que haya marcado alguno en 3 años (en cualquier club) y es titular.
- Finales: última ronda de copa nacional, liga europea o supercopa. Parón: ≥ 10 días sin liga por fechas FIFA (sep, oct, nov, mar).
## Fases
ENTRENO jul-2012 a jun-2018 · ELEGIR jul-2018 a jun-2022 · CIEGO jul-2022 a dic-2026. Pasa al ciego: ROI > 0 y z > 1 en ENTRENO y en ELEGIR. Regla rara (< 100 casos por fase): ENTRENO + ELEGIR juntos con z ≥ 1,5 y ROI > 0 en los dos. El ciego se enseña solo de lo que pasa; del resto se enseña al final como dato, sin valor de prueba.
Aprueba: ciego con ROI > 0 y z ≥ 2 (n ≥ 100), o, si es rara, toda la familia z ≥ 2 con cuota real, paso 1 con z ≥ 3 y ciego en positivo. Después: cuota 3 % peor, sin los 3 mejores días, cortes vecinos.
DraftKings (5 meses): una sola fase; nada aprueba con 5 meses, como mucho «papel».
Último año: del 1/1/2026 al 31/12/2026 con 50 € por apuesta (TM llega a may-2026; se dice).
Se cuentan todas las filas y cuántas saldrían por azar.

## Resultado de ENTRENO + ELEGIR de las ideas de partido (31/12/2026) y examen ciego del campeón (escrito antes de abrirlo)
Pasa 1 de 30 filas: **P13, en contra del campeón en su primer partido tras ser campeón matemático** (paso 1: margen −0,52 goles, z 4,2). Lo esperable por azar con z > 1 dos veces es ~0,5. El resto se cierra.
Antes de abrir el ciego fijo las comprobaciones (`campeon.py`), todas «en contra al hándicap asiático, primer partido»:
- C1 ciego jul-2022 a dic-2026, 19 divisiones, cierre de Bet365. Es el examen.
- C2 confirmación nunca mirada: temporadas 2005-06 a 2011-12 (cuota media del mercado: estimada).
- C3 confirmación nunca mirada: ligas extra de todos contra todos (Brasil, China, Irlanda, Japón desde 2017, Noruega, Suecia, Rusia), solo 1X2: apostar a «empate o gana el rival» repartiendo entre las dos cuotas de cierre (Bet365; si falta, Pinnacle).
- Dosis: todos los partidos que le quedan al campeón; en 1.ª división y en inferiores; campeón favorito por ≥ 1 gol; en casa y fuera.
- Controles que deberían salir a cero: el líder con el título a tiro (≤ 3 jornadas) que aún NO lo tiene.
- Vecinas descriptivas: ascenso asegurado el partido anterior (sin ser campeón); descenso confirmado el partido anterior.
- Precio 3 % peor y sin los 3 mejores. Cuota temprana de Bet365 (viernes) además del cierre.

## Resultado de los jugadores y una pista nueva (31/12/2026; escrito ANTES de mirar la muestra de confirmación)
Ninguna idea de jugador pasa con cuota. Pero el grupo de REFERENCIA de J05, el **lanzador titular de penaltis** en el once, marcó ×1,22 lo que marcan otros a la misma cuota (n 544, z 3,8, ROI +2,4 % donde todo el mercado da −32 %). Es a posteriori: no vale sin confirmar.
Confirmación única (`lanzador.py`) en otra muestra que no he mirado: DraftKings mar-jul 2026 (Inglaterra 1 y 2, España, Italia y otras, MLS y otras), con la MISMA definición (quien marcó ≥ 2 de los últimos 5 penaltis marcados por su equipo desde dic-2025 y sale de titular → Marca). Pide: cociente ≥ 1,10 con z ≥ 2 frente a la misma cuota y ROI > 0. Se da con la última cuota y con la de apertura. Si no, papel o cerrada.
De paso, J02 con cuota: a ≤ 1 gol del máximo goleador en las 2 últimas jornadas de may-2026 (Premier, España, Italia). Saldrán muy pocos casos: descriptivo.

## Resultado final (31/12/2026): NO APRUEBA NADA; dos cosas a papel
Filas probadas: 33 de partido, 16 de jugador o directo (paso 1), 9 con cuota de jugador y 1 confirmación = 59, más cortes descriptivos. Al ciego llegó 1 (por azar, ~0,8 de 30 con z > 1 dos veces).
- **Lanzador titular de penaltis → Marca.** DraftKings, cuota real. Agosto-diciembre: ×1,22 frente a la misma cuota (z 3,3), +4,4 %. Confirmación abril-julio, no mirada antes: ×1,24 (**z 1,94; pedía 2,0**), +3,1 %. Juntas: 616 apuestas, 37,7 % de acierto, +4,0 % (z 0,66). Controles: la estrella que no los tira ×1,07 y −22,5 %. Falla por poco el listón y sin los 3 mejores jugadores da −1,0 %: papel. Los cortes «cinco grandes» (+10,5 %) y «cuota ≥ 3,5» están elegidos después de mirar.
- **Contra el campeón recién coronado.** El efecto deportivo existe (−0,50 goles, z −3,9), pero el ciego da +2,4 % (n 49, z 0,19), 2005-12 da −14,7 % y las ligas extra −5,2 %. Con cuota real, 2019-26: +18,6 % (n 82, z 1,93), por debajo de lo pedido. Papel.
- Se nota en el campo y la cuota ya lo sabe: portero suplente y tercer portero, sancionados, estrella vendida, 120 minutos, ≥ 6 cambios.
- Salen AL REVÉS de lo que se cree: el ex club (×0,96) y el estreno con club nuevo (×0,88).
- `P21`: las cuotas de 1.ª parte de DraftKings mezclan los lados Más y Menos en los datos; no se usan. En goles, la primera parte tras el parón no baja (+0,01).
- `P01`/`P02`: el empate que vale a los dos es rarísimo con definición estricta (25 en 14 años; 4 en grupos). `P02` «solo a uno le hace falta»: 44 % de empates en 32, pero 9-10 con cuota; no es la variante anunciada.
