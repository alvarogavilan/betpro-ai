# Diferencias entre casas — ola 5 (reglas escritas el 2/01/2027, ANTES de calcular ninguna ganancia)
## Datos
Fotos guardadas por ESPN con varias casas por partido: MLB 2017-24 y NHL 2018-24 (`mapa/ligas`, `datos/mlb`), NFL 2019-24 (`datos/nvp`), béisbol universitario 2023-24 (`beis`), primavera 2021-24 (`ola4/auditor/lineas.pkl`), NCAAF 2006-25 con hasta 21 casas (`cfb/lin.csv.gz`), fútbol 1X2, +/-2,5 y hándicap (football-data, previa de la misma tarde).
**Aviso de la hora:** ESPN no guarda a qué hora tomó cada casa su última cuota. Una casa «distinta» puede ser solo una casa VIEJA o ya en directo. football-data sí las toma juntas.
## Limpieza (solo mirando cuotas, nunca resultados)
- Fuera: «Live», consensus, teamrankings, numberfire, accuscore, Betradar. Fuera margen <0 % o >15 %, totales fuera de rango.
- Casa-año contaminada con directo: si en >2 % de sus partidos su probabilidad de ganador local se aparta >0,15 de la mediana de las demás → se quita entera ese año.
- Casas hermanas cuentan UNA vez en la mediana: Caesars/William Hill (todas), Kambi (Unibet, SugarHouse), DraftKings (viejo y nuevo), Betfair/Paddy/FanDuel aparte.
## Parte A (métodos). Señal del método ya conocida, no se elige nada
Por casa: ROI real. Comprar línea: 2 casas = Bet365 + Betfair casa; 3 = + Caesars (antes William Hill); todas. Se elige la de mayor valor esperado con la mediana de las casas (probabilidad normal con la σ de la liga). Siempre con los mismos partidos. Se dan dos cifras: ganancia real y ganancia esperada (menos ruidosa). € con 50 € por apuesta.
## Parte B (una casa se aparta sola)
Precio justo = mediana de al menos 3 grupos de casas distintas de la juzgada, sin margen. Señal por casa:
- Totales: su línea ≤ mediana −X → Más en ella; ≥ mediana +X → Menos en ella. X: MLB 0,5 y 1; NHL 0,5; NFL y NCAAF 1 y 2; béisbol univ. 1.
- Hándicap NFL y NCAAF: la casa da X puntos más que la mediana a un lado → ese lado en ella. X: 1 y 2.
- Ganador (MLB, NHL, NFL, NCAAF) y fútbol (1X2, +/-2,5 y hándicap con la misma línea): cuota de la casa × probabilidad justa ≥ 1 + X. X: 2 % y 5 %.
Épocas por partido y fecha, por deporte: primer 40 % ENTRENO, 30 % ELEGIR, 30 % CIEGO. Pasa a CIEGO lo que tenga n ≥ 50 y z ≥ 1 en las dos. Aprueba CIEGO: ROI ≥ 3 %, n ≥ 100, z por día ≥ 2 y ≥ Bonferroni de las que pasaron. Además se junta «cualquier casa con licencia en España» (Bet365, Betfair, Bwin, William Hill, Interwetten) como una regla más por deporte y mercado.
Prueba del reloj (obligatoria si algo aprueba): si la casa apartada es solo una casa vieja, la ganancia debe desaparecer al exigir que otra casa tenga su misma línea, y debe ser parecida en todas las casas; entonces NO es apostable.
## Parte C. Bet365 contra Betfair casa: quién da mejor línea/cuota por deporte y mercado, y cuánto.
## Resultado B, fase 1 (guardado antes de abrir CIEGO)
446 reglas casa×mercado×corte; 139 con n ≥ 50 en las dos; pasan 20 (por azar se esperaban 3,5). Listón del ciego: z ≥ 2,81 (20 reglas). Lista en `salida_B.txt`. Cortes de fecha: MLB 20/06/2021 y 7/05/2024; NCAAF 16/09/2016 y 8/10/2022; NFL 25/09/2022 y 3/11/2024; NHL 27/11/2022 y 14/12/2024.
Nota: desde 2024-25 ESPN casi solo guarda una casa, así que el CIEGO de EE. UU. quedará corto por falta de datos (no se cambia el corte).
### Ampliación fútbol (escrita antes de calcular)
Bet365 y la bolsa de Betfair contra la media ya estaban probados (`valor_media`). Aquí solo el resto: Bwin, William Hill, Interwetten, Betfair casa, y «la mejor de las cinco con licencia», 1X2 con cuota ≤ 7, contra la mediana de las demás (≥3). Cortes 2 % y 5 %. Otras 4 casas sin licencia como comparación. 18 reglas.
# RESULTADOS (2/01/2027)
## B. ¿Se equivoca sola alguna casa? No demostrado en ninguna
- EE. UU.: 446 reglas; 20 pasaron las dos primeras épocas. El CIEGO salió VACÍO (solo 5 apuestas): los cortes se pusieron sobre todos los partidos y desde 2024-25 ESPN casi solo guarda una casa. Fallo mío de diseño; no se vuelve a cortar porque esos años ya están vistos. Nada aprueba.
- Prueba del reloj (`salida_reloj.txt`): en el hándicap de la NFL la mediana está a 0,31 puntos del cierre y la casa «distinta», a 2,0. Es una foto vieja, no un error de la casa. Los +7 a +17 % son la ventaja de coger una línea vieja que al cierre quizá ya no existía.
- Totales MLB 0,5 aparte: −1,8 %; NHL −4,7 %: apartarse media carrera o medio gol no vale nada.
- Matchbook (NCAAF, totales ≥1): +10,7 %, n 1.876, pero 2006-20, sin licencia en España y sin hora.
- Fútbol 1X2 (misma hora, 111.110 partidos): William Hill ≥5 % sobre el precio justo de las demás: ENTRENO +29,3 % (278), ELEGIR +23,5 % (217), CIEGO +27,4 % (114), z 1,41 → NO APRUEBA (pedía 2; cuota media 4,8). Contra el cierre justo de Pinnacle gana +4,7 % (ciego +5,9 %): esa es la ventaja creíble, no el +27 %. Interwetten: +23 / +29 %, CIEGO solo 12. Bwin, −12 %: no. Bet365, −2 %: no. Betfair casa, −21 % (149): no.
- William Hill queda en vigilancia, sin poder examinarse: la fuente dejó de traerla en 2025-26.
## A. Métodos por casa y comprar línea: `salida_A.txt`, `salida_curva.txt`, `salida_curva2.txt`
- Ninguna casa destaca dentro de un mismo método: diferencias dentro del ruido.
- Calor y vuelo usan aquí el tiempo medido y la foto final, no la apertura: sirven para comparar casas, no para juzgar el método.
- Árbitros, pista neutral y descanso: no hay cuotas por casa guardadas (solo consensus/teamrankings/numberfire). Sin datos. Programa de descarga listo: `descarga_ncaab_casas.py` + `.yml` + `ncaab_ids.txt`.
- «Todas las casas» NO es creíble como ganancia: elige fotos viejas.
## C. Bet365 contra Betfair casa: `salida_C.txt`, `salida_C2.txt`
- Bet365 en la NFL (foto propia, otra hora): total 1,2 puntos por debajo de las demás cada año y nunca 1 por encima; su hándicap también sale más pequeño. Huele a dato mal guardado. No usar; comprobar a mano.

