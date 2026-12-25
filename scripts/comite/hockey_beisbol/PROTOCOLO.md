# Hockey y béisbol: ¿qué más no cuenta la línea? (escrito el 26/12/2026 ANTES de calcular ningún rendimiento)
Solo se han mirado recuentos (partidos por año, sede y casa), ningún resultado.

**Datos.** MLB 2010-26: StatsAPI + cierre SBR (≤ 2021) y ESPN (≥ 2019), cuota real de más/menos y de ganador. NHL 2007-26: NHL API (árbitros, jueces de línea, porteros) + cierre SBR y ESPN. Entrenamiento de primavera MLB 2020-26 y pretemporada NHL 2022-26: última línea previa de ESPN (Bet365 si está; nunca las casas «Live»). Hockey europeo/AHL: operaciones reales de Kalshi y Polymarket 2025-26 (ya bajadas).

**Fases por fecha.** MLB: ENTRENO 2010-15, ELEGIR 2016-19, CIEGO 2020-26. NHL (temporada de inicio): ≤ 2013, 2014-18, ≥ 2019. Primavera MLB: 2020-22, 2023, 2024-26. Pretemporada NHL: 2022-23, 2024, 2025-26.
**Al ciego** solo pasa lo que dé z > 1 y ROI > 0 en las dos primeras. **Aprueba** con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas positivas y además: umbrales vecinos, sin las 3 mejores categorías, línea medio gol / media carrera peor o cuota −3 %, y ≥ 500 repartos al azar.

## A. Memoria (misma fórmula que `ncaab_memoria`, z = goles o carreras − línea de cierre, recortado; días anteriores)
Vida media 365 días, 730 o sin olvido; K 10 o 40; Menos en el 10 % más bajo y Más en el 10 % más alto de la fase anterior.
- MLB: estadio; estadio en la temporada (humidor, vallas, mudanzas); estadio + techo abierto/cerrado; estadio + mes; estadio + día/noche; estadio con < 82 partidos en la base (sedes nuevas, provisionales y neutrales); abridor local; abridor visitante; suma de los dos abridores; árbitro de home; local en la temporada; visitante en la temporada; día y hora local.
- NHL: pista; pista en la temporada; pista + mes (hielo); portero local; portero visitante; suma de porteros; juez de línea (media de los dos); local y visitante en la temporada; día de la semana.
## B. Reglas fijas (dirección anotada; se prueban los dos lados)
MLB: abridor debutante (0 aperturas previas en la base, desde 2012) y con ≤ 3 → rival / Más; «opener» (lanzó ≤ 35 envíos en su última aparición) → Menos; árbitro de home debutante (< 10 y < 30 partidos previos); techo retráctil abierto / cerrado; eliminatorias → Menos; primeros 41 partidos en un estadio nuevo; resaca de Coors (primer partido fuera tras jugar en Denver: Colorado y su rival) → Menos y rival; estadio provisional o neutral.
NHL: portero debutante (0, ≤ 3 y ≤ 10 titularidades previas, desde 2009) → rival / Más; tercer portero (< 10 % de las 40 titularidades previas del equipo) → rival / Más; árbitro principal debutante (< 20 partidos) → Más/Menos; aire libre y sedes neutrales (lista a mano) → Menos/Más.
Primavera MLB: Más/Menos en conjunto, por liga (Cactus/Grapefruit), antes y después del 10 de marzo, línea alta (≥ mediana previa), estadio (memoria), equipo (memoria), local, no favorito; viento oficial y previsto (≥ 10 y ≥ 15 mph; hacia fuera → Más, hacia dentro → Menos) y temperatura (≥ 80 °F, < 65 °F) cuando se baje.
Pretemporada NHL: Más/Menos, local, visitante, no favorito, sede neutral, memoria de equipo, línea ≥ 6.
## C. Solo descriptivo (no puede aprobar: regla ya desaparecida o muestra corta)
Partidos MLB de 7 entradas (2020-21); corredor fantasma; bolas y strikes automáticos en 2026 por mes; sedes Praga, Tokio, Londres, Seúl, México, Field of Dreams, Rickwood.
## D. Hockey fuera de la NHL, local descansado contra visitante que jugó ayer
El examen en papel de mayo de 2027 no se abre ni se toca. Aquí solo se mide cuánto descuenta el precio: regresión logística de la victoria sobre logit(precio) y ventaja de descanso, encogida con el mismo efecto en la NHL (2007-26), para estimar el tamaño creíble de la ventaja.
