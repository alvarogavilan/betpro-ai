# Fútbol · mercados derivados (22-23/12/2026) — resultado: 0 ventajas aprobadas

Protocolo en `PROTOCOLO.md` (escrito antes de mirar resultados). Córners, tarjetas de jugador, ambos marcan, total por equipo, 1.ª y 2.ª
parte, descanso/final, marcador exacto, goleador, otras líneas y hándicap asiático de cuartos, siempre con precio real.

**Precio nuevo que nadie había usado**
- Polymarket ANTES del saque: operaciones reales de fútbol → última compra ejecutable por lado en 576.135 mercados (2026).
- **DraftKings por la API pública de ESPN** (`/odds/100/propBets`): casa real, apertura y última cuota de córners (total, equipo, hándicap), tarjeta y
  goleador por jugador, partes, total por equipo… 6.522 partidos de 47 competiciones (jun/ago → 21/12/2026). Rama `futbol-derivados-datos`.
- Kalshi (ask real, 175.656 mercados de derivados), Smarkets (1.285 partidos, 9-22/12), football-data (AH de cuartos).

| Familia | Variantes | Evaluables | Pasan ENTRENO+ELEGIR (azar) | Aprueban (azar) |
|---|---|---|---|---|
| F1 Polymarket: calibración por mercado × lado × precio × antelación | 609 | 478 | 1 (12) | 0 (0,6) |
| F2 Polymarket: modelo de goles del 1X2+total → derivado | 249 | 158 | 1 (4) | 0 (0,2) |
| F3 Polymarket córners: modelo propio, favorito, ligas | 84 | 47 | 0 (1,2) | 0 |
| F4-5 Polymarket: ligas menores, femenino, selecciones, copas, Champions antes/después, parón, descanso, ascendidos | 731 | 542 | 2 (14) | 0 (0,7) |
| F6 Polymarket en directo: córners y goles por equipo si el favorito pierde/empata/gana | 227 | 85 | 0 (2) | 0 |
| F7 Smarkets: descanso/final, combinados, márgenes, marcador | 96 | 27 | 0 (0,7) | 0 |
| K Kalshi: todos los derivados | 289 | 137 | 0 (3,5) | 0 (0,2) |
| F football-data: 1X2+goles ↔ hándicap de cuartos (Bet365, Pinnacle, máxima, Betfair) | 162 | 127 | 5 (3) | 0 (0,2) |
| F8a DraftKings: calibración × 15 grupos | 1.745 | 1.129 | 0 (28) | 0 (1,4) |
| F8b DraftKings córners: residuo previo, incoherencias, movimiento | 84 | 59 | 0 (1,5) | 0 |
| F8c DraftKings goles frente a modelo (apertura) | 104 | 38 | 0 (1) | 0 |
| F8d DraftKings tarjeta de jugador y goleador, con árbitro | 30 | 11 | 0 (0,3) | 0 |
| **Total** | **4.410** | **2.838** | **9 (~72)** | **0 (~3,6)** |

Pasan muchas menos que por azar porque el margen (5-15 %) empuja todo hacia abajo: así se ve un mercado bien puesto y caro.

**Lo mejor (ninguna aprueba)**
| Regla | ENTRENO | ELEGIR | CIEGO |
|---|---|---|---|
| Favorito ≥75 %: «no empate al descanso» (Polymarket) | +5,3 % (n 130, z 1,1) | +7,6 % (n 69, z 1,2) | +0,1 % (n 38, z 0,0) |
| Equipo con Champions en ≤4 días: Más de 1,5 goles | +4,0 % (n 256, z 1,4) | +5,6 % (n 61, z 1,3) | −8,2 % (n 56, z −1,3) |
| Derivado barato frente al modelo ≥4 pts, 2-48 h antes | +13,3 % (n 304, z 1,4) | +13,1 % (n 129, z 1,2) | −10,9 % (n 101, z −1,0) |
| AH de cuartos del local a la mejor cuota, EV>2 % | +2,6 % (n 2.534, z 1,5) | +8,2 % (n 1.432, z 3,4) | +0,5 % (n 746, z 0,2) |
| Córners DraftKings, nuestro modelo ≥0,8 córners de diferencia (no pasa) | +18,8 % (n 84, z 1,9) | +4,0 % (n 123, z 0,5) | −16,4 % (n 118, z −1,9) |

**Lo que sí se aprende**
- Los precios están clavados: en Polymarket precio medio y frecuencia real difieren ≤1-2 puntos en casi todos los derivados. El modelo de goles
  (±1 punto de calibración en football-data) no mejora el precio lo bastante para pagar el coste.
- **No apostar nunca** a goleador (DraftKings −43 a −45 %, 4.492 partidos; Polymarket −23 a −32 %), tarjeta de jugador (−37 a −44 %, 1.702 partidos) ni marcador exacto
  (Polymarket −24 a −31 %): son los mercados más caros del fútbol. Córners: −5 % el Más, −10 % el Menos.
- Córners: el viento no los mueve (≥25 km/h: +0,04). La lluvia ≥2 mm sí un poco (+0,22, z 3,6), menos que el margen.
- Tarjetas: el árbitro pesa mucho (20 % más duro +0,34 por partido, z 12; 20 % más blando −0,43, z −16) y en mayo hay −0,37. **Total de tarjetas no
  tiene historial de precio gratuito**; solo Smarkets desde el 9/12 (223 partidos, horquilla de 10 puntos).

