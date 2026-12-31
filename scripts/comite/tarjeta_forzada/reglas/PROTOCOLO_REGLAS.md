# Tarjeta forzada: reglamento y prueba limpia (31/12/2026, escrito ANTES de mirar cuántas tarjetas se ven)
**Lo único mirado hasta ahora:** los reglamentos (prensa y normas) y, en los datos, si el jugador FALTA al partido siguiente tras su n-ésima amarilla. Eso dice qué umbral regía cada año. No se ha mirado con qué frecuencia ve amarilla un apercibido en ninguna liga nueva.

**Umbral por liga y temporada (año de inicio), comprobado con las ausencias (≥ 80 % de baja tras esa amarilla; lo normal es 5-10 %):**
- Bloque A, las 8 ligas pedidas con regla exacta: NL1 2012-13: 5, 7, 9…; 2014-25: 5, 10. TR1, RU1, UKR1: 4, 8, 12. FR1 2025: 5, 10. SC1: 6 y 12 (2012-17 toda la temporada; 2018-25 solo hasta la jornada 19).
- Bloque B, 2024-25, regla exacta: A1 5, RSK1 5, ARG1 5, MEX1 5 (10); C1, PL1, SA1, SER1, TS1, NO1, JAP1 4 (8); RO1 4, 7; SE1 3, 6; BRA1 3, 6, 9, 12; KR1 3, 6, 9 en 2024 y 4, 8 en 2025. Son datos cortos: van aparte.
- Bloque C, regla aproximada: FR1 2012-24 (3 en 10 partidos; en los datos faltan las copas francesas) y DK1 (puntos: 3, 4 o 6 por amarilla y sanción al llegar a 19; apercibido = 2 amarillas en 2012-15, 3 en 2016-21, 3 o 4 en 2022-25).
- Bloque D, contraste natural: GR1. Allí el club ELIGE en cuál de los cuatro partidos siguientes se cumple (2, 5 u 8 amarillas desde 2023; 3 y 6 antes), así que el calendario inmediato no debería importar.
- Fuera: MLS (se perdona una amarilla por buena conducta), Australia, Colombia (sin calendario).
**Partido que se pierde:** el siguiente de liga, salvo Escocia (primer partido a ≥ 14 días; ≥ 7 desde 2022) y Francia (primero a ≥ 10 días), según se ve en las ausencias. «El de después» es el que sigue a ese.

**Definiciones, las de estudio.py/grandes.py sin tocar:** ≥ 45 minutos; Elo de liga (K 20, casa 65); rival grande = entre los 4 con más Elo; fácil = mitad de abajo; equipo grande = 20 % con más Elo de su liga y temporada; G1 = partido perdido fácil y el de después grande; G2 = partido perdido contra un grande; esperado = regresión logística con las mismas columnas. Únicos cambios: «lleva 4» pasa a ser «a una de la sanción» (se añade esa columna, y otra para el segundo ciclo) y se suma el corte del minuto 80. Un modelo por bloque.
Apercibido = PRIMER ciclo; el segundo y siguientes van aparte.

**Prueba principal (una sola): bloque A, G1, equipos grandes, apercibidos del primer ciclo, amarilla desde el minuto 70.** Es donde en las seis ligas salió 1,80.
 - SE REPITE con cociente ≥ 1,3, z ≥ 3 y n ≥ 100, y controles ≤ 1,10 (o claramente por debajo).
 - INDICIO si cociente > 1,10 y z ≥ 1,64. En otro caso, NO SE REPITE.
**Secundarias (se cuentan todas):** todo el partido y desde el 80; todos los equipos; G2; controles con otro número de amarillas (ni apercibido ni segundo ciclo); por liga; azar (2.000 repartos de quién está apercibido entre los jugadores del mismo club y temporada, como en grandes.py); bloques B, C y D; segundo ciclo en A, B y en las seis ligas vistas (10.ª en España, Italia y Alemania; 9.ª en Portugal; 10.ª hasta la jornada 32 en Inglaterra); G1 en Italia 2012-14 con su umbral de verdad (4, no 5: el primer estudio usó 5).
**Probabilidad para el usuario:** acierto real sin adornos en todo el partido y, de los que siguen en el campo y sin tarjeta al 70 y al 80, cuántos la ven desde ahí. Cuota mínima = 1/acierto.
**Añadido tras montar la tabla y antes de mirar tarjetas:** en el bloque B la copia de datos no trae todos los partidos de varias ligas y mi cuenta no casa con la oficial (69-90 %). Solo entran las que casan ≥ 97 %: BRA1, PL1, SA1, SER1 y TS1. En las ocho pedidas casa el 99,2-99,8 % (99,0 % justo en los que están a una de la sanción).
