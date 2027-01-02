# Adelantador: examinar YA las reglas en papel con datos que nadie miró (1-2/01/2027)
Escrito ANTES de calcular ninguna ganancia de estas muestras. Solo se han mirado recuentos.

## Muestras independientes encontradas
- **M1. MLB 2022 y 2023 con cuota de SALIDA de Bet365** y otras cinco casas (colección pública ArnavSaraogi/mlb-odds-scraper, líneas de SportsBookReview, 2021 a ago-2025, 80 MB). Los estudios del calor, el vuelo, la apertura y el campo propio decían «2022-23 sin apertura»: no entraron en ninguno (`mlb_ap.pkl.todos` tiene `ap` vacío esos dos años). Solo se habían usado 2022-23 contra el CIERRE.
- **M2. Béisbol universitario: 282 partidos con apertura que no están en la tabla de la fórmula** (casi todos torneos de conferencia del 19 al 24/05/2026, en campo neutral). Se quedaron fuera porque ESPN no da la sede. `ola4/ampliador` miró 28 de ellos para otra regla (viento), no para la línea alta.
- **M3. Fútbol: cuota previa y de cierre de Bet365 en football-data, 22 divisiones, 2019-26.** El estudio de «goles a la apertura» solo usó ESPN BET/DraftKings desde oct-2023.

## Reglas que se examinan (tal cual, sin tocar cortes)
**M1** (temporada regular, 9 entradas previstas, apertura 5-16; apuesta a la línea y cuota de apertura de Bet365; si falta, DraftKings, Caesars, FanDuel, BetMGM):
- **A1. Apertura modelo B, 10 % → Menos** (`apertura_mlb/estudio.py`, coeficientes y corte de 2011-15).
- **A2. Viento y frío raros → Menos**: viento raro hacia fuera ≤ −3 mph, temperatura rara ≤ −3 °F e índice ≤ −29,7 (`mlb_campo_propio`). GFS de las 12 UTC de la víspera (`previsto.py`); lo normal, campo y mes en los otros años de GFS (2021, 2024-26 y el otro de 2022-23).
- **A3. El modelo de campo propio (L 1000) → Menos 5 %**, entrenado solo con años anteriores. Informativo, no suma otra oportunidad.
- **Repaso de dos métodos ACTIVOS** (no es aprobación, es vigilancia): VUELO (índice ≥ +29,7 → Más) y CALOR (coeficientes y corte del motor → Más).
**M2:** BEISBOL_FORMULA sencilla, P = −0,1448 − 0,4397·(línea − 12,8), tiempo desconocido = 0 (lo dice la regla) → P ≤ −1, o sea línea ≥ 15 → Menos a la apertura. Solo partidos terminados.
**M3:** «total a la apertura, ganancia prevista ≥ 2 %» con `congelado_apertura.json`, sin reajustar nada.

## Listón
- A1 y A2 (2 pruebas): ROI ≥ 3 %, n ≥ 100, **z por día ≥ 2,24**, las dos temporadas en positivo, media carrera peor > 0 y cierre ≥ −2 %. A2 además: con todos los años juntos (2014-26) media carrera peor > 0, que es lo que la dejó en papel.
- «Refuerza» (sigue en papel): ROI > 0 y z ≥ 1. «Debilita»: ROI ≤ 0. «Se cierra»: n ≥ 150 y ROI ≤ −3 %.
- Activos: se avisa si ROI < 0 con n ≥ 60.
- M2: el listón que ya estaba escrito en `linea_rara/` (A de 2023 y B juntos: ROI > 0, n ≥ 60, z ≥ 1,65) y además que la parte nueva sola dé ROI > 0.
- M3: ROI ≥ 3 %, n ≥ 100, z ≥ 2 y ganancia contra el cierre > 0.
Cada examen se abre una vez.

### Añadido antes de calcular ganancias: la apertura de ESPN de 2024-25 no coincide con la de Bet365
Al casar las dos fuentes (solo líneas, sin resultados): en 2021 la apertura de ESPN/SBR es idéntica a la de Bet365 el 81 % de las veces y se aparta 1 carrera o más el 1,5 %; en 2024 se aparta ≥ 1 el 14 % y en 2025 **el 49 %**. Los métodos ACTIVOS de la MLB (VUELO, CALOR) se aprobaron en parte con esas aperturas de 2024-26.
**Repaso obligado (R1):** rehacer VUELO y CALOR en 2021, 2024 y 2025 (hasta el 16/08) con la apertura y la cuota de Bet365, con la misma señal. También A1 y A2 en esos años. Se informa al lado de lo que daba ESPN en los mismos partidos. Se avisa si con Bet365 el ROI baja de 0.