**Trampas encontradas**
1. La 1.ª pasada de F8c dio 8 «aprobadas» (+11 a +30 % a ciegas): comparaba la cuota de APERTURA del derivado con el modelo del CIERRE del 1X2. Con
   la apertura del 1X2 quedan 0. Script correcto: `f9b_sin_mirar_futuro.py`.
2. El registro de Smarkets NO guarda el resultado de las selecciones que mueren antes del final (marcador exacto, descanso/final, goles exactos): si se
   descartan salen +50/+109 % falsos. **`registro_mercados/comite_registro.py` tiene ese riesgo**: la selección que falta es perdedora si el mercado
   ya tiene resultado. Avisado, no tocado.
3. `lastUpdated` de ESPN va +3 h respecto al saque en el 97 % de los casos (reloj desplazado). El protocolo decía descartar lo posterior al saque; se
   trató como desfase de reloj, y esto es una desviación del protocolo. Apoyo: dentro de cada línea el cierre no predice el resultado mejor que la
   apertura (córners 0,06 y 0,06; ambos marcan 0,13 y 0,11), cosa imposible con cuotas en directo. No está confirmado por ESPN.

**Desviaciones del protocolo (hay que saberlas)**
- Kalshi: los cortes por fecha se cambiaron a 50/25/25 DESPUÉS de una primera pasada con los originales (casi todo caía en CIEGO y solo 9 variantes
  eran evaluables). Esa tabla ocultaba el ROI ciego, pero enseñaba precio y acierto medios de todas las fases. Su CIEGO no es del todo virgen.
- Smarkets estaba previsto «solo descriptivo»; se le pusieron cortes (14 y 18/12) al programar F7. Su tabla y algún listado de F8 enseñaron también el
  ROI ciego de variantes que no pasaban.
- F8c se ejecutó dos veces (trampa 1): la tabla cuenta solo la segunda; la primera son otras 104 variantes, inválidas.
- Nada de esto favorece a una regla: hay 0 aprobadas. Pero si alguien retoma Kalshi, Smarkets o DraftKings, necesita un CIEGO nuevo (desde 23/12/2026).

**En papel (hipótesis, sin dinero)**: árbitro con ≥20 partidos previos y media de tarjetas, frente a su liga y temporada, en el 20 % más bajo → «Menos
tarjetas»; en el 20 % más alto → «Más», línea principal de Smarkets a ≤80 min del saque. Se puede evaluar con el registro que ya existe, cruzando el
árbitro de football-data, cuando haya ≥60 partidos por lado. Bet365: Tarjetas → Total de tarjetas. No se ha montado nada.

**No se pudo probar**: total de tarjetas y descanso/final con años de historia; ascendidos (38 partidos); juveniles (48); campo grande o pequeño y derbis
(sin tabla fiable cruzada con precio); córners en directo con el favorito perdiendo (<80 partidos). **Fútbol sala y fútbol playa: sin precio
gratuito** en Kalshi ni Polymarket; en Smarkets la consulta dio error 400.

```json
[
 ["Fútbol", "Córners: total, por equipo y hándicap (modelo propio, favorito, ligas, viento)", "no", "DraftKings 4.749 partidos + Polymarket 1.421 cruzados (2026)", "0 aprobadas. Se pierde 5 % al Más y 10 % al Menos; el viento no cambia los córners"],
 ["Fútbol", "Córners y goles por equipo en directo cuando el favorito no va ganando", "no", "Polymarket feb-dic 2026, operaciones reales, 227 variantes", "Ninguna pasa entreno y elegir"],
 ["Fútbol", "Ambos marcan, total por equipo, 1.ª y 2.ª parte frente a un modelo de goles", "no", "Polymarket 17.436 partidos + DraftKings 6.412 + Kalshi", "0 aprobadas: los precios son coherentes entre sí"],
 ["Fútbol", "Descanso/final, márgenes y combinados", "no", "Smarkets 1.285 partidos, 9-22 dic 2026", "0 aprobadas (muestra corta)"],
 ["Fútbol", "Marcador exacto antes del partido", "no", "Polymarket 10.473 partidos 2026", "Se pierde del 24 % al 31 %"],
 ["Fútbol", "Goleador en cualquier momento", "no", "DraftKings ago-dic 2026 + Polymarket", "Se pierde alrededor del 44 %: evitar"],
 ["Fútbol", "Tarjeta de un jugador", "no", "DraftKings ago-dic 2026", "Se pierde del 37 % al 44 %: evitar"],
 ["Fútbol", "Total de tarjetas según el árbitro", "sindatos", "Efecto real en football-data (±0,4 tarjetas); precio solo en Smarkets desde el 9 dic", "Hipótesis en papel; falta historial de precio"],
 ["Fútbol", "Hándicap asiático de cuartos frente a 1X2 y goles", "no", "football-data 2019-26, 162 variantes", "5 pasan y todas fallan a ciegas (de −1 % a +1 %)"],
 ["Fútbol", "Femenino, copas, selecciones, ligas menores, antes y después de Champions, parones (derivados)", "no", "Polymarket y DraftKings 2026, 2.476 variantes", "0 aprobadas"],
 ["Fútbol sala y playa", "Cualquier mercado", "sindatos", "Kalshi, Polymarket y Smarkets", "Sin precio gratuito"]
]
```
