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

# Resultado (31/12/2026): la prueba principal NO SE REPITE
**Principal** (bloque A: NL, TR, RU, UKR, SC y FR 2025; equipos grandes, apercibidos, el siguiente fácil y el de después grande, amarilla desde el 70): n 794, 47 tarjetas, 5,9 %, cociente **1,17 (z 1,1)**, intervalo 0,84-1,51. Pedía ≥ 1,3 con z ≥ 3, y para «indicio» z ≥ 1,64: no llega a ninguno. En las seis ligas vistas era 1,78 (z 5,6; sale igual con este programa) y la diferencia entre ambos no es azar (z 2,9).

| Grandes, G1, apercibidos | n | todo | desde el 70 | desde el 80 |
|---|---|---|---|---|
| A limpias, regla exacta | 794 | 1,06 (z 0,7) 15,9 % | 1,17 (z 1,1) 5,9 % | 1,33 (z 1,7) 4,2 % |
| B limpias 2024-26 (BRA PL SA SER TS) | 154 | 1,25 (z 1,3) 18,2 % | 1,68 (z 1,9) 7,8 % | 1,68 (z 1,5) 5,2 % |
| C aproximadas (FR 3 en 10, DK) | 377 | 1,09 (z 0,7) 17,0 % | 1,53 (z 2,3) 7,4 % | 1,59 (z 2,0) 4,8 % |
| D Grecia (el club elige) | 154 | 1,16 | 1,58 (z 1,9) | 1,45 |
| Ya vistas, umbral corregido | 828 | 1,31 (z 4,1) 22,6 % | 1,78 (z 5,6) 10,4 % | 1,94 (z 5,3) 7,2 % |
| Control A | 8.854 | 1,00 | 0,99 | 1,01 |

- Suma de lo no visto (A+B+C), hecha DESPUÉS de mirar, no es prueba: n 1.325, desde el 70 1,33 (z 2,7), desde el 80 1,44 (z 2,9). El signo es el mismo en todas partes, pero el tamaño es la mitad o menos.
- Señal en contra: en Grecia, donde el calendario inmediato casi no importa, sale igual de alto (1,58). Parte de lo que se ve no es «forzar». Y en las vistas también suben los que llevan dos menos (1,41, z 3,8).
- Todos los equipos: 1,02 / 1,00 / 1,05. Nada. Solo podría existir en equipos grandes.
- Lo que sí se repite es lo contrario: apercibido en equipo grande que se perdería el partido grande → ve MENOS: 0,85 (z −2,2) en A, 0,84 (z −2,5) en las vistas. Sirve para descartar, no para apostar.
- Segundo ciclo: limpias 0,92 / 0,94 / 0,87 (n 467), grandes 0,67 desde el 70 (n 72): nada. Vistas, grandes: 2,37 desde el 70 (z 3,2), pero son 12 tarjetas en 63 casos.
- Italia 2012-14: el umbral era 4 y no 5. Corregirlo no cambia el total.
- Azar en A: el reparto al azar da 1,04 de media y supera a lo real el 16 % de las veces (desde el 70) y el 4 % (desde el 80).
- Acierto de verdad, sigue en el campo y sin tarjeta (grande + G1 + apercibido): desde el 80, 6,0 % en limpias (cuota ≥ 16,7) y 10,7 % en las vistas (≥ 9,3); cualquiera, 4,9-5,2 %. En todo el partido, 15,9 % y 22,6 %.
- Filas de resultados: 95, cada una en tres tramos (unas 285 cifras muy ligadas entre sí): por azar saldrían unas 7 con z ≥ 2 a favor.
**Mi cuenta de amarillas** casa con el «N. Yellow card» el 99,2-99,8 % en las ocho ligas, y tras la amarilla del apercibido falta al partido previsto el 96-98 % en TR, RU y UKR, el 84 % en NL, el 77 % en SC y el 66 % en FR.
