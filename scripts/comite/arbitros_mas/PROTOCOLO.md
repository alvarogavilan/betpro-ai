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
