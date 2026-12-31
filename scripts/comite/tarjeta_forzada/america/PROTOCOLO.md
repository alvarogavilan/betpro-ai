# Tarjeta forzada en América (31/12/2026). Escrito y subido antes de ver ningún resultado
**Causa.** En Brasil la sanción llega con la 3.ª amarilla (ciclo corto) y se cumple en la misma competición. A quien lleva 2 le conviene verla si el siguiente partido de liga es fácil y el de después grande, o si la jornada que se perdería cae pegada a un partido de Libertadores o Sudamericana (descansa sin perderse nada).
**Datos.** ESPN 2019-2026 (workflow `tarjetas-america-datos`, release `biblioteca-datos`, `tarjamer__*.jsonl.gz`): bra.1, bra.2, arg.1 (y Copa de la Liga), col.1, mex.1, usa.1, Libertadores, Sudamericana; Copa do Brasil solo como calendario. Nadie ha mirado estos datos para esto: son prueba limpia de una idea construida con Europa.
**Reglamento usado** (el contador vuelve a empezar tras cada sanción):
| competición | amarillas | cuenta |
|---|---|---|
| Brasil A y B | 3 | cada serie de 3, toda la temporada, sin ponerse a cero |
| Argentina | 5 | se borra al acabar cada torneo (Apertura, Clausura, Copa de la Liga…) |
| Colombia | 5 | por torneo (semestre) |
| México | 5 | por torneo; se borra antes de la Liguilla |
| MLS | 5, luego 8, 11, 13 | por temporada; resta una cada 5 partidos seguidos limpios (máx. 3 veces) |
| Libertadores y Sudamericana | 3 | por edición; la limpieza de rondas es dudosa: solo hasta el final de grupos |

La doble amarilla no suma a la serie. **Comprobación del reglamento sin mirar la hipótesis:** quien llega al umbral debe faltar al partido siguiente en ≥ 85 % de los casos; con otro número de amarillas, no. La liga que no lo cumpla se corrige por reglamento o se excluye, y se dice.
**Definiciones.** *Apercibido* = le falta una. *Grande* = rival en el 20 % de más Elo de la liga ese día (Elo propio, solo partidos anteriores, arranca en 1500, primer año solo para calentar cuando haya < 10 partidos del club); *fácil* = mitad de abajo. *Equipo grande* = el suyo está en el 20 % de arriba. Los dos partidos siguientes han de ser del mismo torneo.
**Situaciones** (todas con apercibido):
- S1: siguiente fácil y el de después grande → más.
- S2: siguiente grande → menos.
- S3: todos los apercibidos.
- S4: el siguiente partido de liga cae a ≤ 4 días (antes o después) de un partido de Libertadores/Sudamericana de su club → más. Para Brasil A, Argentina y Colombia. S4b: solo si ese partido es de eliminatoria.
**Ventanas.** T = todo el partido, titulares. D70 y D80 = en el campo y sin tarjeta en ese minuto → la ve desde ahí (añadido incluido).
**Esperado.** Regresión logística ajustada SOLO con los no apercibidos: tasa previa del jugador (encogida), su tasa en la temporada, posición, casa, fuerza de los dos, liga, año, jornada, media previa del árbitro; en D70/D80 además diferencia de goles en ese minuto, si salió de suplente y duración. Cociente = real / esperado, z con la varianza del modelo.
**Pruebas principales (tres, corrección de Holm):**
- P1: todas las ligas juntas, equipos grandes, S1, D70 (réplica exacta de lo mejor de Europa: ×1,80).
- P2: Brasil A, todos los equipos, S1, D70.
- P3: Brasil A, todos los equipos, S4, D70.
**Secundarias** (se cuentan todas): cada situación × {todos, grandes} × {T, D70, D80} × {cada liga, todas}. Una condición de marcador: su equipo va ganando en ese minuto.
**Fases por año:** ENTRENO 2019-22, ELEGIR 2023-24, CIEGO 2025-26. Una secundaria solo se mira en el ciego si en las dos primeras el cociente es ≥ 1,15 (o ≤ 0,87 en S2) y z > 1. La probabilidad prometida para el ciego sale de un modelo ajustado solo con 2019-24.
**Controles:** los mismos calendarios con otro número de amarillas (debe quedar en 0,90-1,10); reparto al azar de quién es apercibido entre los jugadores del mismo club y temporada (1.000 veces).
**Aprueba** solo con n ≥ 100, cociente ≥ 1,3 con z ≥ 3, controles limpios y ciego que lo repita, y calibración con error ≤ 10 %. El precio lo estudia otro agente: aquí se da probabilidad absoluta y cuota mínima (1/probabilidad, y con un 5 % de colchón).
**Aviso previo de potencia:** en Brasil A espero unos 1.000-1.500 casos de S1 en 8 años; un ×1,3 se vería, un ×1,1 no.

