# Más bazas con la misma causa que NCAAB: el trío arbitral (25/12/2026, escrito antes de mirar resultados)
Causa ya demostrada: el trío que pita poco deja menos tiros libres y menos puntos, y el mercado no lo cuenta (3.085 apuestas, z 3,73).

## A. Universitario masculino, en el DESCANSO: «Menos puntos en la 2.ª parte»
Ventaja práctica: el trío se conoce desde el minuto 4 y hay 15 minutos para apostar con calma.
- Datos: línea publicada al descanso (SBR, columna 2H, 2007-21), a −110. Puntos de la 2.ª parte con prórroga (así liquida la apuesta de casa).
- Regresión con regularización de (puntos 2.ª parte − línea 2H) sobre: tendencias del trío (4), de los dos equipos (2), línea 2H, puntos de la 1.ª parte menos la mitad del total y |hándicap|.
- Ajuste con temporadas hasta 2014-15. Umbral (5 % o 10 % más bajo) elegido en 2015-16 a dic-2018. **Examen una vez: dic-2018 a 2021.** Lo mismo, simétrico, para «Más» con el 5 %/10 % más alto.
- Aprueba con z ≥ 1,96 en el examen (2 lados), positivo en las dos fases anteriores (entreno por validación cruzada) y ≥ 2 de 3 temporadas.
## B. Universitario femenino: «Menos puntos» en el total
- Datos nuevos: árbitros, tiros libres y faltas de ESPN 2018-26 (workflow arbitros-mas-datos) + línea ya unida (unos 12.000 partidos).
- **Primer examen: la fórmula masculina tal cual (coef.json), sin reajustar nada**, con sus propias tendencias de árbitros y equipos. Umbral: 10 % de predicciones más bajas de los 3.000 partidos anteriores.
- Aprueba con z ≥ 1,96 en el total, y positivo en las dos mitades (hasta 2023 y desde entonces).
## C. WNBA: igual que B, 10 % más bajo de los 600 partidos anteriores (línea ESPN 2017-26). Solo pista si n < 300.

### Resultado A (25/12/2026): no aprueba. Examen: Menos −3,7 % (n 492), Más −1,0 % (n 984). El descanso ya recoge lo que pita el trío.
## D. Universitario masculino, HÁNDICAP según el trío (escrito antes de calcular)
Causa: un trío que pita poco favorece al equipo que defiende con muchas faltas y perjudica al que vive de los tiros libres; uno que pita mucho, al revés.
- Regresión de (diferencia de puntos + hándicap local) sobre: trío TL × (TL que consigue el local − las del visitante), trío faltas × (faltas del visitante − las del local), las dos diferencias solas y el hándicap.
- Ajuste antes del 16/12/2018; umbral 5 % o 10 % (los dos extremos juntos) elegido por validación cruzada por temporadas. Examen una vez, dic-2018 a dic-2026: z ≥ 2,24 (2 mercados a la vez con el femenino), los dos tramos positivos.

### Resultados B, C y D (25/12/2026): ninguno aprueba.
B femenino −3,3 % (n 1.104; todos los Menos −7,5 %). C WNBA −12,0 % (n 115). D hándicap −7,5 % (n 3.871). El árbitro solo da ventaja en el total de puntos del universitario masculino.
