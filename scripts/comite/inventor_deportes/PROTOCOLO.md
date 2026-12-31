# Protocolo «inventor de deportes» (31/12/2026, escrito y subido ANTES de mirar resultados)
Solo se han mirado formatos, columnas y calendarios. Ideas y causas: `IDEAS.md`.

## Paso 1: ¿se nota en el deporte? (muchos casos, sin cuotas)
Casos frente a controles. Efecto = real − esperado (esperado = media del jugador en la temporada antes del partido, corregida por la diferencia media de los controles del mismo tipo de partido). z agrupada por jugador-temporada.
Se sigue al paso 2 si z ≥ 2 en la dirección escrita. Si no hay línea histórica, se dice.
## Paso 2: ¿lo descuenta la cuota?
Cuota real (ESPN BET / DraftKings, o compra en Kalshi con comisión). Base de partidos: `mapa/base.pkl` (una línea previa por partido, cuota de esa casa).
Fases por fecha 50/25/25 dentro de cada prueba (ENTRENO / ELEGIR / CIEGO). Al ciego solo con z > 1 en las dos primeras. Se abre una vez. Aprueba: ROI > 0 y z ≥ 2, n ≥ 100.
Familias con pocos casos (< 100 en total): se miran enteras una vez, en una sola dirección ya escrita, y necesitan z ≥ 2 además del paso 1; si no, papel.
Props con línea y sin cuota (NFL desde dic-2025): 1,87 supuesta, se marca «estimada».

## Pruebas (dirección fijada; entre paréntesis las variantes)
P1. NFL prima publicada, última jornada de 2023-24, 2024-25 y 2025-26. Listas de prensa publicadas ANTES del partido. Necesita ≤ 1,5 × su media por partido en esa estadística → Más de la línea principal de esa estadística (1). Todas las de la lista (1). Paso 1: real frente a su media, comparado con los demás titulares de esa jornada.
P2. NFL número redondo en la última jornada: necesita entre 0,1 y 1,5 × su media. Yardas de recepción (500, 750, 1.000, 1.250, 1.500), carrera (igual), recepciones (50, 60, 70, 80, 90, 100), touchdowns (10), sacks (10), pase (3.000, 3.500, 4.000, 4.500). Volumen (targets, carreras, intentos) y unidades. Control: mismo criterio, jornadas 8-14 con el mismo múltiplo de cercanía a un número al azar, y titulares sin número cerca en la última jornada. Cuota: Más (1 por estadística + total).
P3. Semana siguiente a pasar el número (misma temporada) → Menos (1).
P4. Compañeros (mismo equipo, misma estadística, ≥ 3 targets o ≥ 5 carreras de media) del que persigue marca → Menos (1).
P5. NFL contra el ex equipo (jugó con él la temporada anterior, primer enfrentamiento) → Más (3: recepción, carrera, pase).
P6. MLB ponches 150/200/250 en la última salida (necesita entre 1 y 10) → Más ponches (1). P7. Outs para 162 entradas o múltiplos 150/180/200 (necesita 9 a 24 outs) → Más outs (1).
P8. Bateadores en 19/29/39 HR o 99/98 RBI o media .296-.2999 en los últimos 3 partidos del equipo, con ≥ 400 AB → Más hits (.29x), Más HR, Más RBI (3). P9. Media .300-.303 → no juega / Menos hits (1).
P10-P11. NBA números redondos de total y de media en los 2 últimos partidos → Más (2). P12. NBA 65 partidos: titulares de ≥ 28 min con 60-64 jugados y margen justo → ¿juega?; tras llegar a 65 → ¿descansa? (2, solo paso 1).
P13. NHL goles 19/29/39/49 en los 3 últimos partidos → Más tiros a puerta (1).
P19-P21. Tenis: solo paso 1 con Elo propio (puesto 95-115 en las 3 semanas previas al cierre de lista; campeón que defiende; cabeza de serie en cuartos/semis de un 250 la semana antes de un Grand Slam) (3); si z ≥ 2, cuota.
P26-P28. En contra de los 4 peores: NHL últimas 3 semanas; MLB 1-14 agosto (equipos con < 45 % de victorias) y septiembre los 3 peores: ganador en contra (3) y total Más en MLB agosto (1).
P30-P31. Día después de ganar la división, MLB: en contra (1) y Menos (1).
P34. NCAAF bowls sin ser eliminatoria: favorito de conferencia grande contra conferencia pequeña → el pequeño con hándicap (1); solo desde 2016 (1).
P35. Bowl tras perder la final de conferencia → en contra (1).
P37. Anillos, primer partido en casa del campeón: en contra (hándicap o ganador) (1 familia).
P39. Entre semana (lunes-viernes, sin festivos de Navidad 20 dic.-2 ene. ni torneos de marzo) con inicio local < 13:00: Menos en NCAAB, NCAAW y WNBA (3 + junto).
P40. NHL inicio local ≤ 14:00 → Menos (1). P41. NCAAB visitante o neutral del Pacífico/Montaña con inicio ≤ 10:30 de su hora → en contra (1), Menos (1). P42. Inicio ≥ 21:30 de la hora del visitante → Menos NHL (1), NCAAB (1).
P43. Domingo-lunes de cambio de hora: Menos NFL (1), NHL (1), MLB marzo-abril no aplica.
P44. Mismo rival en el partido inmediatamente anterior de los dos equipos (temporada regular) → Menos NHL (1), NBA (1).
P45. MLB primer partido en casa tras ≥ 9 seguidos fuera → en contra del local (1).
P47. NBA ≥ 2 y ≥ 3 jugadores con «Illness» → en contra (2) y Menos (2).
P50. Víspera de Acción de Gracias, 23 de diciembre, 31 de diciembre: NBA, NHL y NCAAB → Menos (3).
P51. NFL Dallas en casa, inicio 15:00-16:30 locales, noviembre-enero → Menos (1).
P52. MLB inicio 15:00-17:30 locales y no techo cerrado → Menos (1); solo cielo despejado (1).
P53. MLB mismo abridor (≥ 1 de los dos) contra el mismo rival en ≤ 14 días → Más (1), los dos abridores (1).
P54. NHL al aire libre → Menos (1).
P55. NFL 2025, jornadas 1-6: Más puntos de pateo y Más tiros de campo (2).
P60. Abridor con ≥ 110 lanzamientos en la salida anterior → Más total (1), en contra (1).
P62. Ayer ≥ 12 entradas (uno de los dos equipos) → Más (1).
P70. NFL con partido el jueves siguiente → Menos total (1).
P71. NBA cumpleaños: necesita fecha de nacimiento; si no hay, fuera.
**Unas 55 variantes con cuota.** Por azar pasarían z ≥ 2 a una cara ≈ 1,3 y las dos primeras fases (z > 1 y z > 1) ≈ 1,4.