## Resultado M1 (abierto una vez)
- A1 (apertura modelo B → Menos): 2022-23 +4,0 % (n 540, z 0,92), media carrera peor −5,9 %. No aprueba.
- A2 (regla simple frío + contra → Menos): +7,1 % (n 91, z 0,78), media peor −2,1 %. No aprueba.
- A3 (modelo campo propio L 1000 → Menos 5 %): **+22,8 % (n 149, z 3,45)**, 2022 +24,8 %, 2023 +21,2 %, media peor +14,5 %. Lo puse como «informativo» por error: es la regla principal congelada en `mlb_campo_propio/`. Al ser > 15 % es sospechoso. Antes de decir nada, intento tumbarlo (escrito antes de calcular):
  T1 programa propio, independiente, sin reutilizar el código del estudio · T2 entrenar solo con 2011-21 y sin 2022 · T3 DraftKings y cierre · T4 normales solo de años anteriores (2021 y 2022 son pocos: se usa además 2024-26 como hoy en el motor) · T5 azar: barajar el tiempo entre partidos del mismo campo y mes, 300 veces · T6 sin 5 mejores días ni mejor campo · T7 quitar lo que avise A1 (línea alta) · T8 los ocho puntos originales con 2014-26 completo, sobre todo media carrera peor > 0 · T9 2021, 2024, 2025 con apertura de Bet365 en vez de la de ESPN.
  Como se miraron 5 reglas, el listón sube a z ≥ 2,58. «Aprueba» si cumple T1-T9 con ROI ≥ 3 % y la media peor > 0 en el total; si falla algo, papel reforzado.
- VUELO (ACTIVO): 2022-23 **−2,4 %** (n 161); cinco temporadas con Bet365 −4,8 % (n 410); 2021-26 −0,9 % (n 532).
- CALOR (ACTIVO): 2022-23 +8,7 % (n 152, z 0,97); cinco temporadas con Bet365 +3,5 % (n 290).

## A3: pruebas para tumbarla (salida_a3*.txt)
T1 programa propio: +22,4 % (n 148, z 3,37) ✔ · T2 entrenado hasta 2021: +20,4 % ✔ · T3 DraftKings +24,8, Caesars +21,8, FanDuel +22,1, cierre +16,8 %, media peor +14,1 % ✔ · T4 normales solo de años anteriores: +9,3 % (n 92, z 1,0), más flojo (con 1-2 años de GFS lo normal sale mal) ~ · T5 azar 0 de 200 ✔ · T6 sin 5 días ni mejor campo +14,5 % ✔ (en 2021-26, quitando 3 campos, −1,4 %) ~ · T9 con Bet365 en 2021-25: +11,9 % (n 375, z 2,55), 2025 −7,6 % ✔ · **T8 media carrera peor en todo 2014-26: −1,6 % ✘** (2021-26: +2,8 %).
**Por el listón escrito (T8) NO pasa a dinero: papel reforzado.**
### Segunda muestra, escrita antes de calcularla
Los años 2011-13 (y 2010 si hay tiempo guardado) solo han servido para ENTRENAR el modelo; nunca se han examinado sus apuestas. Se predicen entrenando solo con 2014-26 (A3, mismos frenos y 5 %). Confirma si ROI ≥ 3 %, z ≥ 1,65 y media peor > −2 %. Después se repite T8 con todo. No se cambia el veredicto si T8 total sigue ≤ 0.
**Resultado 2010-13 (n 280): +4,5 %, z 0,82, media peor −4,9 %: NO confirma.** Con todo 2010-26: +9,9 % (n 1.289, z 3,98), media peor −0,2 %. Veredicto: papel reforzado; no a dinero.

## Resultado M2
211 terminados, solo **6** con línea ≥ 15: −5,9 %. Sin muestra; la fórmula sigue en papel. Diagnóstico aparte (salida_m2_audita.txt): las aperturas de ESPN BET 2025 tampoco aportan nada sobre el cierre en la universidad (peso 0,03 ± 0,11), pero elegida y jugada AL CIERRE la fórmula sigue dando +26,9 / +15,5 / +16,9 % (2024, 25, 26) y los tres métodos activos (raro, contra, suma) ganan al cierre los tres años. Ese dato malo no los tumba.

## Resultado M3 (56.845 partidos, 22 divisiones, Bet365 de verdad)
Jul-2019 a sep-2023 (independiente): +0,5 % (n 652, z 0,14) y **contra el cierre −1,1 % (z −3,6)**; oct-2023 a hoy +3,1 % (n 448, z 0,69) y contra el cierre −1,2 %. NO aprueba: prevé algo del movimiento (R 0,22) pero no cubre el margen de Bet365. **Se cierra** en las ligas de football-data.

## M4 (escrito antes de calcular): PRETEMPORADA DE LA MLB, método ACTIVO desde febrero
Se aprobó con una sola casa por partido (ESPN: Bet365 2021-23; en 2025 todo ESPN BET, la fuente que acaba de salir mala).
- **P1 repaso de precio:** los mismos partidos de 2022-25 con la apertura de DraftKings / Caesars / BetMGM / Bet365 (SBR); misma señal con la línea de la casa nueva.
- **P2 muestra nueva:** partidos de pretemporada de SBR 2022-25 que no estaban en `pri.pkl`, en los 21 campos del motor, con sus normales y centro del motor y GFS de la víspera. P ≤ −1 → Menos. Confirma si n ≥ 40, ROI > 0 y z ≥ 1; alarma si ROI < 0 con n ≥ 40.
Casa: Bet365; si falta, DraftKings, Caesars, BetMGM, FanDuel.