# Comprobación del reglamento y correcciones (31/12/2026, antes de calcular ninguna situación)
Ausencia en el partido siguiente tras la amarilla que completa la serie (con otro número: 8-20 %):
- Brasil A 97 / 93 / 87 % (3.ª, 6.ª, 9.ª); Brasil B 95 / 93 / 91 %; Libertadores 96 %; Sudamericana 94 %; Argentina 90 %. Se usan tal cual.
- México: 9-12 % en 2019-20 y 90-100 % desde el Apertura 2021. Los datos dicen que la sanción se aplica desde entonces: solo hay apercibidos desde julio de 2021; lo anterior queda como control.
- MLS: 91 % sin restas por buena conducta y 74 % o menos con ellas (mi cuenta de restas no es exacta). Se quitan las filas con restas.
- Copa de la Liga argentina: 2022 falla (57 %) y se quita; el resto, 90 %.
- Colombia: 79 % (84 % en la fase regular). No llega al 85 %: fuera de las pruebas conjuntas; se enseña aparte.
Por encargo del coordinador el peso va a las ligas donde Bet365/Betfair suelen tener tarjeta de jugador (Brasil A, Argentina, México, MLS, Libertadores/Sudamericana). Brasil B y Colombia, solo de apoyo.

# Resultado (31/12/2026)
23.078 partidos, 508.432 actuaciones. 3 pruebas principales y 149 secundarias. Los desgloses «solo jugables», por año, por liga y sin clubes de `cierre.py` se añadieron después, como descripción.
- **P1 (réplica de Europa) existe:** equipo grande, apercibido, siguiente fácil y después grande, desde el 70: ×1,83 (z 5,3; n 477), control 0,98, azar 0,0 %. Pero 2019-24 da ×2,03 y 2025-26 solo ×1,15 (z 0,5; n 110): **no se confirma en el tramo ciego**.
- **P2 (Brasil A, todos los equipos)** ×1,17, z 1,7: no pasa Holm; azar 23 %. **P3 (Brasil A, Libertadores cerca)** ×1,03: no hay nada.
- El ciclo de 3 no crea un efecto mayor: con todos los equipos, el apercibido brasileño ve las tarjetas de siempre (×1,00 en todo el partido, 2019-24). El efecto está solo en los equipos grandes.
- **Lo que mejor aguanta:** Brasil A, equipo grande, apercibido con cualquier calendario, desde el 70: ×1,39 (z 5,3; n 2.291); ciego ×1,45 (z 3,1; n 612), calibración −2 %. Acierto 10,4 %. El control del ciego queda en 1,12 (límite 1,10) y sale de 149 variantes: no aprueba del todo.
- **El acierto más alto:** Brasil A, equipo grande, S1, todo el partido: 32,6 % (n 193); ciego 32,7 % (n 49, menos de los 100 pedidos).
- Desde el 80: ×1,68 pero acierto 10 %, y el ciego ×1,26 (z 0,7).
**Nada aprueba para dinero.** En papel, a la espera de precios. Una limitación: varios apercibidos del mismo partido cuentan como casos sueltos, así que las z son algo optimistas. La Copa do Brasil no se analizó.
