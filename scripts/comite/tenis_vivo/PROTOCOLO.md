# Tenis en directo: lo que se ve en la pista y el precio no cuenta (protocolo escrito ANTES de mirar resultados, 26/12/2026)

## Lo ya probado (no se repite)
Break / salto, 1.er set ganado o perdido por el favorito, empieza el 3.er set, rematar, líder a 0,90, velocidad de pista contra el total previo,
retiradas, y cansancio ANTES del partido (`tenis_fondo`, `directo_mundial`, `tenis_abandono`). Aquí solo entra información nueva: el marcador del set,
el reloj, la edad, el calor, la memoria del jugador y la memoria del torneo, medidos en el momento de comprar.

## Datos
- Operaciones reales de Polymarket (64.480 partidos, oct-2025 a dic-2026) con el estado de cada jugador antes del partido (`tenis_fondo/estado.py`).
- Marcador por sets: Polymarket; si falta, fichero de resultados ATP/WTA 2025-26 y Sackmann (hasta 2/6/2026).
- Hora real del final de cada set: cierre del mercado «gana el set N» de Kalshi o, si no hay, primera operación ≥ 0,98 del mercado del set en Polymarket.
- Kalshi con el libro minuto a minuto (muestra al azar de 21.988 mercados): solo para REPLICAR lo que pase.
- Historia para la memoria de cada jugador: Sackmann 1991-2026. Punto a punto: Match Charting Project (el de Grand Slam y el general ya no están: 404).
- Calor: temperatura horaria por sede (`tnf__tiempo_tenis.json.gz`).

## Precio
Primera compra real de ≥ 5 $ entre 1 y 6 minutos DESPUÉS de la señal + 1 céntimo + comisión 0,05·p(1−p); 0,02 ≤ p ≤ 0,98. Un anulado paga 0,50.
Una apuesta por partido y variante.

## Fases (las mismas de `tenis_fondo`)
ENTRENO < 1/7/2026 ≤ ELEGIR < 1/10/2026 ≤ CIEGO. El CIEGO se imprime una sola vez y solo para lo que tenga z > 1 en ENTRENO (n ≥ 60) y en ELEGIR (n ≥ 40).
Aprueba: ROI > 0 y z ≥ 2,4 en CIEGO con n ≥ 100, y robustez (umbrales vecinos, sin los mejores torneos, cuota un 3 % peor, 500 repartos al azar).
Aviso: el tramo de CIEGO ya lo abrió `tenis_fondo` para otras 13 reglas; ninguna de aquí se ha mirado.

## Señales
«Previo» = mediana de las últimas 15 operaciones en [−60, −1] min; favorito = previo ≥ 0,55. Grupos: principal (ATP, WTA, Grand Slam), menor (Challenger, WTA 125, clasificación), ITF.

**A. Al acabar el 1.er set**
- A1 favorito lo pierde en el desempate → favorito: todos / hombres / mujeres / hombres en pista rápida o cubierta / favorito que gana ≥ 80 % de sus saques / principal / menor.
- A2 favorito lo pierde por 0-6, 1-6 o 2-6 → favorito y → no favorito: todos / hombres / mujeres.
- A3 favorito lo gana en el desempate → favorito y → no favorito.
- A4 set de 6-0 o 6-1 → ganador y → perdedor: hombres / mujeres.
- A5 cuerpo: el perdedor del set jugó ayer 3 sets y el otro no → ganador; el ganador del set jugó ayer 3 sets y el otro no → perdedor; diferencia de edad ≥ 7 años → el joven, si perdió el set / si lo ganó; set de ≥ 55 min y ≥ 7 años → joven.
- A6 calor ≥ 30 °C al aire libre: → ganador del set / → perdedor / ≥ 5 años → joven.
- A7 favorito pierde el 1.er set → favorito y → no favorito, según superficie (tierra, dura, hierba) y ronda (1.ª del torneo / 3.º partido o más).

**B. Con 1-1 en sets (al mejor de 3)**
- B1 más juegos ganados en total, diferencia ≥ 3 y ≥ 5 → el que domina y → el otro; además, el que domina pero acaba de perder el 2.º set.
- B2 → ganador del 2.º set y → perdedor: hombres / mujeres.
- B3 cuerpo: solo uno jugó ayer 3 sets → el fresco; ≥ 2 partidos más en 4 días → el fresco; edad ≥ 5 y ≥ 8 años → joven; dos sets de ≥ 100 min y ≥ 5 años → joven.
- B4 calor ≥ 30 °C → joven (≥ 3 años); → favorito.
- B5 favorito y no favorito por grupo (principal, menor).
- B6 parón (lluvia, médico, techo): 2.º set a ≥ 7 minutos por juego → ganador del 2.º set y → perdedor.

