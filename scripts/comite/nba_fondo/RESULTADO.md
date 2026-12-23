# NBA a fondo (22-23/12/2026): ninguna ventaja aprobada

**Conclusión.** 1.917 variantes, 1.052 con muestra suficiente. Pasan ENTRENO+ELEGIR 17 (por azar se esperaban ~27) y **aprueban 0**
(por azar, sin corregir, ~1,3). No hay en la NBA nada comparable al viento de la NFL con los precios gratis disponibles. No se activa ningún pick.
Quedan tres reglas para seguir **en papel**, sin dinero.

## Protocolo
Está en `comun.py`, con las familias y los cortes fijados y subidos antes de mirar resultados (commit 5f35e69). Se añadieron después, y así consta:
los cortes de la temporada 2026-27 para los cuartos (antes de ver sus resultados), la familia «creador del precio» (antes de verla) y la variante
«ir con la noticia» (después de ver ENTRENO+ELEGIR de Polymarket; su CIEGO no se ha mirado).

- Fases: cierre 2007-26 al 50/25/25 %; ganador en directo ENTRENO < 1/1/26 ≤ ELEGIR < 1/4/26 ≤ CIEGO; resto ENTRENO < 1/3/26 ≤ ELEGIR < 1/7/26 ≤ CIEGO (temporada 2026-27).
- Aprobar: CIEGO con ROI > 0, z > 1,65 agrupado por partido, n ≥ 80 y p < 0,05/K (K = variantes del bloque que llegan al ciego).
- Precio: Kalshi, compra/venta real de cada minuto + 0,07·p(1−p). Polymarket, primera compra real posterior a la señal + 0,01 + 0,05·p(1−p).
  Casas: −110 o cuota de cierre real. Directo: hora real de la jugada + 60 s (Polymarket) o + 60-120 s (Kalshi).
- No se filtra por volumen final. Jugador que no juega: se liquida como lo hizo el mercado; el ~3 % de props sin ficha del jugador en ESPN (inactivos) queda fuera.
- Antes de tener el último de los 8 trozos de Kalshi se hizo una pasada de comprobación del código; solo se leyeron errores, recuentos y el Brier de ENTRENO+ELEGIR.

## Qué era nuevo
Props de jugador con precio de compra real; parte oficial de lesiones con su hora de publicación; directo con marcador, reloj, faltas de la estrella y parciales;
modelo de directo ajustado con 2020-24 contra el precio; 1.ª parte, cuartos y total por equipo; incentivos con la clasificación reconstruida;
eliminatorias por número de partido y total contra lo anotado en la serie; Copa NBA; ciudades de ocio, fiestas y cambio de hora; órdenes límite en Polymarket.

## Resultados por bloque
| Bloque | Datos | Variantes (evaluables) | Llegan al CIEGO (azar) | Aprueban |
|---|---|---|---|---|
| C cierre: incentivos, eliminatorias, serie, fiestas, ocio | 24.731 partidos | 143 (113) | 0 (2,9) | 0 |
| C10 Copa NBA | 268 partidos | 21 (12) | 0 (0,3) | 0 |
| D1 ganador en directo, Polymarket | 2.870 partidos, 10,7 M operaciones | 66 (54) | 0 (1,4) | 0 |
| D2 modelo contra precio, Polymarket | 554.003 precios | 84 (53) | 1 (1,3) | 0 |
| D3 total y hándicap en directo, Kalshi | 1.840 partidos | 114 (74) | 0 (1,9) | 0 |
| D4 modelo contra compra real, Kalshi | 1.840 partidos | 84 (83) | 0 (2,1) | 0 |
| P props antes del partido, Kalshi | 155.798 props, 1.483 partidos | 290 (230) | 1 (5,8) | 0 |
| P props antes del partido, Polymarket | 141.586 props, 1.380 partidos | 290 (75) | 1 (1,9) | 0 |
| L parte de lesiones | 1.085.314 líneas de 14.647 partes | 184 (116) | 0 (2,9) | 0 |
| Q 1.ª parte y total por equipo | Kalshi y Polymarket | 228 (76) | 0 (1,9) | 0 |
| R cuartos y mitades (solo oct-dic 2026) | ~417 partidos | 164 (50) | 0 (1,3) | 0 |
| M orden límite, Polymarket | 13 mercados | 249 (116) | 14 (2,9) | 0 |

Kalshi y Polymarket cotizan los mismos partidos: sus variantes repetidas no son pruebas independientes.