## Resultado M4
- P2: solo 20 partidos nuevos en los 21 campos: sin muestra.
- **P1: PRETEMPORADA confirmada a precio real de varias casas.** Con los campos, normales y centro del motor: +19,0 % (n 197, z 2,77), 2022-25 en verde cada año; media peor +12,8 %; cierre +16,9 %. Bet365 sola +14,2 % (n 150, z 1,82), DraftKings +23,0, Caesars +21,8, BetMGM +21,6, FanDuel +20,3 %. No dependía de la fuente mala de ESPN.

## A3 congelada para 2027 (`a3_2027.json`, hecho con `prog/congela_a3.py`)
Entrenada con 2011-26, apertura de Bet365 en 2021-25 (la de ESPN 2025 es mala), 21 campos abiertos, GFS 12 UTC de la víspera. Previsión ≤ −0,105 → Menos a la apertura; ≥ +0,933 → Más (solo papel). Unas 80 Menos al año, la mitad en abril y mayo. Acierta 59 / 67 / 75 % con +0, +1 y +2 carreras (un partido cualquiera, 52 / 61 / 69 %).
Examen: 30/06/2027 con n ≥ 60 (ROI ≥ 5 %, z ≥ 1, media peor > 0); segundo y último al acabar la temporada con n ≥ 90 y z ≥ 1,65.
**Qué habría que tocar en el motor (no tocado):** en `beisbol-tiempo.mjs`, regla nueva junto a `vuelo`, leyendo `a3_2027.json`; `gfs_campos.py` debe guardar u y v además del viento hacia fuera; en papel y sin Telegram. Aviso solo si la línea sigue igual o más alta que la apertura: con media carrera menos ya no gana.

## Orden de las reglas en papel (euros al año a 50 € si fuera cierta × probabilidad; a ojo, para decidir por dónde empezar)
| Regla | €/año | Prob. | Producto | ¿Muestra ya? |
|---|---|---|---|---|
| BEISBOL_FORMULA | 1.500 | 60 % | 900 | M2: solo 6 apuestas. 2023 ya estaba gastado |
| Hockey fuera de la NHL, visitante que jugó ayer | 1.100 | 30 % | 330 | No hay cuotas gratis de otras temporadas |
| MLB apertura modelo B (A1) | 500 | 40 % | 200 | Sí, M1: +4,0 %, no llega |
| MLB campo propio (A3 / A2) | 320 | 60 % | 190 | Sí, M1: A3 +22,8 %, falla una prueba |
| Femenino, tercer partido → Menos | 390 | 40 % | 155 | No: 2019-26 ya usado entero, antes no hay línea |
| Goles a la apertura (fútbol) | 700 | 20 % | 140 | Sí, M3: se cierra con Bet365 |
| Descanso modelo + trío, ritmo, ≤ 10 puntos | importe, no apuestas nuevas | 50 % | – | 2008-21 y Kalshi ya usados |
| 1.er cuarto femenino | 300 | 20 % | 60 | No hay línea en directo de otros años |
| Árbitros con poca historia | 50 | 60 % | 30 | No: desde 2018 ya usado; antes se ajustó el modelo |
| Frío raro fuerte | importe | – | – | Mismos partidos; 2023 tiene muy pocos fríos (mayo-junio) |
| AFL/NRL líneas que se contradicen | 80 | 35 % | 30 | 2025-26 existe SIN ABRIR en `estudios_mundo`; no lo abro por las normas |
| Gran favorito con total corto en otros deportes | – | – | – | NFL, NCAAB, femenino, NBA, WNBA, hockey, fútbol y béisbol ya probados |
| Campeón recién coronado | 60 | 10 % | 5 | 2005-12 (−14,7 %) y ligas extra (−5,2 %) ya fallaron: cerrar |
| NHL número redondo | 100 | 30 % | 30 | Sin cuotas gratis de tiros de otros años |

## Fuentes miradas y descartadas
iampreetdave/odds-api-data (una sola foto, 16/04/2026) · ovignez-hash, minmaxxxer, minmaxerdev (muestras de un servicio de pago y Pinnacle) · Hugging Face (nada con cuotas de béisbol universitario) · Zenodo (el contenedor no llega) · sóftbol, NAIA, Division II/III, G League, ligas de verano: nadie publica línea gratis.
## Fallos y desvíos
1. Puse A3 como «informativo» y era la regla principal: lo digo, y por eso el listón se subió a z 2,58 antes de las pruebas. 2. T4 con solo 1-2 años de normales es floja por falta de datos. 3. CALOR se calculó con GFS; el motor usa Open-Meteo de la víspera. 4. SBR no da la hora de la apertura: «apertura» es la primera línea que vio cada casa. 5. 2025 llega solo al 16/08.