## Añadido 1 (31/12/2026, tras ver ENTRENO y ELEGIR de la primera pasada; CIEGO sin abrir)
Varias ideas salen negativas en las dos fases en la dirección escrita. Se prueba la contraria, con causa: víspera de fiesta y partidos de mañana = se defiende con menos ganas, no se ataca peor.
R1. Vísperas (la de Acción de Gracias, 23 y 31 dic.) → Más: NBA, NHL, NCAAB, junto (4). R2. Día de colegio → Más: NCAAB, NCAAW, junto (3). R3. NHL inicio ≤ 14:00 → Más (1). R4. NFL cambio de hora → Más (1). R5. NHL inicio ≥ 21:30 para el visitante → Más (1). R6. Mismo rival seguido NHL → Más (1).
Mismo listón: z > 1 en ENTRENO y ELEGIR para abrir el CIEGO, una vez. Son 11 variantes más, nacidas de mirar: valen menos y se dirá.

## Añadido 2 (nacido de mirar P6-P7: en la última salida los abridores lanzan ~7 lanzamientos menos)
R7. MLB, 5 últimos partidos de cada equipo en liga regular, todos los abridores → Menos ponches (1) y Menos outs (1). Causa: se les cuida para eliminatorias o el año siguiente. Se enseña por año 2024 / 2025 / 2026 y equipos con y sin plaza no se separan. Es posterior a mirar el Más (−17 %): como mucho, papel.
R8. MLB, abridor que repite rival en ≤ 7 días → Más total (1): paso 1 da +0,38 carreras frente a +0,19.

## Añadido 3 (tras ver que P13 sí se nota: el que está a UN gol de 20/30/40/50 tira más en los 3 últimos partidos)
La causa funciona cuando la marca depende de una acción que el jugador ELIGE hacer (tirar, correr a robar). Hermanas, solo con esa lógica, dirección fijada antes de calcular:
H1. NHL a 2 goles del número (18/28/38/48), 3 últimos → Más tiros. H2. NHL a 1 punto de 50/60/70/80/90/100 → Más tiros. H3. NHL recién llegado al número (20/30/40/50) → nada (placebo).
H4. MLB a 1 robo de 20/30/40/50 bases robadas, 5 últimos partidos → Más robos. H5. MLB abridor con 9/14/19 victorias, última salida → Más outs.
H6. NBA a 1-3 triples de 100/150/200/250/300, 2 últimos partidos → Más triples intentados.
H7. NHL a un gol, SOLO último partido → Más tiros y marca (corte visto ya en los datos: posterior).

## Añadido 4 (31/12/2026): reglas en papel, fijadas antes de los partidos
- NHL (fin de liga 10/04/2027): delantero con 19, 29, 39 o 49 goles y a su equipo le quedan <= 3 partidos (principal: el último) → Más tiros a puerta, línea principal, cuota >= 1,70. Se cuentan todos los casos.
- NFL (jornada 18): prima publicada, le falta entre 0 y 1,5 veces su media, sin sacks, titular confirmado → «X o más» justo en su número, solo si la cuota supera la justa de candidatos.py. Se cuentan todos los casos.
- Aviso: nhl_estimado.py usa cuotas ESTIMADAS y se escribió después de haber visto el efecto en todos los años. Su tramo «CIEGO 2021-26» NO es un ciego limpio. La primera versión calibraba con solo 136 props y daba más ganancia; vale la segunda (7.596 props, que reproduce la pérdida normal de la casa).
