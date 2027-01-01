# Especialista en noticias (ola 4). Escrito el 1/01/2027 ANTES de calcular ninguna ganancia
Antes de escribir solo se ha mirado qué columnas, años y cuotas hay. No se repite lo cerrado: QB suplente/tocado/que vuelve en la NFL, línea ofensiva y virus NFL, portero de la NHL, rotaciones y sancionados en fútbol, estrella que falta en baloncesto universitario, parte oficial de la NBA con precio de 2025-26.

## Cuándo se sabía
- **[A]** = la señal sale solo de partidos ANTERIORES (se sabe con días).
- **[H]** = se ve en la alineación o en la lista de bajas del mismo día (30-240 min antes). La cuota es la de cierre, posterior a la noticia: es la apuesta prudente. Si solo se confirma al saque (universitario), se dice.

## Precio
Cuota guardada de la casa; si no hay, 1,909 (se marca). Línea de cierre. Hockey y béisbol, ganador con cuota real de cierre. z agrupada por día.

## Fases y listón
Pasa a CIEGO lo que tenga ROI > 0, n ≥ 30 y z ≥ 1 en ENTRENO y en ELEGIR. El CIEGO se abre una vez. Aprueba: ROI ≥ 3 %, n ≥ 100, z ≥ 2 (con k reglas abiertas, z de p = 0,025/k). Después, las pruebas para tumbarla de REGLAS.md.

| Bloque | ENTRENO | ELEGIR | CIEGO |
|---|---|---|---|
| Q universitario (temporada) | 2007-2014 | 2015-2019 | 2020-2026 |
| B NBA hándicap (2012+) | hasta 2016-17 | 2017-18 a 2020-21 | 2021-22 en adelante |
| B NBA total (2017+) | hasta 2018-19 | 2019-20 a 2021-22 | 2022-23 en adelante |
| B WNBA | 2017-2021 | 2022-2023 | 2024-2026 |
| B NCAAB hombres | 2010-2017 | 2018-2021 | 2022 a 25/12/2026 |
| B NCAAB mujeres | 2018-2022 | 2023-2024 | 2025 a 25/12/2026 |
| M MLB | 2010-2014 | 2015-2017 | 2018-2021 |
| N NHL (SBR hasta 2022, ESPN desde 2023) | 2010-2016 | 2017-2021 | 2022 en adelante |
| F fútbol | 7/2012-6/2018 | 7/2018-6/2022 | 7/2022 en adelante |

## Q. Universitario: el mariscal (partidos con ≥ 1 equipo FBS)
QB titular de un partido = quien lanza más de los 5 primeros pases de su equipo. **QB1** = titular en ≥ 60 % de los partidos anteriores de la temporada (mínimo 3). Sin ≥ 3 previos, no hay señal. Si los dos equipos tienen señal, fuera.
- Q1 [A] QB1 empezó el partido anterior pero lanzó otro el último pase del equipo, QB1 con < 60 % de los pases y diferencia final ≤ 21 (se rompió o lo quitaron).
- Q2 [H, a veces solo al saque] primer partido sin él: fue titular en el anterior y hoy no lanza ningún pase.
- Q3 [A en gran parte] tampoco lanzó en el partido anterior y hoy tampoco lanza.
- Q4 [H] vuelve: no lanzó en el anterior y hoy es titular.
- Q5 [H] bowl (postemporada) sin QB1 (traspaso, draft o lesión).
Cada una: contra su equipo al hándicap, a favor, Menos del total. **15 variantes.**

