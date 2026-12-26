# Sucesos vistos en directo que el precio no cuenta (26/12/2026, escrito ANTES de ver ningún resultado)

Deportes: MLB, NHL, NFL, NCAAF y fútbol (tenis y baloncesto los llevan otros agentes). Es la misma idea que los árbitros del universitario:
un dato con causa física o humana que se ve en una API gratuita cuando el partido ya ha empezado y que casi nadie mira.

## Precio
- **Kalshi**, vela de 1 minuto: compra real (yes_ask, o 1 − yes_bid para el «No») en la primera vela que cierra ≥ 60 s después de verse el dato, y como mucho
  5 min después. Coste = ask + 0,07·p(1−p). Nunca último precio ni precio medio.
- **Fútbol**: también Polymarket, primera COMPRA real de ese lado entre 60 s y 6 min después; coste = p + 0,01 + 0,05·p(1−p).
- Línea: la que tiene el precio medio más cercano a 0,50 en ese minuto; horquilla ≤ 0,06; coste entre 0,15 y 0,85. Una apuesta por partido y variante.
- La hora del dato es la real (wallclock / startTime). No se filtra por volumen final ni por nada que ocurra después de la foto.

## Fases (por fecha, partidos de cada deporte): ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %
Pasa al CIEGO con ROI > 0 y z > 1 en las dos primeras y n ≥ 40 y ≥ 20. **Aprueba** con ROI > 0, z ≥ 2,4 y n ≥ 100 en el CIEGO y las pruebas de robustez del encargo.
Los umbrales por percentil se fijan con ENTRENO. El CIEGO se abre una vez, con las variantes ya elegidas.

## Variantes (señal → apuesta)
**MLB** (StatsAPI lanzamiento a lanzamiento; total del partido T, ganador G)
- V. Velocidad de la recta del abridor en la 1.ª entrada (y en las dos primeras) frente a su media de las 3-10 salidas anteriores: ≤ −1,0, ≤ −1,5, ≤ −2,0 mph → T Más y G en contra; ≥ +1,0 → T Menos y G a favor.
- Z. Zona del árbitro tras 2 y 3 entradas: strikes cantados menos los esperados por la posición (modelo con partidos anteriores), extremos 10 % y 20 % → ancha Menos, estrecha Más.
- C. Contacto: carreras esperadas por velocidad y ángulo de salida + bases por bolas, menos las anotadas, tras 3 y 5 entradas, extremos 10 % y 20 % → mucha Más, poca Menos.
- P. Lanzamientos de los dos abridores tras 3 entradas, extremos 10 % y 20 % → muchos Más, pocos Menos.
- S. Abridor cambiado antes de acabar la 3.ª → T Más y G en contra. S2: además, con ≤ 45 lanzamientos (lesión).
- L. Parón ≥ 25 min con el partido empezado → T Más, T Menos.
**NHL** (NHL API + hora real de ESPN)
- G. Portero cambiado (no por portería vacía) → T Más y G en contra.
- X. Ocasiones (goles esperados por distancia y ángulo) menos goles tras 1 y 2 periodos, extremos 10 % y 20 % → T Más / T Menos.
- F. Penaltis menores pitados en el 1.er periodo, extremos (≤ 0-1 / ≥ 5) → T Menos / T Más.
- E. Portería vacía: a falta de 5, 4 y 3 min con diferencia de 1, 2 → T Más.
**NFL y NCAAF** (ESPN jugada a jugada)
- Y. Puntos esperados por yardas y jugadas (regresión con ENTRENO) menos los anotados al final del 1.er cuarto, descanso y 3.er cuarto, extremos 10 % y 20 % → T Más / T Menos.
- Q. Mariscal cambiado con el partido igualado (≤ 16 puntos): pasa otro jugador en ≥ 2 pases seguidos → contra su equipo (hándicap y ganador) y T Menos.
- K. Patada fallada (campo ≤ 45 yd o extra) en la 1.ª parte → T Menos.
- N. Ritmo: jugadas totales al descanso, extremos 10 % y 20 % → T Más / T Menos.
**Fútbol** (ESPN comentario con cada tiro + hora real de los sucesos)
- O. Ocasiones (valor de cada tiro por su texto) menos goles en el min 30, descanso y min 60, extremos 10 % y 20 % → Más / Menos del total y de la 1.ª parte.
- R. Roja antes del min 70 → Más / Menos del total.
- PO. Portero sustituido → Más.
- D. Interrupciones: ≥ 3 «Delay» en la 2.ª parte antes del min 80 → Más.
- A. Añadido anunciado ≥ 8 min en la 2.ª parte → Más (línea siguiente al marcador).

Si algo no se puede calcular con los datos se dice y no se sustituye. Cualquier idea nueva que salga al mirar ENTRENO se cuenta aparte y como nueva variante.

## Añadido antes de tener los datos de la NFL
- W. Viento ≥ 10 mph a la hora del saque (ERA5, estadio al aire libre) → T Menos al final del 1.er cuarto y al descanso, con precio real. (En la 2.ª mitad con línea de SBR ya se probó y no aprobó.)