# BALONCESTO UNIVERSITARIO (escrito el 2/01/2027 ANTES de calcular ninguna ganancia)
Datos: `ncaab/ncaab_casas.jsonl.gz` (7.169 partidos 2019-24: todos los neutrales y 4.000 al azar). Limpieza igual que antes, solo mirando cuotas: fuera Live, consensus, teamrankings, numberfire, accuscore, betegy; margen 0-15 %; casa-año con >2 % de partidos a >0,15 de probabilidad o >8 puntos de la mediana, fuera entera; hermanas una vez (Caesars; Unibet+SugarHouse). σ total 17,5; σ margen 11. Cierre de referencia: `ncaab_lineas.pkl` (`to`, `sp`).
**A.** Extra medio de poder elegir entre 2 y 3 casas (todas las combinaciones de Betfair, Kambi, MGM, Caesars, DraftKings, ESPN BET, PointsBet, Titanbets que coinciden), real y esperado, y prudente (misma línea, solo cuota). Además, Betfair con cada otra. Se da en todos los partidos, en neutrales y en los avisados por pista y árbitros.
**B.** Solo partidos con ≥4 grupos de casas con el mercado; por fecha 40/30/30 = ENTRENO/ELEGIR/CIEGO (cortes por mercado). Por casa, más «cualquiera»: total a ≥1 y ≥2 puntos de la mediana de las demás (≥3 grupos), hándicap igual, ganador con cuota × prob. justa ≥ 1,02 y 1,05. Pasa: n ≥ 50 y z por día ≥ 1 en las dos. Aprueba: CIEGO n ≥ 100, ROI ≥ 3 %, z ≥ 2 y ≥ Bonferroni de las que pasen.
Reloj, obligatorio para lo que pase (apruebe o no): (1) distancia al cierre de la casa y de la mediana; (2) ROI exigiendo que otro grupo tenga esa línea o mejor; (3) ROI de la misma apuesta a la línea de cierre. Si (2) no gana ≥ 3 % con z ≥ 1 en CIEGO → línea vieja, no apostable.
**C.** Solo como hecho. Separación = máximo − mínimo del total entre grupos (≥4). Juntas ≤ 1, separadas > 1. ROI del Menos a nuestra línea de cierre para pista (memoria ≤ −3,19 con K 10, vida 2 años) y árbitros (regla afinada, umbral de antes de 2018), y todos los Menos como referencia, en las tres épocas. No se crea ningún filtro con esto.
## Resultados baloncesto universitario (2/01/2027)
Fuera por directo: Westgate 2019 y 2020, CG Technology 2019. Señales replicadas: pista 887 apuestas +12,5 %; árbitros 3.085, +6,3 %. Salidas: `salida_nbA.txt`, `salida_nbA2.txt` (sin Betfair), `salida_nbB.txt`, `salida_nbC.txt`.
- **A.** Menos en neutral, 50 €: 2 casas +0,59 (±0,05), 3 casas +0,89 (±0,09); prudente +0,33 con 2 (+0,23 sin Betfair). Más, 2 casas +0,52, 3 casas +0,75; prudente +0,36. Betfair casa paga 1,845 donde las demás 1,91 (margen 8,5 % frente a 5 %, todos los años).
- **B.** 96 reglas, 32 con muestra, pasan 0. CIEGO sin abrir (desde el 19/03/2023). Reloj: la casa apartada está a 1,4 puntos del cierre y la mediana a 0,46. Nada que someter a las pruebas 2 y 3.
- **C.** Pista: juntas +27,9 % (84), separadas −21,8 % (76); pero en la tercera época +3,2 % (16) y +4,8 % (25): no hay diferencia. Árbitros: +1,0 % (119) y −3,5 % (126): nada. Solo un hecho; no es un filtro.