## B. Baloncesto
**Estrella**: ≥ 8 partidos del equipo jugados, ella en ≥ 50 % de ellos con ≥ 25 min de media y ≥ 20 % de los puntos del equipo cuando juega. **Habitual**: ≥ 20 min de media (15 en universitario) y jugó ≥ 70 % de los últimos 10 del equipo hasta el partido en que dejó de jugar. Solo temporada en curso. Se compara con quién jugó de verdad (minutos > 0).
- B1 [H] estrella falta hoy, jugó el anterior. B2 [A en gran parte] falta hoy y faltó el anterior (≤ 30 días desde su último partido). Solo NBA y WNBA.
- B3 [H] estrella vuelve tras ≥ 5 partidos del equipo sin jugar. B4 [A] volvió en el partido anterior (segundo partido).
- B5 [H] bajas masivas: ≥ 3 habituales del equipo no juegan hoy y los tres jugaron alguno de los 3 últimos; el rival, ≤ 1.
- B6 [A/H] solo NBA: debut con equipo nuevo, a mitad de temporada, de un jugador con ≥ 18 puntos de media esta temporada.
B1, B2, B3, B5: contra, a favor, Menos. B4 y B6: contra, a favor. NBA 16, WNBA 14, NCAAB hombres 8, mujeres 8. **46 variantes.** Las reglas F y M en papel de `quinteto/` no se tocan.

## M. MLB: alineación floja (Retrosheet GL + cuota de cierre de SBR)
**Habitual**: titular en ≥ 70 % de los 20 partidos anteriores del equipo. **De los buenos**: además, bateó de 1.º a 5.º en ≥ 60 % de sus titularidades.
- M1 [H] faltan ≥ 4 habituales. M2 [H] faltan ≥ 2 de los buenos. M3 [H] M2 y es partido de día tras uno de noche la víspera. El rival no cumple la misma condición.
Cada una: contra (ganador), a favor (ganador), Menos. **9 variantes.**

## N. NHL: patinador estrella
Estrella: ≥ 15 partidos del equipo, ≥ 18 min de media y ≥ 0,9 puntos por partido esta temporada.
- N1 [H] falta hoy y jugó el anterior. N2 [A en gran parte] falta hoy y el anterior (≤ 30 días). N3 [H] vuelve tras ≥ 5. N4 [H] ≥ 4 habituales (≥ 14 min, ≥ 70 % de los últimos 10) faltan hoy habiendo jugado alguno de los 3 últimos; rival ≤ 1.
Cada una: contra (ganador), a favor, Menos. **12 variantes.**

## F. Fútbol: el goleador no está en el once (Transfermarkt + football-data)
Goleador: ≥ 8 partidos de liga del equipo, ≥ 30 % de los goles del equipo en sus últimos 20 partidos de liga (mínimo 5 goles) y titular en ≥ 70 % de esos 20.
- F1 [H] no es titular y lo fue en el anterior. F2 [A en gran parte] no es titular ni lo fue en el anterior. F3 [H] vuelve al once tras ≥ 5 partidos sin serlo.
Para F2 y F3 los 20 partidos se cuentan hasta su última titularidad (≤ 60 días).
Cada una: contra (hándicap asiático), a favor, Menos 2,5. **9 variantes.**

**Total: 91 variantes.** Por azar llegarían a CIEGO unas 2 y aprobaría ~0,05.

## Sin dato o parado
- **Entrenador interino en el universitario**: la lista con fechas está en Wikipedia, que respondió «demasiadas peticiones»: se deja y no se busca otra vía.
- **Abridor cambiado a última hora en la MLB**: la línea de SBR no guarda quién estaba anunciado. Programa preparado (`descarga_mlb_horas.py`).

## Resultado de ENTRENO + ELEGIR (1/01/2027): pasa 1 de 91
**B5 en NCAAB hombres**: al equipo le faltan ≥ 3 habituales y al rival ≤ 1 → contra él al hándicap. +33,2 % (n 43, z 2,54) y +19,4 % (n 68, z 1,56). Los otros 90 se cierran (`salida_*.txt`).
## Enmienda, escrita ANTES de abrir ese CIEGO
He mirado los casos de ENTRENO + ELEGIR uno a uno. 13 de 157 son cajas incompletas de ESPN (minutos del equipo < 195 o puntos que no suman el marcador): no son bajas. **Se excluyen en todas las fases**; sin ellas, +35,0 % (68 filas, con los partidos sin línea contados) y +14,9 %. Nada más cambia.
- Examen, una vez: 2021-22 al 25/12/2026. Aprueba con ROI ≥ 3 %, n ≥ 100 y z ≥ 2 (k = 1).
- Solo como información, con la misma apertura: 2 o más y 4 o más bajas; equipos con ≥ 3 que ya faltaban en el partido anterior; por temporada; por casa; un punto peor; línea de apertura.
- Duda que no resuelve el dato: quién no juega se confirma con seguridad al empezar. La caja de ESPN es posterior.

