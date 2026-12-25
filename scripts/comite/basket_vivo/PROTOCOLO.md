# Baloncesto en directo: datos que aparecen durante el partido (26/12/2026, escrito antes de mirar resultados)
Ya probado y no se repite: 2.ª parte según los puntos de la 1.ª (directo_mundial), trío de árbitros al descanso (arbitros_mas), remontadas, parciales, faltas de la estrella y modelo de ganador en la NBA (nba_fondo).
**Lo nuevo:** separar CÓMO se han hecho los puntos (ritmo, tiro, triples, tiros libres, faltas) del marcador. El marcador lo ve todo el mundo; lo otro, casi nadie.

## Datos
- Jugada a jugada de ESPN (sportsdataverse, público) → tabla por minuto y equipo: tiros, triples, tiros libres, rebotes de ataque, pérdidas, faltas, puntos y faltas de los titulares.
- **Estudio 1 (descanso):** línea de la 2.ª parte de SBR (total y hándicap), universitario 2007-21 y NBA 2007-23. Se liquida con prórroga. Cuota supuesta 1,909 (−110).
- **Estudio 2 (precio real en directo):** Kalshi NBA (compra y venta por minuto, 2025-26) y universitario masculino en directo (Kalshi o compras reales de Polymarket). Coste: se compra al ask 60 s después de la jugada + comisión.

## Variables al descanso (solo con lo ocurrido hasta el descanso y partidos de días anteriores)
Posesiones = tiros − reb. ataque + pérdidas + 0,44 × tiros libres. Porcentajes «normales» = media de la liga en los 60 días anteriores (o la temporada anterior al empezar).
- ritmo: posesiones de la 1.ª parte − las esperadas (regresión con el total previo, ajustada en ENTRENO).
- suerte3: 3 × (triples metidos − intentados × % normal). suerte2: lo mismo con tiros de 2. suerteTL: tiros libres. suerte = suma de las tres.
- intentos de triple, reb. ataque, pérdidas y faltas de la 1.ª parte.
- faltas de titulares: nº de titulares con ≥ 2 (universitario) o ≥ 3 (NBA) faltas.
- marcador: diferencia al descanso. Hándicap y total previos. Pista neutral.
## Reglas del estudio 1 (la dirección la fija la causa, no el resultado)
Total de la 2.ª parte:
 T1 ritmo alto y suerte negativa → Más; ritmo bajo y suerte positiva → Menos. T2 suerte3 muy baja → Más; muy alta → Menos. T3 suerte total muy baja → Más; muy alta → Menos.
 T4 ritmo muy alto → Más; muy bajo → Menos. T5 muchas faltas → Más; pocas → Menos. T6 titulares con faltas (los dos equipos, ≥ 3 en total) → Más. T7 igualado al descanso (≤ 5) con favorito corto (≤ 5) → Más; ≥ 20 de diferencia → Menos.
 T8 pista neutral y suerte negativa de los dos → Menos (mala visibilidad de la pista que sigue).
 T9 modelo con todas (regresión regularizada de puntos − línea): 5 % y 10 % de cada extremo.
Hándicap de la 2.ª parte:
 H1 diferencia de suerte3 muy a favor de un equipo → contra ese equipo. H2 lo mismo con la suerte total. H3 favorito ≥ 8 que pierde o empata al descanso y con suerte3 en contra → favorito. H4 diferencia de titulares con faltas ≥ 2 → contra el equipo cargado.
 H5 muchas más faltas pitadas a un equipo (diferencia extrema) → a favor de ese equipo (se compensa). H6 modelo con todas: 5 % y 10 %.
En T1-T5, H1, H2 y H5 se prueban dos cortes: el 10 % y el 5 % más extremo de cada lado, fijados en ENTRENO.
## Fases
- Universitario: ENTRENO ≤ 2014-15; ELEGIR 2015-16 a 2017-18; CIEGO 2018-19 a 2020-21. NBA: ENTRENO ≤ 2014-15; ELEGIR 2015-16 a 2018-19; CIEGO 2019-20 a 2022-23.
- Los modelos se ajustan en ENTRENO; en ENTRENO se mide por validación cruzada por temporadas.
- Al ciego solo lo que gane con z > 1 en las dos primeras fases. Aprueba con ROI > 0, z ≥ 2,4, n ≥ 100 y mayoría de temporadas positivas; después, umbrales vecinos, línea un punto peor, sin la mejor temporada y 500 repartos al azar.