**C. Memoria (media encogida de resultado − esperado, solo días anteriores)**
- C1 jugador que remonta (gana tras perder el 1.er set más de lo que dice su Elo; encogido con 20 partidos): quinto mejor → él; quinto peor → el rival.
- C2 lo mismo con el set decisivo (al 1-1): diferencia entre los dos, quinto extremo → el mejor.
- C3 el que cierra partidos tras ganar el 1.er set: quinto mejor → él; quinto peor → el rival.
- C4 torneo de esta semana: resultado del favorito − precio previo (encogido con 10): ≥ +0,03 → favorito; ≤ −0,03 → no favorito; al acabar el 1.er set y también en el minuto 30 (este último con ITF incluido).
- C5 torneo: juegos por partido − línea → más / menos juegos tras el 1.er set; torneo: partidos a 3 sets − precio → más / menos de 2,5 sets tras el 1.er set. Umbral: tercio extremo.

**D. Todo junto**: regresión logística entrenada SOLO con partidos de 2025 y su cuota de cierre (previo, marcador del set, desempate, sexo, superficie, edad, cansancio, memoria). Se compra si probabilidad − coste ≥ 0 / 0,02 / 0,04, al acabar el 1.er set y al 1-1: todos / principal / menor.

**E. Dobles**: al 1-1 se juega un supertanteo; si hay muestra, → no favorito y → favorito en el minuto 60 y 80.

**F. Punto a punto (solo medir, sin apostar)**: quién saca primero en el set decisivo y quién ha ganado más puntos aunque pierda el set, contra lo esperado; y si el precio lo cuenta en los partidos cruzados.

Sin datos: pausa médica exacta, techo que se cierra y porcentaje de primeros saques en directo de todos los partidos (solo los anotados a mano).
Umbrales de quintos y tercios: calculados en ENTRENO y fijos después. Se cuenta todo lo que se pruebe.

## Ampliación (escrita antes de tener los datos: libro por minuto de Kalshi de dobles, juegos y sets)
Precio: oferta de venta real (para el «no», 1 − demanda) de la primera vela cerrada ≥ 1 min después de la señal, diferencial ≤ 6 céntimos, 0,02–0,98, comisión 0,07·p(1−p). Una por partido y variante.
Mismas exigencias (z > 1 en las dos primeras fases; CIEGO una vez, z ≥ 2,4, n ≥ 100). Juegos y sets: mismas fechas. Dobles (casi todo desde agosto de 2026): fases por fecha 50/25/25 % de los partidos.
- **E dobles** (el 1-1 se decide en un supertanteo de 10 puntos, mucho más igualado que un set: el precio podría dar demasiado al favorito). Favorito previo ≥ 0,60.
  E1 minuto 45 / 60 / 75 / 90 × precio actual del favorito (0,10-0,35-0,50-0,65-0,80-0,95) → favorito y → no favorito. E2 min 60-90 e igualado (0,35-0,65), por circuito (ITF hombres, ITF mujeres, resto) → no favorito y → favorito.
  E3 favorito que cae a 0,20-0,40 antes del min 45 → favorito y → no favorito.
- **H juegos** tras el 1.er set: H1 modelo de juegos que faltan (entrenado con 2025: previo, marcador del set, sexo) con ventaja ≥ 0 / 0,03 / 0,06 → más y → menos; H2 set 7-6 → más / menos; set 6-0 o 6-1 → más / menos; H3 torneo con más / menos juegos de lo esperado (tercio extremo) → más / menos; H4 al 1-1 → más / menos. Línea más cercana a 0,50.
- **I 2.º set** tras el 1.er set: el favorito que perdió el 1.º → él / el rival (todos, hombres, mujeres); perdió en el desempate → él; perdió 0-6 a 2-6 → él; quinto que más remonta → él; ganador del 1.er set → él / rival.

### Corrección de cobertura (26/12, tras ver solo recuentos en H y ENTRENO/ELEGIR en E; el CIEGO sigue cerrado)
- Velas: un tramo largo con el mismo precio (se guardan solo la primera y la última vela) se daba por «hueco»; ahora vale si las dos coinciden.
- Dobles: casi ningún partido tenía libro estrecho antes de empezar (100 de 5.000). «Previo» pasa a ser el último punto medio con diferencial ≤ 0,10 entre −15 y +5 min.
- H juegos: Kalshi casi no tenía libro estrecho antes de julio (9 apuestas en ENTRENO). Sus fases pasan a ser 50/25/25 % por fecha, como los dobles. No se había visto ningún resultado de H.