## Resultado del examen de B5 (abierto una vez): NO aprueba
+5,4 % (n 142, z 0,71), y con un punto peor −3,9 %. El equipo rinde solo 0,5 puntos peor que la línea de cierre: la baja masiva ya está contada. Se cierra a la línea de cierre.
Dato informativo: contra la línea de SALIDA gana en las tres fases (+40 %, +23 %, +25 %; n 30, 56 y 74). No vale como regla: al salir la línea todavía no se sabía quién iba a faltar. Dice que la noticia llega DESPUÉS de la salida.

## Añadido R (1/01/2027, escrito ANTES de calcularlo): la noticia de ayer contra la línea de SALIDA
Pregunta honrada: lo que ya se sabe por el partido ANTERIOR, ¿está en la línea de salida? Señal [A] pura, sin mirar quién juega hoy. NCAAB hombres y mujeres (únicos con hándicap de salida).
- R1: en el partido anterior del equipo faltó su estrella (definición de B). R2: faltaron ≥ 2 habituales. R3: faltaron ≥ 3. El habitual o la estrella tenía que haber jugado alguno de los 3 partidos previos a ese. El partido anterior fue hace ≤ 10 días. El rival no tiene la misma señal. Cajas completas en ese partido anterior.
- Apuestas: contra su equipo al hándicap de salida y Menos al total de salida, a la cuota guardada o 1,909. 3 × 2 × 2 = **12 variantes**. Mismas fases y listón; con k abiertas, z de 0,025/k. Lo que pase se mira también a la línea de cierre: si solo gana a la salida, hace falta precio real antes de dar dinero (en otro estudio de la casa, la ventaja de la línea de salida del universitario se perdió en pocas horas).
**Total del trabajo: 103 variantes.**

## Resultado de R en ENTRENO + ELEGIR: pasa 1 de 12
**R1 hombres, contra, a la línea de salida**: +4,8 % (n 722, z 1,29) y +10,5 % (n 888, z 3,66). En mujeres no hay línea de salida antes de 2024: no puede pasar.
Fijado ANTES de abrir el ciego (2023-24 al 25/12/2026, n 971; en 2021-22 y 2022-23 no hay línea de salida): aprueba con ROI ≥ 3 % y z ≥ 2. Después, en este orden: media línea y un punto peor; cierre; por temporada; sin los 5 mejores días y los 3 mejores equipos; azar dentro del mismo mes (1.000); cuánto se mueve la línea hacia nuestro lado; y si la estrella juega hoy o no (esto último solo explica, no se sabe al apostar).

## Resultado del examen de R1 (abierto una vez): NO aprueba
Ciego 2023-24 a dic-2026: **−0,7 % (n 971, z −0,23)**; media línea peor −4,5 %; cierre −2,3 %; sin los 5 mejores días −3,4 %. La línea sigue moviéndose 0,35 puntos hacia nuestro lado, pero eso no paga el margen. Lo que hubo hasta 2021 (+4,8 y +10,5 %) ya no está. Se cierra.

## Añadido N-NBA (1/01/2027, escrito ANTES de calcularlo): lo mismo en la NBA con la línea de salida de SBR
Motivo: Dare, Dennis y Paul (2015) publican que la línea de SALIDA de la NBA falla cuando falta un jugador. Datos SBR 2007-08 a 2022-23 (salida y cierre, 1,909). ENTRENO 2008-2013 · ELEGIR 2014-2018 · CIEGO 2019-2023. Mismas R1, R2 y R3 [A] (partido anterior del equipo), contra al hándicap de salida y Menos al total de salida: **6 variantes**. Total del trabajo: **109**. Se enseña también el cierre. Mismo listón.

## Resultado de N-NBA: 0 de 6 pasan. El ciego no se abrió
De −16,6 % a +2,4 % a la línea de salida. Lo publicado en 2015 no da dinero.