### Lo que llegó al CIEGO (ROI · n · z)
| Variante | ENTRENO | ELEGIR | CIEGO |
|---|---|---|---|
| Kalshi: puntos, titular del que pierde por ≥10, Menos | +8,6 % · 256 · 1,33 | +8,3 % · 432 · 1,77 | **−10,5 % · 302 · −1,64** |
| Polymarket: puntos, proyección ≥0,10 sobre el precio, Más | +19,3 % · 37 · 1,14 | +34,1 % · 88 · 2,18 | **−0,5 % · 135 · −0,05** |
| Polymarket: total en directo, Menos, modelo ≥0,03 | +39,4 % · 59 · 1,65 | +47,6 % · 70 · 2,03 | **+5,4 % · 39 · 0,33** |
| Orden límite contra el «Más» de asistencias | +20,6 % · 731 · 3,61 | +9,0 % · 2.013 · 2,77 | **+6,1 % · 2.368 · 1,86** (no pasa la corrección, K = 14) |
| Orden límite contra el «Más» de puntos | +16,4 % · 1.302 · 3,91 | +8,9 % · 3.495 · 3,31 | **0,0 % · 5.498 · −0,01** |
| Orden límite contra el «Más» de rebotes | +15,3 % · 728 · 2,72 | +5,0 % · 1.994 · 1,57 | **+0,2 % · 2.693 · 0,08** |

Las otras 11 de órdenes límite también fallan (`salida_creador.txt`).

## Qué se aprende
- **El sesgo hacia el «Más» en props existía, pero el coste se lo come.** En la línea principal de Kalshi (ENTRENO/ELEGIR), el «Más» pierde
  −9,5/−11,0 % en puntos y −17,9/−13,3 % en triples; el «Menos» queda en −4,6/−0,7 % y +0,8/+2,5 % (z < 1,1). Quien ponía el precio en Polymarket
  ganaba; en 2026-27 esa ganancia ha desaparecido en puntos y rebotes.
- **La baja de una estrella no regala el «Más» de los compañeros:** en Kalshi, con el parte ya publicado, da −6 % a −20 % según la estadística.
- **La noticia llega antes que el parte.** En 28 bajas medibles en Kalshi, el equipo ya había caído 4,1 ¢ a la hora impresa en el parte; en los 40 min siguientes cae 1,3 ¢ más. Muestra pequeña.
- **Directo:** remar contra el líder pierde entre −37 % y −75 % con ventajas de ≥20 antes del último cuarto; ir con el líder queda cerca de cero.
  El punto medio de Kalshi acierta más que nuestro modelo (Brier 0,179 contra 0,182 en ganador; 0,176 contra 0,181 en total).
- **«Hándicap favorito en directo 0,6-0,8»**, celda en «vigila» del estudio de Polymarket: no se ha repetido como regla exacta. El modelo sobre hándicap en directo,
  que incluye ese tramo de precio, no pasa.

## Para seguir en papel, sin dinero
1. **Ir con la noticia de última hora.** Jugador con ≥20 puntos de media (media ponderada previa, semivida de 12 partidos) que jugó en los últimos 21 días. Entre 90 y 10 min
   antes de la hora prevista, el parte oficial lo pasa a «Out» (→ contra su equipo) o de «Questionable/Doubtful» a «Available/Probable» o fuera de la lista (→ a favor).
   Comprar 10 min después de la hora del parte, ganador o hándicap principal; una por partido.
   Kalshi, ganador: +1,3 % (n 164, z 0,17) y +26,2 % (n 66, z 1,64); hándicap: +1,7 % (z 0,23) y +20,6 % (z 1,81). Polymarket: +5,9/+15,4 % y +4,0/+10,0 %.
   No pasa ENTRENO, por eso no se miró el CIEGO. Unas 27 al mes. En Bet365/Betfair: «Ganador del partido» o «Hándicap (incl. prórroga)».
2. **Orden límite contra el «Más» de asistencias en Polymarket.** Antes del partido, comprar «Menos» a 1 céntimo mejor que la mejor oferta vigente, en T−6 h, T−2 h y T−30 min.
   La prueba supone que nuestra orden se habría llevado la primera compra real de ≥10 participaciones; la cola real puede ser peor. Miles de órdenes pequeñas al mes. Sin equivalente en Bet365.
