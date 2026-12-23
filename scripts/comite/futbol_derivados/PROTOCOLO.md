# Fútbol · mercados derivados: protocolo (escrito el 22/12/2026 ANTES de mirar ningún resultado)

**Lo que falta de verdad** (tras leer RESULTADOS.md y el registro mundial): todo lo que no es 1X2 / Más-Menos 2,5 / AH principal
al cierre y ANTES del partido. En Polymarket nadie ha mirado antes del saque: córners (total, por equipo, 1.ª/2.ª parte, primer
córner, par/impar), totales por equipo, resultado al descanso y de la 2.ª parte, primer equipo en marcar, ambos marcan (también por
partes), marcador exacto, goleador, tiros, asistencias, paradas. El laboratorio en directo solo miró totales y ambos marcan EN JUEGO.

**Fuentes con precio**
- P · Polymarket, operaciones reales (release poly-operaciones): 1,9 M de mercados de fútbol, feb→dic-2026. Precio = compra real de
  un tomador antes del saque (una venta del lado 0 a p es una compra del lado 1 a 1−p). Coste = p + 0,01 + comisión del mercado·p(1−p).
  SIN filtro por volumen final. Una apuesta por partido y variante; errores agrupados por partido.
- K · Kalshi (run kalshi-comite 9/12): mercados de fútbol con ask real de la vela previa y comisión 0,07·p(1−p).
- S · Smarkets (rama mercados-registro, desde 9/12/2026): córners, tarjetas, descanso/final… back/lay reales; muestra corta → solo describe.
- F · football-data (B365/Pinnacle cierre 2019-27): coherencia 1X2 + más/menos 2,5 ↔ hándicap asiático de cuartos con un modelo de goles.

**Fases (por fecha de saque)**
- P: ENTRENO < 15/09/2026 · ELEGIR 15/09–31/10/2026 · CIEGO ≥ 01/11/2026.
- K: ENTRENO < 01/03/2026 · ELEGIR 01/03–31/07/2026 · CIEGO ≥ 01/08/2026 (hasta el 8/12).
- F: ENTRENO < 01/07/2022 · ELEGIR < 01/07/2024 · CIEGO ≥ 01/07/2024.
- Todo lo ajustado (reparto de goles por parte, medias de córners, parámetros) sale solo de datos anteriores a cada partido o de ENTRENO.

**Regla de paso**: ENTRENO ROI > 0 con z > 1 y ELEGIR ROI > 0 con z > 1 (n ≥ 60 partidos en cada una) → se mira el CIEGO una vez.
Aprueba con ROI CIEGO > 0, z > 1,65, n ≥ 60 y Benjamini-Hochberg 10 % sobre TODAS las variantes de esta parcela (p a ciegas).
Se cuentan todas las variantes y las esperadas por azar.

**Familias (razón estructural)**
1. Calibración por mercado × lado × tramo de precio (0-0,2/0,2-0,4/0,4-0,6/0,6-0,8/0,8-1) × ventana (−48 h…−2 h; última hora): el
   público compra «Más», «Sí» y longshots; el creador de mercado pone la línea de derivados con un modelo.
2. Coherencia: 1X2 + total principal del mismo partido → modelo de goles → ambos marcan, total por equipo, descanso, partes, marcador
   exacto, primero en marcar. Apuesta si la prob. del modelo supera el coste en 0/2/4 puntos.
3. Córners: ritmo de córners previo de cada equipo (football-data y propios de Polymarket) y cuota del favorito frente a la línea.
4. Grupos: ligas menores, 2.ª divisiones, femenino, juvenil, selecciones, copas, favorito fuerte (≥0,65) en 1.ª parte, igualados.
5. Contexto (con lo que mueva las 1-3): antes/después de Champions, vuelta de parón, recién ascendidos.

**Añadido (22/12, 22:50 UTC, antes de ver ningún resultado de esta fuente).** Fuente E · DraftKings a través de la API pública de ESPN
(`/odds/100/propBets`): casa real con apertura y última cuota de córners (total, equipo, hándicap, primero), tarjeta de jugador, goleador,
total por equipo, 1.ª parte y ambos marcan, desde el verano de 2026. Se apuesta a la última cuota previa (nunca con `lastUpdated` posterior al
saque) y, aparte, a la de apertura. Fases E: 50/25/25 de los partidos por fecha. Mismas reglas de paso; lo ajustado, solo con partidos
anteriores (football-data y los propios de ESPN). Kalshi: cortes 50/25/25 por fecha (el 98 % de sus precios previos son de oct-dic 2026).
F6 (directo, Polymarket): estado por la última operación del 1X2 anterior a T, primera compra real en [T, T+8 min].