## Veredicto (1/01/2027): 109 variantes, 2 llegan al ciego (por azar se esperaban ~3) y APRUEBAN 0
Regla general que sale de aquí: la casa ya cuenta la baja. Apostar A FAVOR del equipo con la baja (esperar que el mercado exagere) también pierde en casi todos los bloques.
Fallos encontrados y corregidos: 13 cajas incompletas de ESPN parecían bajas masivas; «falta hoy» contra la línea de salida parecía ganar +25 % porque la línea salió antes de la noticia (trampa de hora, no es ventaja).
Límites: en el universitario la baja se confirma al saque; no hay hora de la noticia en ninguno de estos bloques, solo «antes del cierre». B3 y F3 (vuelta tras lesión larga) tienen menos de 65 casos por fase: cerradas por falta de señal, no demostradas nulas.

## Preparado: la hora exacta en la MLB (sin lanzar; `preparado/`)
La web oficial de la MLB parece guardar el estado del partido en cada momento. **Sin comprobar**: no sé si los estados de ANTES del partido se conservan. Por eso el primer paso es la orden `sonda`. Si no los hay, se cierra.
Reglas congeladas (3 variantes, escritas sin ver ningún dato):
- **ALI.** L = hora en que sale la segunda de las dos alineaciones, entre 6 h y 30 min antes. Si a un equipo le faltan ≥ 2 de los buenos (M2) y el rival no cumple → comprar al rival (KXMLBGAME) al precio de venta de L + 10 min.
- **ABR.** El abridor anunciado 12 h antes cambia entre 6 h y 20 min antes, y el que se cae llevaba ≥ 5 aperturas esa temporada → (1) contra su equipo y (2) Más en la línea central de KXMLBTOTAL, al precio de venta del cambio + 10 min.
- Precio: venta real + comisión 0,07·p·(1−p). Una por partido. Dobles jornadas fuera.
- Fases 2026: ENTRENO hasta el 31/05 · ELEGIR 1/06-20/07 · CIEGO 21/07 al final. Si Kalshi tiene 2025: ENTRENO 2025 · ELEGIR hasta el 30/06/2026 · CIEGO después. Mismo listón.
- Casos esperados: ALI, unos 400 por temporada (M2 dio 1.424 en 2018-21). ABR, pocos; no he podido medir cuántos, así que puede quedarse sin muestra.
- Aviso: M2 a la línea de cierre ya pierde (−2,9 % y −5,0 %). Solo puede ganar si Kalshi tarda más de 10 minutos.

## Estudios y fuentes (leído solo el resumen del buscador)
- Dare, Dennis y Paul 2015, NBA: la línea de salida falla cuando falta un jugador. https://ideas.repec.org/a/eee/finlet/v13y2015icp130-136.html → probado aquí: no da dinero.
- Interinos en bowls: 29-31-1 contra el hándicap desde 2005. https://www.actionnetwork.com/ncaaf/college-football-bowl-game-betting-interim-coaches
- Interinos universitarios en 2021: 26-32. https://www.actionnetwork.com/ncaaf/nebraska-oklahoma-how-teams-perform-after-head-coach-fired-betting-against-the-spread
- QB suplente NFL: 14-13-3 en una temporada. https://africa.espn.com/sports-betting/story/_/id/38799454/hype-trap-nfl-year-backup-qb
- Partes oficiales en el baloncesto universitario: SEC, último 90 min antes. https://abcnews.go.com/Sports/wireStory/sec-release-player-availability-reports-sports-betting-safeguard-113255827 · Atlantic 10, ~2 h 45 min antes. https://atlantic10.com/sports/2025/12/3/availability-reporting-mbb-current · NCAA. https://www.ncaa.com/di-mens-basketball-player-availability
- Polymarket: ~80 minutos hasta el máximo de cada movimiento, todo tipo de noticias. https://cryptobriefing.com/polymarket-repricing-lag-80-minutes/
- Datos: Retrosheet (https://github.com/chadwickbureau/retrosheet), fichas de sportsdataverse (https://github.com/sportsdataverse/sportsdataverse-data).