3. **Menos puntos en el 1.er cuarto.** Kalshi, línea más cercana al 50 %, 10 min antes: +3,8 % (n 207, z 0,59) y +14,3 % (n 110, z 1,60). No pasa ENTRENO; CIEGO sin mirar.
   Unas 200 al mes. En Bet365: «1.er cuarto – total de puntos».

Criterio propuesto en los tres: decidir a los 200 picks (el 2, a los 3.000) y solo con z > 2.

## Qué no se ha podido probar
- Precio de Bet365 y Betfair: no hay histórico gratis permitido. Smarkets solo da precio actual por su API, sin histórico NBA.
- Cuartos y mitades por equipo: solo existen desde octubre de 2026. Mitades por equipo y 2.ª parte de Polymarket no se analizaron.
- Lesión o expulsión de la estrella durante el partido: ESPN no la marca con una hora fiable. Edad de los veteranos: se usó ≥34 min de media en segundo día seguido.
- Partido 7, antes del All-Star y sede neutral: muestra insuficiente. La temporada 2019-20 no entra en la parte de clasificación.
- Primeras noticias en redes: prohibido y sin hora fiable; solo se usa el parte oficial.
- Potencia: con 60-160 casos por fase, como en las noticias, solo se vería una ventaja muy grande (≥15-20 %). Cero aprobadas no demuestra que no exista una pequeña.

## Reproducir
Datos: `.github/workflows/nba-fondo.yml` (`espn.py`, `kalshi_lista.py`, `kalshi_velas.py`, `lesiones.py`), release `nba-fondo`; cierre, de `../nba_estructural/base_nba.py`;
operaciones de Polymarket, de la release `poly-operaciones` de este repositorio; jugada a jugada 2020-24, de Hugging Face (`cdechoch/nba-data-archive`, Apache-2.0).
Orden: `tabla_espn.py`, `tabla_lesiones.py`, `tablas_kalshi.py`, `poly_prep.py`, `modelo_directo.py`, `jugadores.py`; después `cierre`, `directo_*`, `props`, `noticias`, `partes`, `cuartos`, `creador`. Salidas completas en `salida_*.txt`.

## Filas propuestas para la app (merc-data)
Mismo formato de 5 campos que ya usa la app. La fila actual «NBA 1.ª parte / cuartos» (registra, «Sin cuotas antiguas gratis») queda superada por la 4.ª y la 5.ª.

```json
[
 ["Baloncesto", "NBA: Props de jugador antes del partido (puntos, rebotes, asistencias, triples, robos, tapones)", "no", "297.384 precios reales de Kalshi y Polymarket, nov 2025 - dic 2026", "El «Más» pierde alrededor de un 10 %, pero el «Menos» tampoco gana tras el coste. 580 variantes, 0 aprobadas"],
 ["Baloncesto", "NBA: Ir con la noticia de última hora: estrella baja o confirmada en los 90 min previos", "vigila", "230 noticias con la hora del parte oficial, Kalshi y Polymarket", "+1 % y +26 % en las dos primeras fases (z 0,2 y 1,6): no llega al examen a ciegas. Solo en papel, unas 27 al mes"],
 ["Baloncesto", "NBA: Directo: remontadas, ventajas grandes, parciales, faltas de la estrella, final del partido y prórroga", "no", "2.870 partidos en Polymarket y 1.840 en Kalshi con marcador y reloj reales", "348 variantes, 0 aprobadas. El precio de Kalshi acierta más que nuestro modelo"],
 ["Baloncesto", "NBA: 1.ª parte y total por equipo antes del partido", "no", "Kalshi y Polymarket, oct 2025 - dic 2026", "228 variantes, ninguna llega al examen a ciegas"],
 ["Baloncesto", "NBA: 1.er cuarto: menos puntos", "vigila", "317 partidos de Kalshi, oct - dic 2026", "+4 % y +14 % (z 0,6 y 1,6): no pasa la primera fase. Solo en papel"],
 ["Baloncesto", "NBA: Final de temporada, eliminatorias por nº de partido, Copa NBA, fiestas y ciudades de ocio", "no", "24.731 partidos con línea de cierre, 2007-2026", "164 variantes, ninguna llega al examen a ciegas"],
 ["Baloncesto", "NBA: Orden límite contra el «Más» de asistencias (solo Polymarket)", "vigila", "5.112 órdenes simuladas sobre compras reales", "A ciegas +6 % (z 1,86), pero no supera la corrección por número de pruebas. En puntos y rebotes ya es 0 %. Solo en papel"]
]
```
