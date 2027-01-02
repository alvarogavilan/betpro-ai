# Exploración del 8/12/2026: buscar más especialistas «tipo viento NFL»

Mismo método que el resto de comités: ENTRENO → ELEGIR → CIEGO, con aprobación solo si el ciego da ROI > 0 y z > 1,65.

| Prueba | Datos | Familias | Aprueban |
|---|---|---|---|
| MLB: viento hacia fuera/dentro, calor, frío, lluvia, Coors | Retrosheet + SBR 2010-21, 26.655 partidos | 24 | 0 |
| MLB: árbitro principal (tasa previa de «más») | ídem | 2 (8 variantes) | 0 |
| MLB: día tras noche, primer partido de serie, zurdos, favoritos, líneas, mes | ídem | 28 | 0 |
| NCAAB: altitud, descanso, neutral, grandes favoritos | SBR 2007-21, 53.159 partidos | 27 | 0 |
| NBA/NHL: back-to-back | HF 2024-26 | — | 0 (cambia de signo entre temporadas) |
| Fútbol: motivación de final de temporada | football-data 2005-26, 157.983 partidos | 18 | 0 |
| Fútbol: hora, día, Navidad, agosto, final de temporada, árbitro | ídem | 27 | 0 |
| Fútbol: Bet365 vs precio justo de Pinnacle/exchange | ídem | 7 (35 variantes) | 0 (la ventaja de 2017-20 desapareció desde 2021) |
| Tenis: cansancio (juegos/tie-breaks de ayer), resaca de título | tennis-data 2012-23, 49.893 partidos | 7 | 0 |
| Caballos: cajón de salida por hipódromo | PMU 2014-26, 1,8 M participantes | 4 | 0 (comisión del 25 %) |
| AFL / rugby | — | — | sin cuotas históricas gratuitas accesibles (aussportsbetting 403, footywire 503) |

Los scripts de esta carpeta leen datos del scratchpad de la sesión (sbr/, retro/, fd/, tenis/); se guardan como constancia.

## NFL: otros factores de tiempo PREVISTO (workflow nfl-viento-previsto, 8/12)
12 familias (lluvia, nieve, rachas, frío, calor, viento con hándicap, viento o lluvia, calma → más). Elegir 2022-23, ciego 2024-26. Aprueban: ninguna.
Lo más cercano: «viento ≥10 o lluvia ≥2 mm → menos» ciego +11,1 % (n 122, z 1,30).
Regla vigente (viento previsto ≥10 → menos): 2022-25 +17,1 % (n 162); 2024-26 +6,6 % (n 111, z 0,73); 2026 en curso +13,5 %. Se mantiene a stake 1×; vigilar.

## Subagentes (8/12): NFL EPA/ritmo/viajes (13 fam., 80 var.), MLB bullpen/abridores (18 fam., 57 var.), tenis Elo/superficie (18 fam., 173 var.), fútbol modelos de tiros/Dixon-Coles (8 fam., 168 var.) → 0 aprobadas. NHL SBR 2011-22 prueba rápida (9 var.) → 0.

## Proyectos abiertos replicados (8/12, scripts en ../opensource_8dic/)
Kaunitz «B365 vs media del mercado» fútbol (temprano y cierre) y tenis, steam apertura→cierre (fútbol 1X2, MLB dinero/totales, NCAAB hándicap/totales), sesgo favorito-longshot (fútbol y tenis), equipos «empatadores», pi-ratings + mercado. 66 variantes → 0 aprobadas. Solo pasaron TRAIN y CHOOSE: ninguna (Kaunitz tenis α 0,03 falló en TRAIN; ciego +6,0 % n 307 z 0,82).

## Ronda de la tarde (8/12): esports, virtuales y literatura
- Esports clásicos (Polymarket 7.392 partidos + Leaguepedia): 15 familias, 236 variantes → 0. Pendiente: mercados de mapas (workflow esports-mapas).
- Esoccer (Battle 8', GT 12'): 247k resultados + 4.500 con cuotas, ~480 variantes → 0. El «rebote» no existe (inercia mínima, r=0,007).
- eBasketball (Battle/GT): 78 variantes → 0. Pista sin aprobar: directo tras el 1.er cuarto (depende de la línea en vivo).
- Galgos/carreras ANZ, AFL/NRL/A-League/NBL Betfair, deportes minoritarios → 0 (back@100 en directo: no verificable).
- Literatura académica (17 familias, 181 variantes: Wheatcroft, ascendidos, Levitt, FLB, empate, Moskowitz, rachas ATS, prime time…) → 0. Seguimiento sin dinero: under en prime time NFL.
- Comité vigilante de virtuales (scripts/comite/virtuales): registra cada 10 min líneas y cuotas públicas de esoccer, liquida en papel, explora una rejilla y solo aprueba con partidos posteriores al registro de cada regla.

## Mapa deporte × mercado (9/12) y pruebas nuevas
436 variantes nuevas en 15 familias (fútbol AH por línea/liga/movimiento, más/menos 2,5 por liga/cuota/movimiento, rachas; MLB run line; NCAAF Bet365 vs Pinnacle) → 0 aprobadas (1 pasó TRAIN+CHOOSE y falló en BLIND).
Aviso de método: un cruce de nombres mal hecho en NCAAF dio una falsa «aprobada» (+30 %); cualquier cruce de nombres debe verificarse contra la fuente de resultados.
Huecos sin datos gratis con cuotas: ambos marcan, córners/tarjetas, marcador exacto, descanso/final, goleadores, totales por equipo, otras líneas de goles; sets/juegos en tenis; 1.ª parte/cuartos NBA, F5 MLB, puck line NHL; snooker, balonmano, voleibol, golf, F1, boxeo, rugby union. Vía posible: datos históricos BASIC de Betfair (descarga del usuario) o registro propio hacia delante.
Scripts: scripts/comite/mercados_9dic/.

## Comité físico (tiempo del día y descanso) — 9/12/2026
- Fútbol: 75.827 partidos con tiempo real (2012-2026, 22 ligas); tenis: 14.210 partidos ATP/WTA (2020-2026).
- 304 familias (viento, rachas, lluvia, calor, frío, altitud, descanso corto × más/menos, favorito/no favorito): **ninguna pasa entreno + elegir**; aprobadas 0 (por azar ~0,4).
- Conclusión: en fútbol y tenis el tiempo del día ya está en la cuota; el viento solo funciona en la NFL.

## Esports: todos los mercados de Polymarket (LoL, Dota 2, HoK) — 9/12/2026
- 5.407 eventos (LoL 2.100, Dota 2 2.100, HoK 1.207; CS2/Valorant 0 por la consulta de la API), 195.815 precios mercado × momento.
- Sin filtros salieron «aprobadas» con +90 % (pentakill, rampage, inhibidores): **falsas**, precios de 0,50 sin operaciones. Lección: exigir volumen y precio vivo.
- Con filtros (volumen ≥ 2.000 $, precio que se mueve antes de la apuesta, mercado no cerrado): 23.198 filas, 2.465 variantes, 7 pasan entreno+elegir.
- Pasan el examen ciego 2 (LoL ganador de serie en directo a los 60 min, favorito ≥0,75, n=95, +8,1 %, z=2,08; LoL total de mapas en directo a los 60 min, lado 2, n=226, +13,7 %, z=1,81), pero por azar se esperaban ~3,2 → **no se dan por buenas**; quedan en vigilancia en papel.

## Kalshi: todos los mercados deportivos (9/12/2026, workflow kalshi-comite, run 48197331632)
- 3.970.511 mercados liquidados (MLB, NFL, NBA, NHL, NCAA, fútbol, tenis, golf, UFC, esports…; ganador, spread, totales, props de jugador, parciales); 1.277.624 con velas de precio.
- Antes del partido, todos los tramos de precio pierden tras comisión (de −23 % en 0,02-0,10 a −1 % en 0,90-0,98): sesgo favorito/no favorito clásico, sin hueco.
- Con el «último precio» salen 39 «aprobadas», todas a mitad de partido y del lado «no» (props): **falsas**. Con el precio real al que se podía comprar (ask de la vela) + comisión: **0 aprobadas** (solo 4 pasan entreno+elegir).
- Conclusión: en Kalshi no hay ventaja ejecutable con reglas simples. Lección: en directo, probar siempre con el ask real, nunca con el último precio.

## Polymarket: todos los deportes salvo esports (9/12/2026, workflow poly-deportes)
- Consulta que funciona: gamma exige `Accept-Encoding: gzip` en /events y /events/keyset con limit>50 (sin ella: 406 `{"error":"gzip_required"}`). Con gzip funcionan `/events?series_id=X&closed=true&limit=100&offset=N&order=startDate&ascending=false` y `/events/keyset?series_id=X&closed=true&limit=100&order=startDate&ascending=false` (+ `&after_cursor=<next_cursor>`). Sin gzip solo responden `limit=50` y `/events/pagination`. Arreglo de mapas_poly.py: añadir esa cabecera y descomprimir.
- Comisión: Polymarket cobra en deportes (`feesEnabled`, `sports_fees_v3`, rate 0,05, exponente 1, solo taker): el 77 % de los mercados con precio la tienen. Coste usado: precio + 1 céntimo + 0,05·p(1−p).
- Datos (desde 2024, volumen ≥2.000 $): 101.080 eventos y 294.051 mercados con precios de −24 h a +8 h. Fútbol 165k, baloncesto 43k (NBA, NCAAB), tenis 34k (ATP, WTA, ITF), MLB 23k, fútbol americano 17k, NHL 8k, UFC/boxeo 1,6k, cricket 1k, golf 0,5k. F1 sin eventos; futuros sin serie de precios (prices-history no devolvió la ventana de 60 días).
- 1.ª pasada (todas las líneas): 54 familias con ROI ciego >30 % → precios fantasma de líneas alternativas, marcador exacto y «partido completado» a 0,50. Descartada.
- Pasada válida (solo línea principal, volumen ≥10.000 $, precio vivo antes de apostar, mercado abierto): 896 familias; 38 pasan entreno+elegir (por azar ~23); 10 aprueban (5 distintas; por azar ~1,9) y 10 sospechosas (ROI ciego >30 %, casi todas ITF).
  - Empate en directo (fútbol): «sí» 0,30-0,45 a +60 min ciego +11,9 % (n 685, z 2,36); 0,30-0,45 a +30 min +17,0 % (n 475, z 2,66); 0,15-0,30 a +60 min +28,4 % (n 513, z 3,42). Coherente con la calibración previa (empate a 0,25 sale el 35 %, n 234).
  - Marcador exacto «no» 0,70-0,85 a +30 min: +16,9 % (n 90, z 4,61).
  - No favorito 0,15-0,30 previo (todos los deportes): +24,8 % (n 662, z 3,29), arrastrado por ITF (sospechoso).
  - Baloncesto, ganador que bajó >5 pts en 24 h, precio <0,40: +21,6 % (n 137, z 1,66).
- Lectura: hándicap y totales de la línea principal están bien calibrados (desvío ≤3 pts); el único patrón ancho y repetido es el **empate infravalorado en fútbol** (previo y directo). Precios de prices-history = último/medio, no libro ejecutable: antes de dinero real, registro hacia delante del libro de órdenes del empate en directo.
- Scripts: scripts/comite/polymarket_deportes/ (poly_datos.py, comite_poly.py); el workflow puede reutilizar los datos de un run con `reusar_run`.

## NCAAF con viento (9/12/2026)

11.279 partidos ESPN 2014-2026 con líneas; viento medido en 5.397 y previsto (archivo de previsiones) en 3.593 del examen a ciegas. Cuota -110.

- Viento previsto → menos: ≥8 mph −2,7 % (n 1.150), ≥10 mph −1,9 % (n 651), ≥12 mph −2,7 % (n 317), ≥15 mph +7,7 % (n 102, z 0,82). La elegida (≥15) falla a ciegas.
- Con línea alta (≥55) tampoco pasa.
- Contraste «viento → más» pierde siempre (−6 % a −17 %), coherente con que el viento sí baja algo los puntos, pero la línea universitaria ya lo descuenta.
- La regla NFL tal cual en universitario: −1,9 % a ciegas. **No aprueba nada.** La regla de viento se queda solo en NFL.

## Esports Polymarket con historial completo (9/12/2026)

Paginación keyset (sin el tope de 2.100) y gzip: 29.840 partidos (CS2 13.948, LoL 3.634, Dota 2 3.645, Valorant 3.093, R6 1.211, HoK 1.207, MLBB 1.057, OW 663, SC2 573, CoD 396, RL 413). Mercados: ganador de mapa, hándicap de mapas y rondas, totales de rondas y kills, par/impar, primera sangre, props de LoL/Dota.

- 6.333 familias; aprueban 2 (Dota 2 totales no favorito previo; CS2 hándicap de mapas no favorito previo) y por azar se esperaban ~8,2. **Ninguna ventaja.**
- Las 2 reglas de LoL en directo al minuto 60 que pasaron con 5.407 partidos ya no pasan: eran azar.

## NFL estructural: teasers de Wong, husos horarios, descanso, números clave, motivación, revancha, QB (10/12/2026)
Datos: nflverse games.csv (7.469 partidos 1999-2026, líneas de cierre) y NCAAF cfbfastR-data (14.552 partidos 2006-2025: mediana de casas + resultados de schedules/csv). Reparto por fecha: ENTRENO < 15/9/2013 ≤ ELEGIR < 20/9/2020 ≤ CIEGO (NCAAF: < 16/9/2017, < 2/9/2022). Hándicap/totales a −110; teasers de 2 patas a 1,91 / 1,83 / 1,80 (ROI = D·p² − 1).
- 10 familias, 239 variantes (132 evaluables con n suficiente). Pasan entreno+elegir: 4 (por azar ~6,0; ~3,3 sobre evaluables). **Aprueba 1** (por azar ~0,30; ~0,16).
- ✅ Teaser Wong, pata «no favorito +1,5/+2,5 con total <45» a 1,91: ciego +20,4 % (n 165 patas, z 2,23; pata gana el 79,4 %; equilibrio 72,4 %). **Con reservas**: (1) solo aprueba a 1,91, precio que hoy casi nadie da en 2 patas a 6 pts; a 1,83 el ciego da +15,4 % (z 1,74) pero no pasa entreno+elegir; a 1,80 +13,5 % (z 1,54); (2) emparejando patas reales de la misma semana salen 57 teasers en el ciego (+22 % a 1,83, z 1,91), por debajo de n 80; (3) la pata de favorito −7,5/−8,5 pierde en todas las eras (ciego 71,2 %; 2015+ 63,2 %). Lectura: el no favorito +1,5/+2,5 cruzando 3 y 7 sigue rindiendo (2022-26: 77-81 %); el favorito de Wong ya no. Pasa a **seguimiento en papel** a ≥1,83, no a dinero.
- NCAAF teasers: todas negativas (patas Wong 70,7 % a ciegas; los números clave pesan menos en universitario).
- Circadiano: «Pacífico vs Este/Centro de noche → oeste» pasa entreno+elegir pero falla a ciegas (+10,3 %, n 97, z 1,08). Pacífico a las 13h en el Este: nada (ciego −5 % a −11 %).
- Descanso (diferencia ≥3/≥4 días, jueves, lunes→domingo, internacional y semana siguiente): nada; internacionales con n < 30 por tramo.
- Números clave: ninguna línea concreta (±1…±14, totales 36-52) está mal puesta de forma estable; empates: 9,1 % a −3, 7,0 % a −7.
- Motivación final de temporada (posiciones calculadas de resultados), revancha de división, sobrerreacción tras paliza, visitante favorito ≥7,5 (ciego +19,8 % pero elegir −17 %), QB suplente/debutante, entrenador nuevo/interino: 0.
- Scripts y salida: scripts/comite/nfl_estructural/.

## Sobrerreacción del mercado y sesgo del público (10/12/2026, scripts/comite/sobrerreaccion/)
Literatura: Levitt 2004, Paul & Weinbach, Woodland, Borghesi, Moskowitz. Datos: SBR (páginas HTML de temporada, bajadas con el workflow sobrerreaccion-datos y guardadas en la release biblioteca-datos como sbr__html.zip) NBA 2007-23 (19.822 partidos), NHL 2007-22 (19.155; dinero y totales a cuota real), NFL SBR 2007-21 (4.025; solo movimiento apertura→cierre); nflverse NFL 2006-26 (5.611; cuota real); SBR xlsx MLB 2010-21 (28.005; cuota real) y NCAAB 2007-21 (57.113). Hándicap NBA/NCAAB a −110. NCAAF: el índice de SBR no enlaza sus temporadas (no se probó).
Familias: 1) resaca de paliza (margen o margen vs hándicap en el 10/5/2,5 % extremo, a favor o en contra) y total tras partido de muchos/pocos puntos; 2) rachas ATS, de victorias/derrotas y de «más/menos» (a favor y en contra); 3) Moskowitz apertura→cierre en NBA (hándicap y total), NHL (dinero y total) y NFL (hándicap y total); 4) equipos populares (Lakers/Celtics/Warriors/Knicks; Leafs/Canadiens; Yankees/Dodgers/Red Sox; Cowboys; Duke/Kentucky/UNC/Kansas, más lista ampliada) como favoritos, no favoritos, todos, y más/menos; 5) tras prórroga (total y hándicap); 6) totales extremos respecto a la media reciente de la liga, grandes no favoritos (NBA +10 a +15, NFL +9,5 a +14, NCAAB +15 a +30), grandes favoritos NHL/MLB; 7) inicio de temporada, final de liga regular, tras el All-Star (NBA), eliminatorias y zig-zag.
- **278 familias, 1.270 variantes. Pasan ENTRENO+ELEGIR 6; aprueban 0 (por azar ~0,3).**
- Las 6 que pasaron, en ciego: NBA tras partido muy por encima del total (ambos equipos) → más +21,4 % (n 37, z 1,42; n insuficiente); NCAAB prórroga y jugó ayer → menos +10,5 % (n 95, z 1,08); MLB tras partido muy por debajo del total → menos +3,9 % (n 383, z 0,81); NFL inicio de temporada → no favorito +0,4 % (n 240); NFL equipo popular no favorito → a favor −3,3 % (n 187; +20 % en elegir, se esfumó); NHL racha de «más» ≥4 → menos −3,6 % (n 467).
- Los mejores ciegos sin haber pasado ENTRENO+ELEGIR (no válidos, solo para vigilar): NCAAB racha sin cubrir ≥7 → a favor +25,2 % (n 100, z 2,81); NHL racha de «menos» ≥6 → más +23,2 % (n 87); NFL partido de los Cowboys → más +18,2 % (n 88). Con 278 familias, unas cuantas z>1,65 en ciego son lo esperado por azar.
- Moskowitz: ni seguir ni ir contra el movimiento funciona en NBA, NHL ni NFL (todas las variantes entre −12 % y +4 % en elegir). Equipos populares: ningún sesgo estable en ninguna liga; el «más» en partidos de populares pierde en NBA/MLB/NCAAB.
- Conclusión: los mercados de cierre de EE. UU. no sobrerreaccionan a palizas, rachas, prórrogas ni a la popularidad de forma explotable en 2007-23. Nada comparable a la regla de viento NFL.

## Pago anticipado de Bet365 (2 goles fútbol, 20 pts NBA, 5 carreras MLB, 3 goles NHL) — 10/12/2026 (scripts/comite/pago_anticipado/)
Datos. **Fútbol**: football-data (B365 previa y cierre, Pinnacle cierre, Betfair Exchange cierre 2024-25+) cruzado con el orden de goles de ESPN (workflow pago-anticipado-datos: 20 ligas, 2005-26, 156.794 partidos; release biblioteca-datos `pago_anticipado__espn_*.jsonl.gz`) más la biblioteca viva de nov-2026. Válidos: 145.828 partidos con marcador coincidente y todos los goles (291.172 apuestas local/visitante). El orden de ESPN coincide al 100 % con StatsBomb (380 partidos de la Premier 2015-16). **NBA**: SBR 2007-23 cruzado con el jugada a jugada de stats.nba.com (HF, ventaja máxima exacta): 17.946 partidos. **MLB**: SBR 2010-21 con entradas (ventaja exacta salvo entradas extra): 28.005. **NHL**: SBR 2013-22 cruzado con los minutos de gol de jjerlee: 11.764. Las cuotas de EE. UU. son el cierre de SBR (Bet365 da algo menos; se probó también con un 1,5 % de recorte).

Cuánto vale la promo: en fútbol, el equipo va 2 arriba y no gana en el **1,68 %** de las apuestas (1,3 % en favoritos 1,20-1,50; 1,8 % en 3-6). Eso suma **+1,9 / +2,7 / +4,2 / +7,1 / +13,2 puntos de ROI** en las bandas 1,20-1,50 / 1,50-2 / 2-3 / 3-6 / 6+. En NBA, MLB y NHL salta y no gana el ~0,7 % (aporta +0,5 a +3 puntos).

ROI real con la promo, cuota B365 previa (2005-26):

| Banda | n | Gana % | Sin promo | Con promo | Aporte | z |
|---|---|---|---|---|---|---|
| <1,20 | 2.661 | 87,0 | −0,9 % | +0,2 % | +1,1 | 0,32 |
| 1,20-1,50 | 14.292 | 73,0 | −2,0 % | −0,1 % | +1,9 | −0,17 |
| 1,50-2,00 | 49.657 | 54,9 | −5,0 % | −2,3 % | +2,7 | −6,0 |
| 2,00-3,00 | 105.420 | 39,1 | −6,9 % | −2,7 % | +4,2 | −7,4 |
| 3,00-6,00 | 95.026 | 24,0 | −9,4 % | −2,3 % | +7,1 | −4,2 |
| 6,00+ | 24.116 | 10,2 | −19,0 % | −5,8 % | +13,2 | −3,3 |

- Por campo: el local favorito 1,20-1,50 da 0,0 %; el visitante, −0,4 %. El resto, entre −1 % y −7 %. Con el cierre de B365 (2019+) los favoritos 1,20-1,50 dan +0,7 % (local) y +1,3 % (visitante), con z < 1. **La afirmación de que «los favoritos a 1,5-2,5 son +EV con 2UP» no se cumple con las cuotas de Bet365**: la promo recupera la mitad del margen (~5 % en 1,5-2), no todo. Las eras 2005-12, 2012-19 y 2019-26 dan lo mismo; no hay ninguna banda positiva fiable.
- Separando cuota base y promo con la probabilidad justa de Pinnacle: la base es −4,5 % a −8 % y la promo suma +1,8 a +14 puntos. El «total teórico» sale positivo en 3-6 (+1 %) y 6+ (+4 a +6 %), pero el resultado real es −2,3 % y −5,8 %. El reparto proporcional del margen de Pinnacle sobrevalora a los no favoritos (sesgo favorito-longshot), así que el teórico de no favoritos no vale.
- Prueba ciega (cortes 20-09-2016 / 07-11-2021). Banda × campo: 12 candidatos, 0 elegidos. Liga × banda × campo: 185 candidatos, elegidos 2 (por azar ~4,7) y pasa 1 (por azar ~0,23): **SP1 local 1,20-1,50**, ciego +6,5 % (n 231, z 1,85). Es coherente con el azar (menos elegidos de los esperados) y no se aprueba.
- Por liga (con promo, favoritos <2): solo I1 (+1,9 %), P1 (+1,2 %), SP2 (+1,2 %), E0 (+0,8 %) y E2 (+0,2 %) quedan por encima de 0, todas con z < 1.
- **NBA / MLB / NHL**: ninguna banda es positiva de forma estable. Mejores teóricas: NHL local 3-6 +18,9 % (n 178, ruido) y MLB/NHL 1,20-1,50 de +0,3 % a −0,5 %. Prueba ciega: 12 / 8 / 7 candidatos, **0 elegidos**. Con el margen algo mayor de Bet365, todo baja 0,5-1 punto.

**Variante de matched betting (back en Bet365 y lay en Betfair al cierre, 2 % de comisión; datos de 2024-07 a 2026-11)**. Con el lay ajustado, el resultado es una pérdida cualificante fija (≈ el margen de Bet365: −3 % a −10 %) y, si salta la promo y no gana, se cobran las dos patas (+O por unidad: +1,3 a +9 veces el stake).
- Haciéndolo en todos los partidos se pierde: −1 % a −4 % por unidad en todas las bandas.
- **Solo cuando la cuota de cierre de B365 está cerca de la de Betfair** (pérdida cualificante ≥ −2 %; un 7 % de las apuestas) sale **+5,3 % por unidad** (n 1.549, z 4,6). Partición train/choose/blind por fecha (cortes 21-09-2025 / 07-03-2026): +4,2 % / +4,8 % / **ciego +9,4 % (n 305, z 2,92)**. Con 1 punto de diferencia back/lay: ciego +17,9 % (n 101). Con pérdida ≥ −3 %: ciego +5,6 % (n 575, z 2,89). Con ≥ −5 %: +1,7 % (n 1.649, z 1,83).
  - Pasan 6 de las 8 variantes back+lay, que están anidadas (no son independientes). El mismo filtro sin lay no pasa (ciego −2,8 %).
  - Es la única pieza que aprueba. Es estructural: la ganancia esperada es ≈ 1,9 % × cuota sobre una pérdida casi nula.
  - Reservas:
    - BFEC es una foto del cierre, no el precio de lay ejecutable a la vez.
    - Solo hay 1,5 temporadas de datos.
    - El ciego con umbral −1 % (+19 %) es sospechoso, porque cuotas de B365 por encima del exchange suelen ser errores o desfases.
- Pinnacle no sirve para el lay (no es un exchange): sale positivo en 3-6/6+, pero solo porque Pinnacle cierra un 4-12 % por debajo de la cuota de Betfair.
- **Validación hacia delante EN PAPEL** (workflow pago-anticipado-papel, radar-betfair/src/pago-anticipado.mjs, rama `pago-anticipado-registro`): B365 del fixtures.csv de football-data (con la hora del fichero) frente al mejor lay ejecutable de Smarkets y su importe, dos fotos al día; liquidación con los goles de ESPN. El evaluador solo da n hasta 150 candidatos liquidados. La cobertura real de la promo por liga hay que comprobarla en bet365.es.

Conclusión:
- Apostar a la promo de Bet365 sin cubrir **no es +EV** en ningún deporte: la promo aporta +2 a +13 puntos en fútbol y +0,5 a +3 en EE. UU., pero no supera el margen.
- **Sí es +EV como matched betting**, si se filtra por precio: back en Bet365 solo cuando lay en Betfair/Smarkets deja una pérdida cualificante de ≤ 2-3 %. Pasa a **registro hacia delante en papel**, con las cuotas back/lay tomadas a la vez.
- Advertencias:
  - Las ligas con 2UP en bet365.es cambian; hay que comprobarlo partido a partido.
  - Bet365 limita las cuentas que solo apuestan a promos y a los precios más altos del mercado.

## Físico en otros deportes: rocío en cricket T20, altitud, calor, viajes y césped artificial (10/12/2026, scripts/comite/fisico_otros/)
Datos: cricsheet (release, 14.053 T20 con resultado normal 2005-2026); Polymarket (workflow fisico-otros; 2.189 partidos de cricket y 6.866 de fútbol americano-latino con precio, casi todo 2025-26); football-data «new» (Brasileirão, Liga MX, MLS y Argentina 2012-2026, 23.359 partidos con cierre Pinnacle o media, solo 1X2: no traen totales, hándicap ni descanso); tiempo diario NASA POWER (mín., máx., punto de rocío, humedad) del día y la sede. Polymarket guardado en la release como fisico_otros__poly_fisico.jsonl.gz, y el tiempo como fisico_otros__tiempo_fisico.json.gz. Método: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % (cortes cronológicos comunes); coste en Polymarket = p + 0,01 + 0,05·p(1−p).
- **Cricket, rocío (tasas base, sin cuotas):** el que bate segundo gana el 52,0 % en general. En la región con rocío (subcontinente y Golfo) gana el 54,3 % (n 4.547), frente al 51,0 % fuera. Pero **de noche no gana más que de tarde**: en la región con rocío, noche 54,1 % (n 1.614) y tarde 55,3 % (n 606); en la IPL, noche 53,5 % y tarde 57,4 %. El rocío medido (mínima − punto de rocío ≤3 °C) no añade nada: noche 52,7 %; humedad ≥75 % y noche, 51,5 %. El efecto «noche con rocío» no aparece; solo hay una ventaja general, pequeña, para el que persigue en Asia.
- **Cricket con precio (Polymarket, justo antes del inicio, con el sorteo ya hecho):** 1.165 partidos emparejados. El que persigue gana el 53,7 % y su precio medio es 0,514; el precio sube 1,8 puntos entre −90 min y el inicio, así que el mercado ya ajusta tras el sorteo. 26 variantes (región, noche, invierno, rocío medido, humedad, IPL, favorito/no favorito, persigue/defiende): pasan entreno+elegir 0 (por azar ~0,7); **aprueban 0** (por azar ~0,03). Apostar siempre al que persigue: −3,3 %. Kalshi no tiene cricket en los datos del comité Kalshi; Betfair no tiene datos gratis de cricket en el repo.
- **Altitud en Liga MX (football-data):** efecto grande en la tasa base. Con el local ≥2.000 m más alto que el visitante, gana el local el 65,7 % y el cierre daba un 54,9 % (n 230). Toluca/Pachuca contra visitantes de <1.000 m: 65 % frente a 50,5 % (n 143). **Pero el mercado ya lo ha corregido.** «Local ≥2.200 m contra visitante de llano» dio +18 % de ROI en 2012-2021 y −8 % en 2022-2026. Pasa entreno+elegir y falla a ciegas: +4,8 % (n 50, z 0,44); Toluca/Pachuca −3,2 % (n 31). MLS, Colorado/RSL: 49,6 % frente a 47,5 %, nada.
- **Altitud andina con precio (Polymarket: Bolivia, Ecuador, Colombia, Perú, Libertadores, Sudamericana):** local ≥2.500 m más alto, gana el 60,4 % con precio de 0,521 (n 184); ≥3.000 m, 66 % con precio de 0,56 (n 79). Prometedor en tasa base, pero solo hay año y medio de datos: n por fase demasiado pequeño, 38 variantes, **0 pasan entreno+elegir**. En Libertadores/Sudamericana, el local de altura rinde por debajo del precio (42 % frente a 47 %). Queda para **vigilar en papel**.
- **Calor (tmax de NASA POWER, partido de día, BRA/MEX/MLS/ARG):** con ≥34 °C hay más empates de lo que dice el precio (34,1 % frente a 28,4 %, n 419; MLS ≥34 °C 33 % frente a 25 %, n 103), pero no pasa el método. Los ficheros no traen totales, así que el «menos» no se pudo probar con cuota.
- **Viajes, husos y césped:** viajes largos en Brasil (≥2.500 km: local 55 % frente a 47,7 %, n 220) y en MLS (sin efecto), cruce de husos en MLS: nada. En MLS, local con césped artificial frente a visitante de césped natural: 54,0 % frente a 49,9 % (n 1.102). Pasa entreno+elegir y falla a ciegas (−4,4 %, n 297).
- **Total fútbol: 7 familias, 222 variantes; pasan entreno+elegir 5 (por azar ~5,5); aprueban 0 (por azar ~0,28).** Mejor ciego sin pasar fases: «derbi <50 km → empate» en Argentina, +17,9 % (n 504, z 2,65; solo como pista).
- Conclusión: ninguna regla física nueva tipo viento NFL. Lo más claro es la altitud en México, que existió y ya está en el precio desde 2022; los Andes con Polymarket solo se pueden vigilar.

## Empate en directo de Polymarket con el marcador real y un modelo justo (10/12/2026, scripts/comite/empate_vivo_hist/)
Datos: 28.857 partidos de fútbol de Polymarket con mercado «draw» (2025-2026, descargados de nuevo **sin filtro de volumen**, workflow empate-vivo-hist), cruzados con los goles de ESPN (minuto y equipo) en 19.736. Modelo justo, sin precios de Polymarket: 56.643 partidos ESPN 2023-26 (70 ligas, release biblioteca-datos vivo__*) con goles por equipo, 32.782 con cuota de cierre 1X2 de football-data. Retraso real del saque estimado partido a partido con el salto del precio tras cada gol (mediana +3 min).
- **El mercado «draw» es el empate a 90'**: de 18.432 partidos con goles coherentes, 46 descuadran (casi todos copas con prórroga en las que ESPN lista goles del minuto 105-120; y unos pocos cruces malos con ESPN). Correcto.
- **El +12/+28 % a ciegas del comité anterior era un sesgo de selección.** El volumen de gamma es el total al cierre e incluye el directo; los partidos que llegan igualados al final mueven mucho más dinero, así que «volumen ≥10.000 $» elige partidos que acabaron en empate (mira al futuro). Precio previo del empate frente a empates reales por volumen final: 2-5k 0,262/0,217; 5-10k 0,252/0,254; 10-25k 0,250/0,294; 25-50k 0,246/0,330; 50-250k 0,250/0,336. Repitiendo el comité con ≥10k salen 261 familias «aprobadas» con ROI ciego +20-30 % en TODOS los marcadores, incluso «gana el favorito por 1»: firma del sesgo. **Afecta a cualquier estudio de Polymarket que filtre por volumen** (también el empate con calor de «Físico en otros deportes»).
- Segundo sesgo evitado: descartar fotos con un gol poco después de la foto (para no fiarse de la hora del gol) también mira al futuro y fabrica ROI en los marcadores igualados de los minutos finales (hasta +26 % a ciegas). La versión limpia no descarta nada hacia delante y exige un precio con ≤1 min de antigüedad.
- **Modelo justo** (logística por minuto y marcador con logit de la prob. previa de empate y, si gana uno por 1, diferencia de fuerzas; calibración fuera de muestra 07/2025-12/2026 a 1-2 pts). P(empate al final), pD previa 0,27:

| minuto | 0-0 | 1-1 | gana 1 el no favorito | gana 1 el favorito |
|---|---|---|---|---|
| 30 | 0,328 (3,05) | 0,327 (3,06) | 0,301 (3,32) | 0,168 (5,95) |
| descanso | 0,385 (2,60) | 0,379 (2,64) | 0,308 (3,25) | 0,174 (5,76) |
| 60 | 0,470 (2,13) | 0,453 (2,21) | 0,308 (3,24) | 0,178 (5,61) |
| 70 | 0,553 (1,81) | 0,539 (1,86) | 0,293 (3,41) | 0,164 (6,11) |
| 75 | 0,609 (1,64) | 0,585 (1,71) | 0,280 (3,57) | 0,152 (6,57) |
| 80 | 0,677 (1,48) | 0,645 (1,55) | 0,252 (3,97) | 0,136 (7,36) |

  Con empate previo a 3,0 la cuota justa baja (0-0: 2,62 al 30, 1,91 al 60) y con 4,2 sube (3,66 al 30, 2,44 al 60); tabla completa en modelo_justo.txt. El empate depende sobre todo del minuto y de la cuota previa; por liga no hay efecto estable más allá de la pD previa (residuos ±3-6 pts, ruido).
- **Polymarket frente al modelo (limpio, precio movido, sin filtro de volumen)**: precio / justo / real. +30 min: 0-0 0,295/0,301/0,307 (n 7.063), gana fav 0,184/0,177/0,173; descanso (+60): 0-0 0,370/0,372/0,379, 1-1 0,348/0,349/0,333; +75 (min ~54): 0-0 0,404/0,420/0,424, 1-1 0,375/0,394/0,363. **El mercado está casi exactamente en el precio justo** (desvío ≤1,5 pts, menor que el coste de ~2 céntimos). Comprar el empate a ese precio: 0-0 −2,5 % (+30), −1,3 % (+45), −3,7 % (+60), +0,2 % (+75); 1-1 entre −5 % y −10 %; ±2 −50 %. El empate igualado NO está infravalorado; el «gana el favorito por 1» está algo caro (−10 a −14 %).
- **Comité limpio** (minuto +20…+90 × marcador × tramo de precio × ventaja del modelo × ligas; 3.000 familias): pasan entreno+elegir 202 (por azar ~76), **aprueban 25 (por azar ~3,8; muy solapadas)**, casi todas la misma celda: +90 min (minuto ~70), marcador igualado, precio 0,15-0,45, modelo ≥3 pts por encima del coste: ciego +26,5 % (n 133, z 2,17). No es robusta: 1.er semestre de 2026 +2,9 %, minuto 60-69 −3,1 % y 70+ +69 %, n por liga <60. **Queda en vigilancia, no aprobada.** Las de +30/+60 que aprobó el comité anterior: −2 % a −4 % a ciegas.
- La ventaja del modelo sí ordena: en cada celda, las fotos con precio por debajo del justo rinden más que las demás (p. ej. 0-0 a +30: +4,0 % frente a −4,1 %; 0-0 a +75: +6,9 % frente a −5,4 %), pero sin llegar a cubrir el coste de forma significativa.
- Smarkets (registro hacia delante, 64 fotos, 16 partidos resueltos): demasiado pocos; smarkets_modelo.py ya calcula cuota justa y mínima por foto (sin cuota previa en el registro: pD 0,27).
- **Regla operativa**: no hay regla de «empate en directo» que gane con los datos limpios. Si se quiere apostar, solo cuando la cuota en directo supere la cuota justa del modelo: p. ej. **0-0 al minuto 60 con empate previo ~3,5: cuota ≥2,2 (justa 2,13); 1-1 al 60: ≥2,3; 0-0 al 70: ≥1,9; 0-0 al 75: ≥1,7**. Bet365 en directo suele pagar por debajo de esas cuotas (margen 5-8 %), así que en la práctica casi nunca habrá apuesta. Candidato a vigilar con el libro real (registros de Polymarket y Smarkets): minuto ≥70, marcador igualado, cuota ≥ justa +10 %.

## Laboratorio en directo: más estados como P1T en los mercados de goles (10/12/2026, scripts/comite/laboratorio_directo/)
Objetivo: buscar estados en directo (minuto × marcador × mercado) donde el mercado se equivoque, en Más/Menos de la 1ª parte, de la 2ª parte y del partido, y en ambos marcan.
- **Datos**: Polymarket fútbol, mercados de goles SIN filtro de volumen (descarga_totales.py, precio por minuto): 24.381 partidos, 238.385 mercados (90': 0,5-5,5; 1ª parte: 0,5-3,5; 2ª parte: 0,5-2,5; ambos marcan). Cruce con ESPN (espn_poly.py): 16.772 casados, **15.555 válidos** (1.187 con goles de ESPN incoherentes; 30 con resolución ≠ ESPN). Retraso real del gol respecto al saque programado, por el salto del precio: mediana +3,0 min (p10 0, p90 +9), aplicado de forma causal (solo saltos ya ocurridos). **Todo es de 2026** (los «More Markets» de Polymarket no existen antes).
- **Modelo justo** (modelo_goles.py): Poisson de los goles que le quedan a cada equipo por minuto y casilla del marcador; A con previa (λ de las cuotas de cierre 1X2 + Más/Menos 2,5 de football-data, 38.166 partidos) y B sin previa (media de goles de la liga, 102.000 partidos desde 2017-18 de 183.000 de ESPN). Ajuste cruzado por mitades de id. Fuera de muestra (≥ jul-2025) calibra bien (±1-2 pts; en 2025-26 se marca algo más de lo que prevé).
- **TRAMPA nueva (como el volumen en el empate)**: el precio de prices-history es el último cruzado o el MEDIO del libro. En las líneas poco negociadas en directo salta entre el precio real y el medio de un libro abierto (p. ej. 1ª parte Más de 2,5 con 0-0 en el min 40: «precio» 0,34 cuando la probabilidad es 0,001). Con ese precio salen **2.216-3.243 familias «aprobadas» (por azar ~9-11) con +25-55 %**: todo falso. Ni exigir cambios de precio recientes ni la envolvente de 3 min lo arreglan (salida_analisis_medio_envolvente.txt).
- **Solución: operaciones reales** (descarga_trades.py, data-api v2, `taker_only`): precio = última COMPRA real de ese lado en los 2 min anteriores a la foto (es el precio de venta que alguien pagó de verdad), coste p + 0,01 + 0,05·p(1−p). 160.177 mercados con operaciones.
- **Comité** (mercado × lado × ventana de 5 min × marcador × filtro del modelo × liquidez previa; una apuesta por partido y familia; ENTRENO 50 % → ELEGIR 25 % (z > 1) → CIEGO 25 % (ROI > 0, z > 1,65, n ≥ 80)): **2.997 familias · pasan entreno+elegir 373 (por azar ~75) · APRUEBAN 89 (por azar ~3,8) · sospechosas (ciego > 30 %) 0**. Las 89 son 30 estados distintos (muy solapadas). 28 de los 30 son **«Menos»**: el mercado en directo sobrevalora el «Más» cuanto más avanza el partido (comprar Más con operaciones reales pierde −5 % a −23 % en casi todas las casillas a partir del min 60).
- **Mejores a ciegas** (operaciones reales): Menos de 2,5 con 2 goles min 76-80 (modelo B > coste + 3 pts) ciego n 424 ROI +12,7 % z 2,40 (total n 1.691 +8,8 %); Menos de 2,5 con 2 goles min 86-90 ciego n 368 +14,0 % z 2,36; Menos de 1,5 con 1 gol min 86-90 (B > coste) ciego n 391 +9,1 % z 2,19 (total 1.559, +8,8 %, z 3,86); Menos de 3,5 con 3 goles min 81-85 ciego n 433 +9,2 % z 2,12; Menos de 2,5 con 2 goles min 81-85 ciego n 547 +7,7 % z 2,05; 1ª parte Menos de 0,5 con 0-0 min 26-30 (B > coste) ciego n 344 +9,3 % z 1,82 (con el modelo A y min 31-35: ciego n 215 +14,7 % z 2,58, pero en ligas top solo +3,7 % y con previa de casas −0,1 %). Las dos únicas de «Más» (Más de 2,5 con 2 goles min 51-60, n 348-427) son pequeñas y no se adoptan.
- **Comprobación P1T** (1ª parte Más de 2,5 con 2 goles min 22-26, operaciones reales): n 292, precio medio 0,567 (cuota 1,76), real 0,524, justo 0,51-0,53 → **ROI −9,0 % (z −1,7)**. No contradice a P1T: Polymarket paga 1,76 y la cuota justa es ≈ 1,90; P1T solo entra a ≥ 1,92-2,12 en Bet365. En Polymarket ese estado está caro (es el mismo sesgo hacia el «Más»).
- **Reglas operativas (EN PAPEL)** — la cuota mínima es 1,03 / probabilidad justa del modelo B, por minuto y marcador (tabla_justa.py → radar-betfair/src/datos/laboratorio_directo.json):
  - **LAB_SIN_GOLES**: min 76-89, 1, 2 o 3 goles → Bet365 «Goles del partido: Menos de k,5». Cuota mínima (liga normal) con 1-0/1-1/2-1: min 76 1,85/1,85/1,90 · min 80 1,65/1,66/1,68 · min 84 1,46/1,46/1,50 · min 88 1,30/1,31/1,32 (justas 1,80 → 1,26). Ligas goleadoras: +0,01-0,03.
  - **LAB_HT_SIN_GOL**: 0-0, min 26-30 → «1ª parte: Menos de 0,5». Mínima 1,79 (min 26), 1,74, 1,70, 1,65, 1,61 (min 30); justas 1,74 → 1,56.
  - Implementado en radar-betfair/src/laboratorio-directo.mjs: el vigilante del directo los apunta en el libro como `papel` (importe 0, sin Telegram), el liquidador los cierra y el vigilante los mide (LAB_SIN_GOLES, LAB_HT_SIN_GOL). LAB_DIRECTO=0 lo apaga.
- **Cautelas**: un solo año de datos (2026); las familias se solapan, el «por azar» es una cota burda; los z a ciegas son modestos (1,8-2,7); Bet365 tiene más margen que Polymarket en directo, así que muchas veces no pagará la mínima (entonces no hay apuesta). Pasar a dinero real solo si el papel confirma (≥ 100 picks con ROI > 0 a la cuota mínima).

## Viento → «menos» en props NFL/NCAAF, pateo y 1.ª parte (10/12/2026, scripts/comite/viento_props/)
Idea: el viento castiga más el pase y el pateo que la carrera, así que el efecto debería ser mayor en props que en el total.

**1) Efecto físico sin cuotas** (nflverse 1999-2026, viento MEDIDO; cada jugador frente a su media de los 16 partidos previos; QB = titular de games.csv; salida en salida_fisico.txt):
| Viento | Yardas de pase QB | Completados | WR yardas | RB carrera | FG 30-39 / 40-49 / 50+ (pp vs 0-4 mph, misma temporada) | P(FG ≥50 hecho en el partido) | Puntos vs línea |
|---|---|---|---|---|---|---|---|
| cubierto | +2,5 % | +1,7 % | +0,4 % | −4,8 % | −1,2 / +1,8 / +2,5 | 32,4 % | +1,3 |
| 0-4 | +2,6 % | +2,6 % | −4,6 % | −6,6 % | ref. | 24,6 % | +1,4 |
| 10-14 | −1,0 % | 0,0 % | −7,3 % | −7,4 % | −4,5 / −1,5 / −6,1 | 20,6 % | +0,1 |
| 15-19 | −7,9 % | −5,1 % | −11,0 % | −1,7 % | −3,5 / −6,7 / −2,6 | 18,5 % | −1,6 |
| 20+ | −11,4 % | −8,4 % | −16,8 % | +3,4 % | −5,5 / −1,5 / −8,5 | 11,8 % | −1,1 |
- Descontando lo que ya mete el mercado de cierre (total implícito del equipo) y la media previa, frente a 0-4 mph: yardas de pase −8 (10-14), −24 (15-19), −32 (20+); completados −0,6/−1,6/−2,3; WR −1,6/−3,9/−6,8 yardas; FG 50+ hechos por equipo −0,02/−0,03/−0,07; carrera **+** 0,8/+3,2/+7,6 (los equipos corren más). Los FGA por equipo no cambian (−0,03 a 0); baja el acierto de media/larga distancia y casi desaparece el intento de 50+ con 20 mph.
- El efecto existe y es mayor en pase que en el total (15-19 mph: −8 % en yardas de pase frente a −3,6 % en puntos), es estable en las tres eras y crece con el viento. Techo teórico: contra una línea que NO mirase el viento, el «menos» de yardas de pase ganaría el 54 % (10-14), 62 % (15-19), 72 % (20+); WR 51/55/60 %; carrera ~50 % (contraste).

**2) Con precio real** (Kalshi, ask = 1 − yes_bid de la vela ≥30 min antes del saque + comisión; volumen previo ≥20, ≥2 precios negociados, horquilla ≤0,10, mercado abierto; una línea por jugador/equipo y partido, la más cercana al 50 %). Series: yardas de pase, completados, intentos, yardas de recepción, carrera (contraste), FG del equipo, total del equipo, totales 1.ª/2.ª parte y total del partido; NCAAF total, 1.ª/2.ª parte, total del equipo, yardas de recepción/carrera del equipo. Cruce verificado: jugador nflverse vs resultado Kalshi 6.925/6.929 en yardas de pase; total ESPN vs Kalshi NCAAF 25.744/25.744. Viento PREVISTO (Open-Meteo historical-forecast) a la hora del saque.
- **Era corta**: props NFL de Kalshi solo 2025-26 (sobre todo 2026); 5.228 apuestas tras filtros; 350 partidos al aire libre con previsto ≥10 y algún mercado. Kalshi no tiene «FG más largo» ni «FG ≥50» liquidados con volumen.
- 154 familias (mercado × umbral 8/10/12/15 × lado): **pasan ENTRENO+ELEGIR 0 (por azar ~3,9); aprueban 0 (por azar ~0,2)**.
- Lo más llamativo va **en contra** de la idea: el «menos» de props de pase con viento pierde al ask real — bloque pase (yardas, completados, intentos, recepción) previsto ≥10: −9,5 % (n 442); ≥12: −22,3 % (n 134); completados ≥10 −30,4 % (n 49); yardas de pase ≥12 −32 % (n 16); yardas de recepción ≥12 −17,9 % (n 90). El «más» con ≥12 sale +11,9 % (n 134, z 1,4) sin pasar el filtro. Lectura: Kalshi ya baja (o baja de más) las líneas de pase cuando hace viento; la ventaja física está en el precio.
- Total del partido Kalshi previsto ≥10 → menos +19,5 % (n 72, z 1,8), coherente con la regla vigente, pero no pasa (n pequeño, entreno/elegir z <1). FG del equipo: el «menos» pierde en todo (−23,5 % todos; −13,5 % con ≥10). 1.ª parte NFL ≥10: −7,5 % (n 29). NCAAF: nada (total ≥10 −1,4 % n 272; 1.ª parte ≥10 −16,3 %).
- Polymarket: tiene props NFL (yardas de pase/recepción, completados, intentos, totales por parte) y NCAAF (yardas de pase del equipo, FG hechos, FG 40+) solo desde la temporada 2026; **sin prueba**: el endpoint CLOB prices-history devuelve 410 «retired» (ahora data-api.polymarket.com/v2/prices-history). Pendiente si se quiere, pero sería precio último/medio (prueba débil).

**3) Registro hacia delante** (workflow viento-props, modo registro, rama de datos `viento-props-datos/registro/`): bucle de ~5,5 h que se relanza solo (vuelta cada 10 min con saque en 3 h, cada 30 min si no; para solo sin partidos en 3 días; cron cada 4 h de respaldo porque el cron del repo apenas dispara). Para cada partido NFL/NCAAF (FBS) con viento previsto ≥8 mph al aire libre, y una muestra de control (1/4 NFL, 1/10 NCAAF) fijada por el id del partido, guarda fotos a −24 h, −6 h, −2 h, −45 min y −15 min: Kalshi yes_bid/yes_ask de todas las líneas (+ libro con profundidad cerca del 50 %) y Polymarket bid/ask reales del CLOB (/books). Liquida con el resultado oficial y `modo=evaluar` da el ROI del «menos» al ask real. Probado el 10/12 (MIN@NE: 405 mercados Kalshi y 298 Polymarket).

**Veredicto**: el efecto físico es real y grande (pase −8 a −11 % con 15+ mph; FG de 50+ mucho menos frecuentes), pero los props de Kalshi ya lo descuentan: **0 aprobadas**. No se cambia nada en dinero; la regla del total sigue siendo el único uso del viento. Volver a mirar cuando el registro tenga n ≥ 80 por familia en el ciego.

## Biblioteca completa: inventario deporte × mercado y registros nuevos (11/12/2026, docs/biblioteca.md)
- Inventario de todos los mercados de Bet365 (fútbol, baloncesto, tenis, NFL, MLB, NHL, esports, golf, F1, dardos, snooker, balonmano, voleibol, rugby, críquet, boxeo/MMA, carreras, especiales) con histórico, registro hacia delante y estado: docs/biblioteca.md.
- Registros vivos comprobados (último commit de cada rama de datos el 11/12 entre 04:24 y 07:30 UTC): mercados-registro, biblioteca-viva, poly-empate-libro, smarkets-empate-vivo, pago-anticipado, viento-props, virtuales, registro-picks. Ninguno parado.
- Nuevos: `biblioteca-libro.yml` (libro real bid/ask de Polymarket y Kalshi en todos los deportes, antes, en directo y futuros, liquidación oficial; primera prueba: 8.316 eventos y 100.835 mercados de Polymarket, 6.556 eventos y 90.696 mercados de Kalshi) y `smarkets-apertura.yml` (fotos de 26 h a 80 min antes; prueba: 49 eventos, 1.553 mercados en 80-360 min). ESPN guarda también la línea de apertura.
- Sin estudio todavía (solo datos): no hay n suficiente; el comité de cada mercado se hará con ENTRENO/ELEGIR/CIEGO cuando el registro lo permita.

## Tenis y NHL: ventajas físicas «tipo viento» (15/12/2026, scripts/comite/tenis_nhl_fisico/)
Objetivo: buscar en tenis y hockey efectos físicos (altitud, pista, viento, calor, cansancio, viajes) como el del viento en la NFL.

**Fuentes.** **tennis-data.co.uk da 403 también desde GitHub Actions**, y no se ha forzado. Tampoco se han usado las copias de terceros en GitHub (jugadores__tenis_cuotas_github: datos rascados de tennisexplorer). Por eso el tenis se limita a **dic-2024 … nov-2026**: biblioteca_datos/tenis/cuotas_atp_wta_2025_2026.parquet, con 11.237 partidos ATP+WTA, hora de inicio UTC y cierre de unas 21 casas. Hay tres precios:
- justo, para ver si el efecto existe;
- **casa media** = justo / (1 + margen del partido), que es el que se usa para aprobar porque se parece al margen de Bet365;
- máximo del mercado, optimista.

El tiempo es horario a la hora del partido (Open-Meteo ERA5) en 103 sedes; la sede de cada torneo y si es cubierta están en sedes_tenis.py, y la altitud viene de Open-Meteo. La mano y la altura salen del esquema Sackmann.

En la NHL:
- **Cuotas**: archivo de sportsbookreviewsonline (2007-08 … nov-2022, 19.155 partidos), con la línea de dinero de apertura y de cierre y el total de cierre con su precio real.
- **Porteros titulares**: NHL API stats (50.102 titularidades, 2007-2026).
- **Fuera de muestra 2024-27**: DraftKings 2024-25, cierres de minmaxxxer 2025-27 y **operaciones reales** (taker) de Kalshi (KXNHLGAME, 4.198 precios lado-partido) y Polymarket (3.480), tomando la última compra en los 60 min previos con comisión. Descargas: workflow tenis-nhl-fisico, release biblioteca-datos (tnf__*).

**Tenis (salida_tenis.txt).** 10 familias y 103 variantes, de las que 81 son evaluables:
- T1 altitud ≥500/1000 m;
- T2 pista cubierta;
- T3 viento ≥20/25/30 km/h y racha;
- T4 calor ≥30/33 °C;
- T5 partido anterior largo;
- T6 días seguidos jugando;
- T7 jet lag ≥5 h;
- T8 campeón o finalista de la semana anterior;
- T9 zurdo contra diestro por superficie;
- T10 retirada previa.

Cada una se cruza con favorito/no favorito, más alto/más bajo y más aces/menos aces. **Pasan entreno+elegir 0 (por azar ~2,1). Aprueban 0 (por azar ~0,10).**
- Algunos efectos existen a cuota justa, pero no cubren el margen: jet lag del rival hacia el oeste +13,6 % justo, +7,4 % a casa media (n 322); rival campeón la semana anterior +12,3 % / +6,3 % (n 153); diestro contra zurdo en hierba +12 % / +5,9 % (n 221). No son estables entre fases y la muestra es corta.
- Lo «obvio» va al revés: el rival que viene cansado (3-4 días seguidos, +60 juegos en 3 días) **gana más** de lo que dice el precio (−10 a −16 % apostando en su contra), y el finalista de la semana anterior también (−19 %). Pista cubierta, altitud, calor y viento: entre −1 % y −10 % a casa media.

**NHL (salida_nhl.txt).** 5 familias y 94 variantes, de las que 93 son evaluables:
- N1 portero suplente: nº1 = más titularidades en los 20 partidos previos;
- N2 segundo partido de back-to-back con viaje;
- N3 huso ≥2/3 h al este u oeste;
- N4 altitud (Denver, y COL/CGY/UTA);
- N5 hielo de clima cálido por meses.

Cada familia se prueba con la línea de dinero del rival al cierre y a la apertura, con el más y con el menos. Cortes: entreno hasta 02-2015, elegir hasta 11-2018, ciego hasta 11-2022. **Pasan 0 (por azar ~2,4). Aprueban 0 (por azar ~0,12).**
- Frente al cierre, el efecto físico ya está en el precio. Victorias menos probabilidad implícita: suplente −0,4/−0,6 pts; visitante en b2b con viaje −0,6; en Denver −1,1; en Denver con el visitante en b2b −2,8 (n 130). Goles menos línea en Denver: +0,28 frente a +0,18 de media; en Denver con b2b, +0,36 (n 119, ruido).
- La línea de APERTURA tampoco deja margen con el suplente (−1 %/−2 %): el mercado lo descuenta incluso antes de confirmarse el portero.
- Fuera de muestra 2024-27, descriptivo y sin elegir nada: «visitante en b2b con viaje, local descansado → local» sale positivo con las cuatro fuentes (DK +6,4 % n 428 z 1,5; MMX +5,1 %; Kalshi real +4,1 % n 267; Polymarket real +3,4 % n 244), pero con SBR 2007-22 fue −2,0 % al cierre (n 3.256). Se considera ruido y queda solo en vigilancia. «Visitante ≥2 h al oeste → local» pierde con todas (−8 % a −17 %).

**Veredicto: tenis 0 aprobadas, NHL 0 aprobadas (por azar ~0,1 en cada uno). No se implanta nada.** Para el tenis, lo único que podría cambiar el veredicto sería tener tennis-data (Bet365/Pinnacle 2001-2026, 25 años) si algún día deja de dar 403. Con solo 2 años, las familias con efecto a cuota justa (jet lag hacia el oeste, campeón previo, zurdo en hierba) no llegan a n suficiente. Los mercados de Bet365 serían «Ganador del partido» en tenis y «Línea de dinero» / «Total de goles» en la NHL.
## Fútbol estructural «tipo viento NFL» (15/12/2026, scripts/comite/futbol_estructural/)
Factores conocidos antes del partido, medidos a la cuota de CIERRE (Pinnacle; si falta, Bet365): 1X2 2012-2026, más/menos 2,5 y hándicap asiático 2019-2026. Datos: football-data (22 divisiones europeas + Rusia/Brasil/MLS, 229.206 partidos), ESPN (calendario Champions 2005-2026, ligas para hora de inicio y emparejado de nombres, Copa de la Liga inglesa, Coupe de la Ligue, Copa de Países Bajos, Escocia y Brasil; workflow futbol-estructural, release futbol-estructural), transfermarkt-datasets (Europa League, Conference, previas, copas nacionales y entrenador por partido, 2012-2026) y selecciones (martj42) para los parones. Cruces de nombres verificados: transfermarkt 99,7 %, ESPN 98,6 % de pares local-visitante encontrados en football-data; hora de ESPN = hora de football-data en el 99,7 %.
Familias (10): UEFA entre semana (incl. viaje de vuelta >2.000 km y rotación antes de Europa), días de descanso, vuelta de parón de selecciones, final de temporada sin nada en juego (tabla reconstruida jornada a jornada), entrenador nuevo, recién ascendidos, tras eliminación copera/UEFA, huso y desplazamiento (Rusia, Turquía, Brasil, MLS), Ramadán (Turquía, equipos musulmanes de Rusia), horario (mediodía vs noche).
- 315 variantes (280 evaluables). Pasan ENTRENO+ELEGIR: 2 (por azar ~8,0; ~7,1 sobre evaluables). **Aprueban a ciegas: 0** (por azar ~0,40).
- Las 2 que pasaron fallan a ciegas: «nada en juego y favorito → empate» −7,6 % (n 322, z −0,78); «ascendido jornadas 1-5 → en contra AH» −3,1 % (n 591, z −0,85).
- Mejor z a ciegas sin filtro (informativo): favorito claro tras parón +4,5 % (z 1,58, pero entreno −4,8 %); ninguna supera z 1,65.
- Lectura: el mercado de cierre ya descuenta Europa entre semana, descanso, parones, motivación, entrenador, ascendidos, viajes y horario. Muchas apuestas «en contra» del equipo foco pierden −10/−20 % por el sesgo favorito-longshot (rivales de grandes a cuotas altas), no por el factor. Veredicto: **no** (nada a papel). Limitaciones: Europa League/Conference anteriores a 2012 sin datos (la descarga ESPN forzada fue demasiado lenta y se canceló; no hay cuotas de cierre antes de 2012 de todos modos); entrenadores solo en ligas de transfermarkt (14 primeras divisiones).

## MLB: ¿hay un «viento NFL» en el béisbol? (15/12/2026, scripts/comite/mlb_fisico/)
Objetivo: un factor físico medible antes del partido (viento hacia fuera/dentro según la orientación del campo, temperatura, densidad del aire, humedad, lluvia, techo, árbitro de home, cansancio del bullpen, día después de noche) que la casa no meta en el total de carreras ni en la F5.
- **Datos** (workflow `mlb-fisico`, rama de datos `mlb-fisico-datos`): StatsAPI 2010-2026 (41.185 partidos; tiempo OFICIAL a la hora del partido «12 mph, Out To CF», árbitro de home, entradas), 40.478 boxscores (lanzamientos de cada relevista), NASA POWER horario por estadio (T, HR, presión, viento → densidad), Open-Meteo historical-forecast 2022-2026 (tiempo PREVISTO a la hora del partido), líneas de cierre con cuota real de más y de menos: **SBRO 2010-2021** (27.664 partidos, ya en biblioteca-viva/historico/sbr) y **ESPN core odds 2019-2026** (12.394 usados; Bet365 cuando está, si no ESPN BET/DraftKings). 40.058 partidos con línea.
- **Orientación del campo** deducida de los datos (viento medido + etiqueta oficial): coincide con el azimut de StatsAPI en la mayoría de estadios (Wrigley 39° vs 37°, Fenway 47° vs 45°, Petco 1° vs 0°); en Citi Field, Target Field, Truist y Safeco el azimut de StatsAPI falla 30-45° y se usa la deducida (orientacion_estadios.json). Concordancia viento oficial vs previsto hacia el CF: r 0,64; temperatura r 0,98.

**1) Efecto físico** (salida_comite.txt). El efecto existe y es grande frente a la MEDIA, pero el mercado lo mete casi entero en la línea:
| Factor | carreras vs media | % de «más» frente a la línea |
|---|---|---|
| Temperatura ≥90 °F / <50 °F | +1,23 / −0,27 | 52,2 % / 49,3 % |
| Densidad del aire p90 alta / p10 baja | −0,56 / +0,44 | 48,0 % / 49,3 % |
| Viento oficial ≥12 mph hacia fuera / ≤−12 dentro (todos los estadios) | +0,16 / +0,18 | 50,7 % / 53,2 % |
| **Wrigley** viento ≥10 fuera / ≤−10 dentro (oficial) | **+3,0 / −1,1** | **58,2 % / 46,6 %** |
| Wrigley viento PREVISTO ≥8 fuera / ≤−8 dentro | +3,4 / −2,7 | 62,3 % (n 64) / 35,9 % (n 67) |
| Árbitro (historial previo) p90 / p10 | +0,08 / −0,01 | 49,2 % / 49,2 % (sin efecto) |
| Bullpen muy cansado (≥419 lanzamientos en 3 días) | +0,27 | 50,6 % |
| Día después de noche | −0,04 | 48,0 % |
| Techo móvil cerrado / abierto | −0,10 / −0,05 | 49,2 % / 50,0 % |
- Regresión carreras − línea: viento hacia fuera +0,0095 por mph (t 2,4), temperatura +0,009 por °F (t 4,3), día tras noche −0,20 (t −3,5); árbitro, bullpen y extra innings ≈ 0. Son restos de 0,1-0,2 carreras: muy por debajo del margen (4,6 %).
- **F5**: no hay líneas F5 históricas gratis. Frente a 0,60·línea, el viento/calor reparten el exceso proporcionalmente (F5 recoge el 20-30 % del efecto), así que la F5 no concentra más el efecto que el partido.

**2) Comité** (cuota real de cierre de la casa, ambos lados de cada variante; ENTRENO < 12/05/2018 ≤ ELEGIR < 27/09/2022 ≤ CIEGO; el ciego usa el tiempo PREVISTO y líneas ESPN/Bet365): **40 familias, 104 variantes · pasan entreno+elegir 0 (azar ~2,7) · aprueban 0 (azar ~0,13)**. Base: más −5,2 %, menos −3,2 %. Lo mejor a ciegas no supera los filtros (viento fuera ≥15 → menos +24 % n 95 pero −9 % en entreno; Wrigley fuera ≥5 → más +22 % n 61). «Día tras noche → más» pierde −8 % en las tres fases (z −4 a −5): la casa infla algo el «más» esos días, pero el «menos» solo llega a −0,9 % (no cubre el margen).
- **Única pista consistente (post hoc, NO aprobada): Wrigley**. Viento ≥5 mph hacia fuera → más: n 250, +10,3 % (≤2018 +4,9 %, 2019-22 +10,0 %, 2023-26 con viento PREVISTO +21,9 %); viento ≥5 hacia dentro → menos: n 396, +7,2 % (+7,7 / +5,2 / +7,5 %). Positivo en todas las épocas pero n pequeño (z 1,5-1,7 por lado); falla el entreno de «dentro» (z 0,97) y la n del ciego de «fuera». **Papel**.
- **Kalshi** (ask real de la vela ≥30 min antes del 1.er lanzamiento + comisión; horquilla ≤0,10, volumen previo ≥20; 3 líneas centrales por partido, una por partido la más cercana al 50 %): ~1.715 partidos con precio (casi todo 2026; el límite de 429 de Kalshi no dio para más) en total, F5 y carrera en la 1.ª entrada. Ninguna celda física con |z| ≥ 2 a favor: total viento fuera ≥10 → más +1,7 % (n 92), dentro ≤−10 → menos +15 % (n 29); F5 viento fuera ≥10 → más +4,7 % (n 91); 1.ª entrada viento fuera ≥10 → sí +13,7 % (n 92, z 1,4), calor ≥85 → sí +5,2 % (n 315); Wrigley n 13-15 (sin valor). Kalshi también lo tiene descontado o n insuficiente; queda para el registro 2027.

**3) Registro hacia delante 2027** (workflow `mlb-registro`, cada 2 h de marzo a octubre, rama `mlb-fisico-datos/registro/`): para cada partido que empieza en 0,5-8 h guarda estadio, techo, lanzadores, árbitro, previsión Open-Meteo con el viento hacia el CF (orientación deducida), total y cuotas de ESPN, todos los mercados de carreras abiertos de Kalshi (bid/ask) y el libro CLOB de Polymarket; `liquidar` añade el marcador y la F5.

**Veredicto**: **NO** hay un «viento NFL» en la MLB a nivel general: la casa mete viento, temperatura, densidad y techo en el total; árbitro y bullpen no aportan. **Wrigley queda en papel**: regla candidata «Wrigley, viento PREVISTO ≥5 mph hacia fuera → Más del total (Bet365 «Total de carreras»); ≥5 hacia dentro → Menos», a medir con el registro 2027 (pasar a dinero solo con ≥100 picks y ROI > 0 a la cuota de Bet365).

## NBA y NCAAB estructural «tipo viento NFL»: trío arbitral, altitud, descanso, 4 en 6, giras, prórroga, viajes, husos (15/12/2026, scripts/comite/nba_estructural/)
Objetivo: factores conocidos antes del partido que el cierre no descuente en el total o el hándicap. (Línea que se moverá, sobrerreacción y NCAAB altitud/descanso/neutral/prórroga ya estaban probados: no se repiten.)
- **Datos nuevos** (workflow `nba-estructural-datos`, release `biblioteca-datos` → `nbaest__espn_<liga>_<año>.jsonl.gz`): ESPN API pública, **NBA 2007-27 (24.841 partidos, 97,6 % con el trío arbitral, 156 árbitros)** y **NCAAB 2007-27 (113.500 partidos, 87,6 % con ≥2 oficiales, 3.044 árbitros)**: oficiales, sede, marcador por periodos, tiros libres y faltas por equipo y cuotas del API «core» de ESPN (cierre con cuota real 2017-27; apertura en NBA 2023-27). Cuotas: SBR NBA 2007-08 → ene-2023 y NCAAB 2007-21 (apertura y cierre, −110), ESPN core (relleno NBA 2023-24 y NCAAB 2021-27) y minmaxxxer NBA 2024-27. Unión por fecha + marcador (sin nombres).
- **Método**: tendencia de cada árbitro solo con partidos de días anteriores (puntos − cierre, tiros libres − media de la liga, faltas − media, sesgo local ATS; «carrera» encogida y «reciente» con decaimiento), suma del trío y percentil frente a los 2.000 (NBA) / 6.000 (NCAAB) partidos previos. Calendario de cada equipo: descanso, 3 en 4 / 4 en 6 / 5 en 7, gira, km, husos, altitud de la sede, prórroga previa, hora local y «hora del cuerpo». Apuesta al cierre (−110 o cuota real ESPN) y, para lo conocido de antemano, a la apertura; los árbitros también a la apertura como aproximación (optimista) a la línea de las 9:00 ET, cuando la NBA publica el trío.

**NBA** (ENTRENO < 24/02/2017 ≤ ELEGIR < 06/02/2022 ≤ CIEGO, que incluye 2025-27): **23 familias, 182 variantes · pasan entreno+elegir 3 (azar ~4,6) · aprueban 0 (azar ~0,23).**
- El efecto arbitral **existe**: la tendencia de TL del trío predice los TL del partido (r 0,08-0,13) y los puntos frente al cierre (r 0,03-0,05). Quintil alto de TL: +1,7 pts sobre el cierre y 53,4 % de «más» (ciego 55,2 %, n 1.143); quintil bajo 47,8 %. Pero el mercado lo descuenta en parte (r 0,03-0,06 con el movimiento apertura→cierre) y lo que queda roza el margen: «trío top 20 % TL → más» entreno +2,4 %, elegir −1,6 %, ciego +4,9 % (z 1,74); «top 10 % TL a la apertura → más» +5,2 / +4,3 / ciego +7,4 % (n 367, z 1,50; 2025-27 +9,9 %, n 99) = la mejor, no aprueba.
- Calendario y físico: **nada**. Altitud (visitante en Denver/Utah, con back-to-back, 2.º seguido en altitud) entre −12 % y +2 % en ciego; descanso desigual, 3 en 4, 4 en 6, 5 en 7, gira ≥4/5/6, vuelta de gira, back-to-back con viaje ≥1.000/1.500 km, husos y hora del cuerpo: todo descontado (ir «contra el cansado» pierde −2/−9 %). Tras prórroga en back-to-back → contra: elegir +21 % pero ciego n 64. Partidos de mediodía → menos: +9 % en entreno, +3 % en elegir (falla). Totales extremos (ritmo) → no.

**NCAAB** (reparto 50/25/25 SOLO en la era SBR 2007-21: ENTRENO < 24/11/2015 ≤ ELEGIR < 16/12/2018 ≤ CIEGO < 01/08/2021; **2021-27 = FUERA DE MUESTRA** extra con líneas ESPN core y cuota real, n 30.340): **16 familias, 102 variantes · pasan entreno+elegir 13 (azar ~2,6) · aprueban 0 (azar ~0,13).**
- Aquí el árbitro pesa más y el mercado apenas lo mueve (r con apertura→cierre ≈ 0,00-0,02): TL del trío → TL del partido r 0,18-0,20; → puntos − cierre r 0,04-0,07. Quintil bajo de TL: −0,9 pts y 45,9 % de «más» (fuera 2021-27: 45,5 %, n 5.254); quintil alto +1,6 pts, 52,4-53,8 %.
- Las 13 que pasan son todas de árbitros. **Fallan el CIEGO 2018-21** (−2,8 % a +2,0 %), pero en **FUERA 2021-27** casi todas ganan: «trío de pocos TL (reciente, bottom 10 %) → menos» entreno +4,8 % (z 2,01), elegir +4,6 % (z 1,63), ciego +1,3 % (n 957, z 0,43), **fuera +6,4 % (n 2.835, z 3,59)**; positivo en 16 de 18 temporadas, 2025-26 +15 % (n 545), 2026-27 +25 % (n 172). «Trío de muchas faltas (reciente, top 10 %) → más» fuera +6,0 % (n 2.666, z 3,27); «muchos TL top 10 % → más» fuera +4,3 % (z 2,40).
- Husos del visitante y hora del partido en NCAAB: nada (−8 % a +5 % en ciego/fuera).

**Veredicto**: NBA **no** (el cierre ya descuenta calendario, altitud y viajes, y el trío arbitral solo deja ~+1,5 pts en los extremos, por debajo del margen). NCAAB **no aprueba** con el protocolo (falla el ciego 2018-21), pero el trío arbitral es la mejor pista estructural encontrada fuera de la NFL: efecto causal medible (faltas → TL → puntos), el mercado no lo mueve y gana fuera de muestra 2021-27 con cuota real. **Propuesta: papel** para «NCAAB, trío de pocos TL/faltas (percentil ≤10 % de su historial reciente) → Menos del total» (Bet365 «Total de puntos»), solo si el trío se conoce antes del salto (ESPN no lo publica de forma fiable antes del partido; ver sondeo `sondeo_oficiales.py`); sin dinero hasta ≥150 apuestas en papel con ROI > 0.
- Scripts: `descarga_espn.py`, `base_nba.py`, `arbitros.py`, `motor.py`, `estudio_nba.py`, `estudio_ncaab.py`; salidas `salida_nba.txt`, `salida_ncaab.txt`.

## Carreras: sesgos estructurales «tipo viento NFL» (caballos, trotones, galgos) — 15/12/2026 (scripts/comite/carreras_sesgos/)
**Datos.** Betfair ANZ (Betfair Data Scientists, público y sin registro) ene-2020 → nov-2026: galgos 340.232 carreras /
2,45 M corredores, trotones 97.759 / 0,88 M, caballos 133.823 / 1,31 M; precio = **BSP con el 5 % de comisión** (back, y lay
normalizado a responsabilidad 1). Ahora en la release `biblioteca-datos` (`carreras_anz__<tipo>_<año>.csv.gz`, workflow
`carreras-sesgos`). PMU Francia 2010-2026 (zone-turf, 200.721 carreras, 2,44 M participantes) con cajón, orejeras y cuota
de la mañana; precio = dividendo real del simple ganador. Tiempo horario Open-Meteo en 387 de 471 sedes (lluvia 24 h,
lluvia de las 6 h previas sin lluvia en 24-72 h, viento y temperatura a la hora de salida; release `carreras_tiempo_<n>.json.gz`).
**BSP de Reino Unido e Irlanda (promo.betfair.com): HTTP 403 también desde Actions** → no se usa.
Cortes por fecha (50/25/25): ANZ 17-06-2023 / 10-03-2025; PMU 04-09-2018 / 19-09-2022. Cajón/número: en galgos el número
TAB es el cajón; en trotones ANZ es el orden de salida; en caballos ANZ es el orden de peso (no el cajón, que no viene).

Línea base: back a todo al BSP −4 a −7 %; lay a todo −0,5 %; PMU apostar a todo −28 % (retención efectiva).

| Familia | Variantes | Pasan ELEGIR | Aprueban CIEGO |
|---|---|---|---|
| Cajón/número × sede × distancia (galgos, trotones, caballos; back y lay; celdas elegidas en ENTRENO) | 24 | 4 | 1 |
| Favorito-longshot por sede × banda de BSP (back y lay) | 12 | 0 | 0 |
| Galgos con cajón vecino vacío (retirados) | 4 | 0 | 0 |
| PMU: cajón × hipódromo × disciplina × distancia | 4 | 0 | 0 |
| PMU: primeras orejeras / pasa a australianas / las quita | 6 | 0 | 0 |
| PMU: favorito-longshot por cuota de la mañana | 2 | 0 | 0 |
| Tiempo: lluvia 24 h, lluvia tardía, viento, calor (galgos, trotones, caballos, PMU) | 57 | 0 | 0 |
| **Total** | **109** | **4** (azar ≈ 3) | **1** (azar ≈ 0,2) |

- **Única aprobada (marginal): galgos, LAY al BSP en 48 celdas sede×distancia×cajón con A/E < 0,85 en ENTRENO (n ≥ 300).**
  ENTRENO +2,7 % (n 40.123) · ELEGIR +0,6 % (n 21.025, z 1,95) · **CIEGO +0,7 % sobre la responsabilidad (n 18.699, z 1,95)**.
  El sesgo existe y persiste (A/E fuera de muestra 0,93-0,94, a −4 errores típicos de 1), pero el margen tras la comisión es
  diminuto y va a menos (2020-23 ≈ +2,5 %/año; 2024-26 ≈ +0,3-0,7 %). Solo se puede ejecutar en un exchange (lay): **Bet365
  no tiene mercado equivalente**. Las celdas con A/E alto en ENTRENO vuelven a 1,00 (el lado «back» no sirve).
- Lo más llamativo que cae: caballos «número(peso)×sede×distancia back» (ENTRENO +38 %, ELEGIR +28 %, CIEGO +6,9 % n 1.555,
  z 0,40); trotones número 1 con viento ≥35 (ENTRENO +105 %, n 281 → CIEGO −80 %).
- Tiempo: la lluvia, el viento y el calor ya están en el BSP. Ni la lluvia que cae en las 6 h previas sin lluvia antes («cambia
  el terreno después de publicar las cuotas») deja nada: el BSP se forma en la salida y ya la incorpora (no hay precio de la
  mañana en ANZ para medir el retraso). En PMU la retención (16-28 %) se come cualquier sesgo (cajón, orejeras, lluvia).
- No se pudo estudiar: viento de cara/cola por recta (no hay orientación de rectas), primeros cambios de equipo en ANZ (no
  vienen), terreno oficial (going) y cuota de la mañana en ANZ.

**Veredicto: NO hay «viento NFL» en carreras.** La regla de galgos lay queda **EN PAPEL** (workflow `carreras-papel`,
rama `carreras-papel`): cada mes que publica Betfair Data Scientists se liquidan las 48 celdas congeladas
(`celdas_galgos_lay.json`) al BSP con el 5 %. Prueba con oct-nov 2026: 1.538 lays, +1,7 % (z 1,3). Pasar a dinero solo con
≥ 12 meses y ROI > 0 con z > 1,65, y solo en Betfair (Bet365: no aplicable).

## AFL / NRL / Super Rugby: viento, lluvia y techo (agente aus-viento, 15/12)
Scripts: `scripts/comite/aus_viento/` (descarga.py, analisis.py, salida.txt; workflow `aus-viento.yml`). Datos en la rama
`aus-viento-datos` (6.697 partidos: AFL 3.097 de Squiggle 2012-26, NRL 2.450 y Super Rugby 1.150 de ESPN 2015-26, con
viento medio, rachas, lluvia y temperatura de Open-Meteo en la sede de la hora de inicio a +2 h; real ERA5 y previsto archivado desde 2022).

**Cuotas**: no hay línea de TOTAL histórica gratuita y legal para AFL/NRL/Super Rugby. aussportsbetting.com da 403
(Cloudflare) también desde Actions; footywire 406; ESPN core sin cuotas para estas ligas; Polymarket (desde ago-2026) y
Kalshi solo ganador. Las copias en GitHub de aussportsbetting están prohibidas. Única línea disponible: el hándicap
implícito del mercado «Punters» de Squiggle (AFL 2019-26), sin precio ejecutable (se supone 1,90).

**1) Efecto físico (residuo frente a medias móviles de los equipos)** — el efecto existe y es grande en AFL:
| Liga (aire libre) | Viento | Lluvia | Control con techo |
|---|---|---|---|
| AFL (n 2.419, total 167) | −0,50 pts/mph (z −3,8); ≥16 mph: −11 pts | −3,5 pts/mm (z −6,3); ≥1 mm: −16,5 pts; ≥3 mm: −28 | Marvel (n 633): viento +0,05 (z 0,2), lluvia +2,0 (z 1,0) → nada, como debe ser |
| NRL (n 2.360, total 43,5) | nulo (+0,08, z 1,2) | −1,0 pts/mm (z −4,5); ≥1 mm: −5,5 pts | — |
| Super Rugby (n 982, total 53) | débil (≥15 mph −3,6, z −2,2) | −2,4 pts/mm (z −4,7); ≥1 mm: −8,7 pts | Forsyth Barr (n 66): nada |
(La temperatura en AFL, +1,3 pts/°C, está confundida con partidos nocturnos y época del año; no se usa.)

**2) Mercado AFL, hándicap «Punters» → tapado con mal tiempo**: 10 familias, 26 variantes, ENTRENO 2019-04/2023 → ELEGIR
→ CIEGO 2025-26 (413 partidos, tiempo previsto). Aprueban **0** (esperadas por azar ≈ 0,5). Lo mejor a ciegas: frío ≤12 °C
→ tapado +13,3 % (n 57, z 1,07) sin pasar entreno; rachas ≥30 mph +10,8 % (n 36, z 0,68). Placebo Marvel: −5 % a ciegas.

**3) Total**: no se puede probar el «menos» con viento/lluvia por falta de línea. El efecto que la línea tendría que
descontar es de −7 pts en AFL con viento ≥12 mph o lluvia ≥1 mm (23,5 % de partidos, z −5,6) y −16,5 pts con lluvia ≥1 mm
(n 154, z −6,9). Si las casas fijan el total con la previsión, no queda nada; si no, sería la versión AFL del viento NFL.

**Veredicto**: hándicap **no**; total **sin datos** (no se puede usar ni poner en papel sin una línea de total).
Pendiente: cuando arranque la AFL 2027 (marzo), comprobar si Smarkets o Polymarket/Kalshi abren mercados de total AFL
(la foto diaria de Smarkets apertura y el libro ya los guardarían solos); con 1-2 temporadas de líneas reales se repetiría
la prueba con `analisis.py`. Mercado Bet365 correspondiente: «Total de puntos» AFL (más/menos).

## Golf: la «ola» de salida con más viento (el «viento NFL» del golf) (15/12/2026, scripts/comite/golf_olas/)
Idea: en las rondas 1-2 el campo sale en dos olas (mañana/tarde) que se invierten al día siguiente; si la previsión da más viento a una ola, sus jugadores pierden golpes sin que su nivel cambie.
- **Datos** (workflow `golf-olas`, rama de datos `golf-olas-datos`): ESPN API pública (playersummary: golpes por ronda, **hora de salida**, tee, campo) PGA Tour 2023-26 (161 torneos) y DP World Tour 2024-26 (106; ESPN trae bien la hora del día pero no la fecha: se rehace con la fecha local de la ronda); Open-Meteo por campo y hora: ERA5 (viento real), «previous runs» (**previsión de 1 y 2 días antes**, 2024+); Kalshi (todas las series de golf, **todas las operaciones reales**: 85 torneos de ganador, R1 líder/top-5/top-10, top-5/10/20, corte, cara a cara y 3 bolas) y Polymarket (data-api **v2** de operaciones reales; la v1 da 410). Exposición = viento medio entre la salida y +4,5 h. Nivel del jugador: residuos de los 730 días anteriores (encogidos). Los años 2015-22 no se bajaron (el scoreboard antiguo de ESPN no lista torneos; el relleno por calendario falló) y no hacen falta: el efecto sale con z ≈ 10.
- **333 rondas con dos olas** (169 torneos, 47.189 jugador-ronda). Sin mirar el viento la mañana puntúa 0,20 golpes mejor (z −4,2).
- **Efecto físico (viento real ERA5)**: **+0,160 golpes por jugador y ronda por cada mph de diferencia entre olas (z +9,9)**; rachas +0,087/mph (z +9,6). Coste de salir en la ola ventosa: Δ ≥ 2 mph +0,58 golpes (n 140 rondas, z 8,4); ≥ 4 mph +0,87 (n 45, z 6,7); ≥ 6 mph +1,42 (n 9, z 5,2). Igual en las dos giras (PGA ≥3 mph +0,61, z 4,7; DP World +0,77, z 5,1).
- **Protocolo con la PREVISIÓN** (lo que se sabe al apostar; ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha, feb-2024 → dic-2026; la «previsión archivada» casi en tiempo real se excluye): **16 variantes (previsión 1 o 2 días antes × viento/rachas × umbral 2-5 mph) · aprueban entreno+elegir 7 (azar ≈ 0,01)**. Elegida: previsión 1 día antes, viento medio, |Δ| ≥ 2 mph → **CIEGO n 33 rondas: la ola ventosa pierde +0,55 golpes por jugador (ee 0,14, z +4,0)**. Las otras 6 aprobadas también ganan en el ciego (+0,38 a +0,76, z 3,0-4,6).
- **Traducción a probabilidades** (ola tranquila según la previsión, 73 rondas R1): líder de la R1 ×1,26 su peso (z 2,2), top-5 ×1,19 (z 3,7), top-10 ×1,17 (z 4,7), top-20 ×1,16 (z 6,2). Grupo de 36 hoyos tranquilo (62 torneos): pasa el corte el 52,4 % frente al 48,4 % (+4,0 pp, z 3,8).
- **¿Lo descuenta el mercado?** (precio = última operación real antes de la 1.ª salida, convertida en precio de COMPRA (+1 c si fue al bid), ≥ 3 c, comisión Kalshi incluida; 8.112 mercados de torneo y 944 de R1, 71 torneos 2025-26):
  - Base: el SÍ de los mercados de R1 está caro en general (Σresultado/Σprecio 0,64, z −4,7); por eso se compara cada ola con esa razón general.
  - R1 (líder/top-5/top-10): la ola ventosa rinde ×0,62 de lo que dice su precio (z −1,6) y la tranquila ×1,19 (z +0,9); con la previsión de 2 días ×0,80 (z −1,0) y con umbral 3 mph ×0,40 (z −1,5). El signo se repite, pero la n es pequeña (9 aciertos en la ola ventosa) y **ninguna llega a z 2**. «Comprar el NO de la ola ventosa en R1»: +7,6 % en la 1.ª mitad y +34,8 % en la 2.ª (n 179), dominado por pocos mercados caros.
  - Torneo (ganador, top-N, corte): **sin ventaja estable**: ventosa ×0,93 (z −1,6) con la previsión de 1 día, pero ×1,08 (**z +2,4 en contra**) con la de 2 días; tranquila ×0,95-0,98. Polymarket solo (911 mercados, 36 torneos): la ola tranquila rinde peor que su precio (×0,72). El precio se mueve hacia la ola tranquila al publicarse los horarios (+0,7 c frente a 0,0 c): el mercado lo descuenta en parte.
  - Cara a cara y 3 bolas de Kalshi: son dentro del mismo partido (misma hora): no hay diferencia de ola que explotar.
  - 18 contrastes de mercado (3 variantes × 3 familias × 2 olas): 2 con |z| ≥ 2 y de signo contrario entre sí (azar ≈ 0,8). **Ninguno aprueba.**
- Biblioteca `biblioteca-libro` (libro bid/ask desde el 11/12): solo recoge Q-School y Grant Thornton (fuera de temporada): sin datos de olas todavía; servirá desde enero.
- **Registro en papel hacia delante** (workflow `golf-olas`, orden `registro`; cron cada 3 h y, en semana de torneo, bucle horario que se relanza solo; datos `golf-olas-datos/registro/`): ESPN horas de salida de R1/R2 → olas, previsión Open-Meteo por jugador, **todos los mercados de golf abiertos de Kalshi (bid/ask) y Polymarket (bestBid/bestAsk)**; con Δ previsto ≥ 2 mph anota la compra del SÍ de la ola tranquila al ask (R1: líder/top-N; torneo: grupo de 36 h) una vez por mercado y antes de la primera salida, y liquida con el resultado oficial (`registro/papel.jsonl`, `registro/resumen.txt`). Probado en Actions (fuera de temporada: sin torneo en ventana).

**Veredicto**: el efecto físico es **real, grande y previsible** (≈ +0,16 golpes por mph; con la previsión de 1 día, ≥ 2 mph de diferencia ≈ +0,55 golpes por ronda a ciegas, z 4). Pero **los precios reales de Kalshi/Polymarket no dejan una ventaja demostrable**: en torneo lo descuentan (o el ruido lo tapa) y en R1 solo hay una pista sin significación. **No usar dinero; PAPEL** para «ola con ≥ 2 mph más de viento previsto (1 día antes) → contra sus jugadores en mercados de R1 / a favor de la ola tranquila», a medir con el registro 2027. Bet365 equivalente: **Líder de la 1.ª ronda, Top 5/10/20 de la 1.ª ronda y «18 Hole Match Bets» entre jugadores de olas distintas** (no 2/3 bolas, que van juntos); en torneo «Top 5/10/20» y «Pasar el corte» solo como contraste. Pasar a dinero con ≥ 100 apuntes liquidados y ROI > 0 al ask real.
- Scripts: `historico.py`, `viento.py`, `kalshi.py`, `poly.py`, `base_golf.py`, `tabla.py`, `comite.py`, `mercado.py`, `registro.py`, `golf.py`; salidas `salida_comite.txt`, `salida_mercado.txt`; variante en papel `elegida.json`.

## Fútbol: NECESIDAD estructural — eliminatorias a doble partido, últimas jornadas «los dos necesitan ganar» y prórroga posible (agente eliminatorias, 17/12)
Scripts: `scripts/comite/eliminatorias/` (`descarga.py` + workflow `eliminatorias.yml`, `eliminatorias.py`, `jornadas_finales.py`,
`calibracion.py`, `ida00_sin_precio.py`, `comun.py`; salidas `salida_*.txt`). Datos: release `eliminatorias` (`elim_espn.jsonl.gz`).

**Datos y precio.** API pública de ESPN 2017-07 → 2026-12: 20.767 partidos de UEFA (Champions con previas, Europa,
Conference y previas), 13 copas nacionales, Libertadores, Sudamericana, Concachampions, Copa de Brasil, liguilla de México
y playoffs de ascenso con ida/vuelta. Cuotas del endpoint core de ESPN: **el proveedor «2000 Bet 365» es una foto en
directo/final (1,01 / 201, «OFF») y no sirve**; sí hay precio previo de casas de EE. UU.: «1001 Bet365» (Bet365 New Jersey,
2019-23), ESPN BET (2023-25, el campo raíz = su cierre) y DraftKings (2025-26): 1X2, total (línea y precios) y hándicap
asiático a 90'. Bien calibradas (P implícita ≈ real en todas las casas y líneas), pero con margen alto (base −4 a −10 %).
9.637 partidos con precio; 3.677 vueltas emparejadas con su ida (1.492 con precio). Marcador a 90' rehecho con los minutos de
los goles cuando hubo prórroga. Antes de 2019 no hay cuotas previas en ESPN (ni en football-data para copas): solo se describe.
Últimas jornadas: football-data (19 divisiones, tabla reconstruida solo con partidos anteriores; 1X2 de cierre 2012-26,
más/menos y AH de cierre 2019-26).

| Familia | Variantes | Pasan ENTRENO+ELEGIR | Aprueban CIEGO |
|---|---|---|---|
| E1 Vuelta: el que pierde por ≥2/≥3 necesita goles (más/menos, empate, a favor/en contra, local o visitante que remonta) | 24 | 0 | 0 |
| E2 Vuelta igualada: empate o 0-0 en la ida, diferencia de 1 (prórroga posible) | 19 | 1 | 0 |
| E3 Favorito de la vuelta que ya gana por ≥2 / que va perdiendo | 14 | 0 | 0 |
| E4 Partido de ida (todos; favorito fuera) | 11 | 0 | 0 |
| E5 Copa a partido único con prórroga posible (todos; igualados) | 10 | 0 | 0 |
| E6 Solo UEFA (E1/E2) | 10 | 0 | 0 |
| J1 Últimas jornadas: los dos necesitan ganar (≤3, ≤2, última) | 15 | 0 | 0 |
| J2 Uno necesita ganar y al otro le vale el empate (última jornada) | 0 (n < 40) | — | — |
| J3 Necesita ganar (todos; no favorito; favorito) | 14 | 0 | 0 |
| J4 Duelo directo por el descenso / por arriba (≤5, ≤2) | 18 | 0 | 0 |
| **Total** | **135** | **1** (azar ≈ 3,4) | **0** (azar ≈ 0,17) |

- **El efecto físico existe pero el precio lo lleva**: en la vuelta, goles a 90' 2,57 (ida empatada) → 2,67 (diferencia 1) →
  2,74 (2) → 3,01 (≥3), y la línea media de total sube igual (2,59 → 2,85); los empates bajan del 27,7 % al 18,1 % y el
  precio también. «El que pierde por 2+ → más»: ENTRENO −16 %, ELEGIR −12 %, CIEGO +25 % (n 120, z 3,1): el ciego (2025-26)
  es una racha de goles de esa temporada (3,33 goles contra línea 2,88), no una ventaja estable.
- Últimas jornadas: con «necesita ganar» el empate pierde en los tres tramos (−14/−22/−23 %), pero comprobado a posteriori el
  «no empate» (12 por dutching al cierre) da ≈ 0 % (2012-26 +0,8 %, n 1.660) y −3,4 % en 2005-12 (muestra independiente,
  Bet365 previa): es solo el margen del empate, no una ventaja. Duelos por el descenso → menos: ciego +10,6 % (z 1,66) pero
  ENTRENO −2,3 % y ELEGIR −0,7 %.
- **Única pista (no aprobada): «vuelta tras 0-0 en la ida → empate a 90'»**: ENTRENO +24,6 % (n 76), ELEGIR +43,8 % (n 38),
  CIEGO +34,6 % (n 38, z 1,17; no llega al mínimo de n 60 ni a z 1,65). En conjunto 2019-26: empate real 36,8 % frente a
  26,2 % implícito (n 152, z 3,0; ROI +31,9 % con margen de casa americana), positivo en 2021, 2023, 2024, 2025 y 2026.
  Contra: (a) es 1 de 135 variantes (las que pasan ENTRENO+ELEGIR, 1, están por debajo del azar, 3,4); (b) en la muestra
  independiente sin precio (Champions 2005-19 y todas las eliminatorias 2017-19) tras 0-0 en la ida el empate a 90' fue
  solo 20-24 %, como cualquier vuelta; (c) la ida empatada que no es 0-0 no muestra nada (25,3 % real vs 25,0 %). Posible
  mecanismo: desde la abolición del valor doble de los goles fuera (UEFA 2021-22, Conmebol 2022) un 0-0 deja la vuelta como
  un partido único con prórroga y a nadie le urge arriesgar antes del 90'; antes, con goles fuera, no pasaba. Es una
  hipótesis a posteriori: **NO dinero**.

**Veredicto: no hay «viento NFL» en la necesidad estructural del fútbol** (0 de 135 aprueban, esperado por azar 0,17). El
precio de cierre descuenta la ida (más goles y menos empates cuanto mayor la diferencia) y la tabla en las últimas
jornadas. No se pone aviso en papel ni fila «vigila» (no aprueba nada). Si se quisiera seguir la pista del 0-0, el
mercado de Bet365 sería **«Resultado final» (1X2 a 90') → Empate** en la vuelta de una eliminatoria de UEFA/copa cuya ida
acabó 0-0 (≈ 45 casos por temporada); con 2 temporadas más (n ≥ 60 nuevos) se podría volver a pasar por el protocolo con
`eliminatorias.py` (relanzar `eliminatorias.yml` orden `descarga`).
Limitaciones: playoffs de ascenso de Inglaterra/Italia/España con muy pocos partidos (36-60) y sin cuotas previas; precio
de casas de EE. UU. (más margen que Bet365 Europa); J2 sin muestra suficiente.

## Registro mundial de ventajas «tipo viento» (17/12/2026, docs/registro_investigacion_mundial.md)
Revisión de literatura (≈ 150 fuentes: RePEc/IDEAS, arXiv, NBER, PMC, JSE, IJF, JQAS, Management Science, tesis; Data Golf,
Tennis Abstract, FiveThirtyEight; 26 búsquedas de repositorios GitHub). 72 entradas: 33 ya probadas, 13 parciales, 23 no
probadas, 3 no aplicables. Sin backtests: solo registro y plan. **Top 10 no probadas** (plan de prueba en el documento):
1) líneas de 2.ª mitad tras 1.ª mitad extrema (NBA/NCAAB/NFL, SBR «2H»); 2) gol sorpresa del no favorito → favorito al
reabrir (Polymarket operaciones reales); 3) biatlón: viento en el campo de tiro por franja de salida; 4) saltos de esquí:
compensación de viento insuficiente (Aldrin 2015); 5) MLB nubosidad en partidos de día; 6) MLB jet lag hacia el este (Song
2017, PNAS); 7) MLB crepúsculo/sombras; 8) NFL frío extremo en casa vs visitante cálido/domo (Borghesi 2007); 9) tenis:
velocidad real de la pista por torneo → total de juegos; 10) tenis directo: no favorito que gana el 1.er set.
## Árbitros en NFL, NHL y fútbol inglés/escocés: extender la pista «NCAAB, trío de pocos TL → menos» (17/12/2026, scripts/comite/arbitros_todos/)
Idea: la única pista estructural nueva era el trío arbitral de la NCAAB (causal: faltas → TL → puntos; el mercado no lo mueve).
Se repite el mismo método (tendencia de cada árbitro SOLO con partidos de días anteriores, encogida S/(n+k), «carrera» y «reciente»
con decaimiento; percentil frente a los partidos previos; los dos lados; ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha; aprobación:
z > 1 en entreno y elegir y ciego con ROI > 0, z > 1,65, n ≥ 80) en los deportes donde el árbitro se conoce antes o al empezar.
- **Datos**: NFL = nflverse `games.csv` (referee jefe, total_line, cuotas reales de más/menos y hándicap desde 2006) + `stats_team_week`
  (faltas y yardas de penalti por equipo), 1999-2026, 7.340 partidos, 91 referees (2026 solo trae el referee en 65 de 208 partidos).
  NHL = NHL API (workflow `arbitros-todos`, release `biblioteca-datos` → `arb__nhl_arbitros.jsonl.gz`: los 2 árbitros, power plays,
  PIM y lista de penaltis de 25.088 partidos 2007-26, 86 árbitros) + total de cierre con precio real: SBR 2007-22 y ESPN core 2022-26
  (`arb__nhl_espn_cuotas*.jsonl.gz`; Bet365 en 2.514 partidos, ESPN BET, DraftKings). Fútbol = football-data E0-E3, EC, SC0-SC3
  2000-27 (`arb__fd.zip`): 73.036 partidos con árbitro (1.163 árbitros), tarjetas, faltas, más/menos 2,5 y AH de Bet365 al cierre
  (2019-27) y, en una 2.ª pasada 2005-27, la cuota media del mercado (BbAv) antes de 2019. football-data no trae penaltis.

**El efecto arbitral existe en los tres** (la tendencia previa predice lo que el árbitro pita), **pero no llega al marcador**:
| Deporte | Tendencia → lo que pita (r, ciego) | Tendencia → puntos/goles − cierre (r, ciego) |
|---|---|---|
| NFL (referee) | faltas +0,08/+0,10; yardas +0,08/+0,10 | faltas −0,03/−0,02 (¡negativo!) |
| NHL (pareja) | power plays +0,11/+0,12; menores +0,09/+0,11; goles en PP +0,05/+0,08 | +0,00/+0,01 |
| Fútbol (árbitro) | tarjetas +0,13/+0,15; faltas +0,14/+0,17 | −0,01/−0,02 |
| (NCAAB, referencia) | TL +0,18-0,20 | +0,04-0,07 |
En NFL una falta no suma puntos (mata drives tanto como los alarga); en NHL el PP extra vale ~0,2 goles y el total ya lo absorbe;
en fútbol el árbitro «tarjetero» no cambia los goles. El sesgo local (faltas/PP/tarjetas a favor del local) tampoco: r ≈ 0,00-0,03.

**Comité** (aprobada = pasa entreno+elegir y gana a ciegas):
| Prueba | Variantes | Pasan entreno+elegir (azar) | Aprueban (azar) | Mejor a ciegas |
|---|---|---|---|---|
| NFL total y hándicap, cuota real nflverse (ciego 2020-11 → 2026) | 52 | 0 (~1,3) | 0 (~0,07) | yardas reciente bottom 10 % → menos +13,6 % (n 132, z 1,67; entreno −1,6 %) |
| NHL total, SBR + ESPN/Bet365 (ciego 2022-12 → 2026) | 36 | 0 (~0,9) | 0 (~0,05) | PP reciente bottom 20 % → menos +0,3 % (n 1.081, z 0,08) |
| Fútbol más/menos 2,5 y AH, Bet365 cierre (2019-27; ciego 2025-27) | 52 | 0 (~1,3) | 0 (~0,07) | AH «árbitro de local» top 20 % → local +2,9 % (n 1.166, z 1,11) |
| Fútbol 2005-27 (Bet365; antes cuota media) | 52 | 0 (~1,3) | 0 (~0,07) | todas ≤ 0 a ciegas |
| **Total** | **192** | **0 (~4,8)** | **0 (~0,25)** | |
- Ningún «quintil» del árbitro mueve los goles frente al cierre en fútbol (−0,05 a +0,02 goles) ni en NHL (+0,15 a +0,28, plano).
- Curiosidad (NO probada, se vio en el ciego y no se puede usar): seguir el historial de «más» del árbitro (puntos/goles − cierre)
  pierde más que el margen a ciegas en los tres (NFL top 20 % → más −16 %, z −3,1; NHL top 10 % → más −9 %, z −2,7; fútbol
  top 20 % → más −8 %, z −2,9), pero en ENTRENO no salía (NFL −0,7 %, NHL −6 %); sería la lectura «el mercado sobrerreacciona a los
  récords O/U de árbitros que publican las webs». Solo vale como hipótesis para un comité futuro con datos nuevos (2027+).
- Cuándo se conoce el árbitro: NFL (designación días antes, pero nflverse lo rellena tarde: 2026 a medias); NHL solo al empezar
  (sondeo de la API: `referees: []` antes del partido); fútbol inglés, el lunes/martes de la semana. Mercados de Bet365 donde el
  árbitro SÍ pesa: «Tarjetas / puntos de tarjeta» (fútbol, Q5 vs Q1 ≈ +0,84 puntos de tarjeta por partido) y «Total de faltas/
  penaltis» (NFL); **no hay cuotas históricas gratuitas de esos mercados**, así que no se pueden probar (las casas casi seguro
  usan al árbitro en ellos).

**Veredicto**: **NO** en NFL, NHL ni fútbol (0 de 192 variantes; azar ~4,8 pasarían entreno+elegir y ~0,25 aprobarían). Ninguno
queda «como la NCAAB» (allí sí había r 0,04-0,07 del trío con los puntos frente al cierre y fuera de muestra +6,4 %). No se monta
registro en papel ni fila en la app. La pista de árbitros sigue siendo exclusiva de la NCAAB (papel, `ncaab-arbitros-papel`).
- Scripts: `comun.py`, `descarga.py` (workflow `arbitros-todos`), `nfl_arbitros.py`, `nhl_arbitros.py`, `futbol_arbitros.py`;
  salidas `salida_nfl.txt`, `salida_nhl.txt`, `salida_futbol.txt`.

## Top 10 mundial, puntos 5-8: MLB nubes, jet lag y crepúsculo; NFL frío vs visitante cálido/domo (17/12/2026, scripts/comite/mlb_nfl_mundial/)
Datos: tabla MLB de `mlb-fisico-datos` (StatsAPI 2010-26, SBRO cierre 2010-21 y ESPN 2019-26 con cuotas reales de total y de
ganador; Bet365 en ESPN cuando está). Nuevos (workflow `mlb-nfl-mundial.yml`, rama `mlb-nfl-mundial-datos`): Open-Meteo
cloud_cover previsión archivada 2022-26 (158 sede-temporada) y ERA5 2010-21 (350), NASA POWER CLOUD_AMT (508), ponches/jonrones de
40.478 boxscores. NFL: nflverse games.csv 1999-2026 (copia del 7/12; temperatura 2026 solo en el 24 % de partidos).
Reparto cronológico 50/25/25; aprueba si ENTRENO y ELEGIR z > 1 y CIEGO ROI > 0, z > 1,65 (n ≥ 80 MLB, ≥ 60 NFL).
- **Total: 48 variantes (36 MLB + 12 NFL). Pasan ENTRENO+ELEGIR 0 (azar ~1,2). Aprueban 0 (azar ~0,06).**
- **MLB nubes (14 var.)**: el efecto físico existe y es el de Kent y Sheridan: de día con cielo despejado +0,48 ponches por
  partido frente a la media (+0,6 pt de K%), con cielo cubierto −0,22 (≈0,7 ponches de diferencia; la nube de Open-Meteo cuadra con la
  condición oficial: Clear 20 %, Cloudy 82 %). Pero **no mueve las carreras frente a la línea**: % de «más» 47,3 % despejado vs 49,2 %
  cubierto, ROI de «menos» con nube ≤20 % a ciegas +1,7 % (n 1.291, solo previsión archivada, z 0,62). Ponches del lanzador: sin
  líneas gratis, no se puede probar el precio (Kalshi solo tiene carreras). Veredicto: **no** para totales; señal física real para
  «Ponches del lanzador» si algún día hay histórico de líneas.
- **MLB jet lag hacia el este (16 var.)**: reloj interno que se ajusta 1 h/día (modelo A) y la versión literal de Song (B, el día del
  viaje no cuenta; sale casi el mismo conjunto). El local con desfase hacia el este gana 47,7 % con implícita 53,7 % (n 535, −6 pt,
  como Song). Apuesta «visitante cuando el local vuelve al este con desfase»: ENTRENO +12,4 % (n 275, z 1,87), **ELEGIR −1,5 %**
  (n 115), CIEGO +14,8 % (n 145, z 1,64); junto 2010-26 +10,1 % (n 535, z 2,14; 11 de 16 temporadas positivas). No pasa ELEGIR y
  el ciego no llega a 1,65: **no aprueba** (cerca; con 16 variantes un máximo así es posible por azar). Visitante con desfase → local:
  pierde. Total → más: nada (los jonrones suben +0,17 por partido pero la línea ya lo cubre). Bet365 sería **Ganador** (visitante).
- **MLB crepúsculo (6 var.)**: empezar entre −60 y +30 min de la puesta sube los ponches (+0,4 a +0,9; confundido con
  septiembre/eliminatorias), pero el «menos» pierde lo que el margen en todas las ventanas (−5 % a ciegas). **No.**
- **NFL frío en casa vs visitante de domo/clima cálido (12 var.)**: no estaba en las 31 familias (estas no cruzan el frío con el clima
  habitual del visitante ni prueban el hándicap del local). El efecto Borghesi existió: con dif ≥ 25 °F el local supera el hándicap
  en +1,8 pts (n 518, z 3,2) en 1999-2026, pero está casi todo en 1999-2013; ELEGIR y CIEGO ≈ 0 (dif ≥ 20 → local: +9,1 % / +0,9 % /
  +1,7 %; ≤32 °F y visitante cálido: +24,5 % / +12,1 % / +0,7 % con n 29). El mercado ya lo descuenta. Total: nada. **No.**
- Scripts: `datos_nubes.py` (descarga), `mlb_mundial.py`, `nfl_frio.py`, `comun.py`; salidas `salida_mlb_mundial.txt`, `salida_nfl_frio.txt`.
- Seguimiento (17/12): «MLB jet lag: local que vuelve al este → visitante» pasa a **papel desde marzo de 2027**. `registro_mlb.py`
  (workflow mlb-registro) marca cada partido con la misma definición (`jetlag.senal`) y guarda la cuota del visitante (ESPN
  moneyLine, Kalshi KXMLBGAME, ask de Polymarket); `liquidar` añade `gana_visitante`. Fila «vigila» en la app.

## Directo mundial: top 10 del registro, puntos 1, 2, 9 y 10 (17/12/2026, scripts/comite/directo_mundial)
Protocolo ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha. Pasa al ciego con z>1 en ENTRENO y en ELEGIR; aprueba con
ROI>0 y z>1,65 en el CIEGO. Precio ejecutable real: −110 de SBR (2.ª mitad) o primera/última compra real de un tomador en
Polymarket (data-api v2), con coste p + 0,01 + 0,05·p·(1−p). Descargas en `directo-mundial.yml` (release `directo-mundial`).
**Resultado: 111 variantes, 0 aprobadas (por azar ~0,1). Ninguna pasa a «vigila».**

1) **Líneas de 2.ª mitad tras 1.ª mitad extrema** (`segunda_mitad.py`, `salida_segunda_mitad.txt`). Paso 0: SBR sí trae la
   columna «2H» (línea publicada al descanso) en NBA 2007-23, NFL 2007-22 y NCAAB 2007-21. 75.501 partidos, 40 variantes
   (umbral × total/hándicap × contra/a favor). Ninguna pasa ENTRENO+ELEGIR (azar ~1). El «menos tras 1.ª mitad alta» de
   la NBA (+10,2 % según Action Network) da **−6 % a ciegas** (n 2.021, z −2,8); el «más» de la 2.ª mitad acierta 48,8-49,6 %.
   El mejor del ciego: NFL total contra |señal|≥14, n 114, +5,6 %, z +0,6 (perdía en ENTRENO). Veredicto: **no**.
2) **Gol sorpresa del no favorito → volver al favorito** (`gol_sorpresa.py`, `salida_gol_sorpresa.txt`). 9.444 partidos con
   gol del no favorito (previa ≤ 0,40) descargados sin filtro de volumen; liquidez exigida solo antes del saque; instante del
   gol detectado en las propias operaciones; 2.888 partidos y 37.012 apuestas (2025-26). Lo contrario a Choi y Hui: comprar
   al favorito pierde **−22 %** (n 4.067, z −9,6; paga 0,356 y gana el 30,6 %); doble oportunidad −10 %. El mercado
   **infra-reacciona** al gol. Familia espejo (comprar al que marca): global +0,7 %; con gol en el min 61-80 pasa ENTRENO y
   ELEGIR en 4 variantes, pero en el CIEGO se queda corta (mejor: previa ≤0,35, +3-6 min, n 237, **+19,9 %, z +1,61**; con
   +1-3 min +7,5 %, z +0,7). 54 variantes, 5 pasan (azar ~1,4), 0 aprueban. Veredicto: **no** (anotado para repetir con más
   temporada: «gol tardío del no favorito → comprar al que marca», Resultado final en directo).
3) **Tenis: velocidad de pista** (`tenis_velocidad.py`). Sackmann `tennis_atp`/`tennis_wta` ya no existen en GitHub (404) y
   tennis-data.co.uk da 403 desde Actions; Polymarket solo cubre 2025-26. Índice causal con las rondas ya jugadas de la
   edición (resultado frente a la línea de Polymarket). 2.016 partidos con precio previo real del total de juegos (1.576 con
   índice): correlación índice-residuo +0,005, «más» gana 50 % en ambos extremos. 8 variantes, 0 pasan. No hay mercado de
   tie-break de tenis en Polymarket. Veredicto: **no** (sin datos históricos permitidos para el índice por ediciones).
4) **Tenis directo: no favorito que gana el 1.er set** (`tenis_primer_set.py`). 20.308 partidos de Polymarket con operaciones
   reales; fin del 1.er set = primera operación ≥0,97 en el mercado «Set 1 Winner» (sin usar su resolución). 2.150 casos con
   previa ≤0,40: gana el partido el 60,3 % y el mercado ya lo paga a 0,54-0,62. 9 variantes, 0 pasan; ciego entre −2,0 % y
   +0,1 % (n 203-487). Precio justo. Veredicto: **no**.
## Césped artificial en fútbol: el «viento NFL» del terreno (agente cesped-artificial, 17/12/2026, scripts/comite/cesped_artificial/)
Idea: el visitante acostumbrado a hierba natural rinde peor en un campo artificial (bote, velocidad del balón, rozaduras) y el
precio no lo descuenta del todo; también el revés (equipo de artificial que va a hierba), los locales de artificial en general,
las dimensiones del campo y los cambios de superficie de un estadio entre temporadas como experimento natural.
- **Superficie por equipo y temporada (solo Wikipedia, documentada en `estadios.py`)**: Noruega 2006-26, Suecia 2012-26,
  Finlandia 2017-26 y Dinamarca 2012-26 con la columna «Turf» de las tablas de estadios de los artículos de temporada de
  en.wikipedia (filas guardadas en `temporadas_wiki.jsonl`, workflow `cesped-artificial`, rama `cesped-artificial-datos`);
  Escocia, Países Bajos, Suiza, MLS, National League inglesa, Irlanda (Dundalk, Derry), Rusia (Amkar) y Lorient con el artículo
  de cada estadio (en/nl/de.wikipedia), con el año del cambio: p. ej. Kilmarnock 2014-2025, Hamilton 2004-07 y 2013-, Falkirk
  2013-, Raith 2018-, Heracles 2003-2024, ADO y VVV 2013-2019, Young Boys 2006-10 y 2014-24, Lausanne 2021-, Sutton 2015-20,
  Bromley 2019-23, Maidstone 2012-, MLS Seattle/Portland/Vancouver/New England/Atlanta/Charlotte (+ Minnesota 2017-18 y
  Cincinnati 2019-20 en campos de fútbol americano). Lo no documentado queda fuera (None); conflictos anotados (McDiarmid Park).
  Corrige el ensayo anterior de MLS (que no incluía Minnesota ni Cincinnati). Wikipedia limita la API por IP (429), por eso el
  lector por clubes (`wiki.py`) solo llegó a 110 equipos; no hacía falta más.
- **Datos y precios**: football-data. Ligas principales (SC0-3, N1, EC/E3/E2, F1/F2) con 1X2 desde 2005 y hándicap asiático y
  más/menos 2,5 al **cierre** desde 2019-20 (Pinnacle; Bet365 aparte); ligas «extra» (NOR, SWE, FIN, DNK, SWZ, USA, IRL, RUS)
  solo 1X2 al cierre (los new/*.csv no traen totales ni hándicap). 90.626 partidos con la superficie de los dos equipos
  conocida; 12.985 con local en artificial. ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha, cortes comunes por mercado.
- **Efecto físico (frente a la probabilidad justa de Pinnacle sin margen)**: existe y es pequeño. Visitante de natural en campo
  artificial (AN): el local gana el 44,6 % frente al 42,8 % del precio (**+1,8 pp, z 3,5, n 7.911**); con local y visitante de
  artificial (AA) −0,3 pp y en el caso inverso (NA) +0,4 pp. Más fuerte en Escocia (+2,5 pp, z 2,7) y MLS (+4,1 pp, z 2,8);
  nulo en Suecia y Finlandia (allí casi todos juegan a menudo en artificial). Goles: AN/AA algo más de «más 2,5» (+1 a +2 pp,
  z 1,1-1,5). Primer año tras pasar a artificial (459 partidos): local +5,0 pp (z 2,2) y más 2,5 +7,1 pp (z 2,2); al pasar a
  natural, nada. Por fases, el AN va a menos: +2,3 pp (ENTRENO), +1,8 (ELEGIR), +1,3 (CIEGO, z 1,4) y el control NA da +1,6
  en el CIEGO: la parte propia del terreno ya casi no se distingue de cero.
- **Prueba de mercado: 7 familias, 168 variantes (159 con n suficiente); pasan ENTRENO+ELEGIR 2 (azar ≈ 4,1); aprueban 0
  (azar ≈ 0,20); sospechosas 0.** Las dos que pasan: MLS AN → gana local (ENTRENO +12,5 %, ELEGIR +8,9 %, **CIEGO −0,9 %, n 424,
  z −0,2**; Bet365 +2,1 %, n 123) y Francia NA → local (CIEGO n 4, sin prueba). Todas las ligas, AN → local: CIEGO −3,0 %
  (n 2.311, z −1,2; Bet365 −7,8 %). AN hándicap local −1,2 % (n 284), más 2,5 AN +3,3 % (n 284, z 0,6, no pasa fases),
  primer año en artificial → local +8,5 % a ciegas pero n 56 (sin pasar ELEGIR). Ni invierno (nov-mar) ni «ligas con poco
  artificial» cambian nada.
- **No se pudo**: (c) dimensiones del campo: Wikipedia no las trae de forma sistemática (casi todas «105 × 68»); sin variación
  útil, no se probó. Hándicap y más/menos en las ligas nórdicas/MLS/Suiza: football-data no los publica.

**Veredicto: NO.** El efecto del césped artificial sobre el visitante existió (≈ +2 pp para el local, como dicen los
estudios), pero es pequeño, se ha ido reduciendo y el precio de cierre ya lo recoge: no hay «viento NFL» del terreno. No se
monta aviso ni fila en la app. Mercado Bet365 que habría sido: «Resultado final» (1) o «Hándicap asiático» del local cuando el
visitante viene de hierba natural; y «Más de 2,5 goles» el primer año de un campo artificial nuevo (pista débil, n pequeña).
Scripts: `datos.py`, `estadios.py`, `temporadas.py`, `wiki.py`, `analisis.py`; salida `salida.txt`, `variantes.csv`.

## Invierno: viento en biatlón y saltos de esquí (17/12/2026, scripts/comite/invierno_viento/)
Datos gratis y sin registro: PDF oficiales públicos de la IBU (ibu.blob.core.windows.net, los que enlazan la web y Wikipedia;
la API del datacenter responde 401 sin su parámetro privado y **no** se usó) y PDF oficiales de la FIS (web pública); Open-Meteo
(ERA5, previsión archivada y previsión del día anterior). Descargas en `invierno-viento.yml` (un solo job a la vez), datos en la
rama `invierno-viento-datos`. Salidas: `salida_biatlon.txt`, `salida_saltos.txt`.

**Biatlón (top 10 n.º 3).** 17.529 biatleta-sprint, 176 carreras 2020-26 (Copa del Mundo e IBU Cup; los PDF anteriores a 2020
no existen en esa ruta). Hora de salida exacta de la lista oficial y viento en la hora aproximada de cada tanda de tiro.
- Entre carreras sí: +0,045 fallos por cada 10 disparos por m/s de racha (z 6,8, 174 carreras). Pero eso lo sufre todo el campo.
- Dentro de una carrera (lo que importa para un cara a cara): la diferencia de viento entre franjas es diminuta (DE 0,1-0,2 m/s
  con datos horarios; también con el viento medido por la IBU en el estadio) y no hay efecto: fallos z −1,7 a +1,4, puesto
  z −1,6 a +1,5 según fuente (n 6.886-15.851).
- Regla de apuesta (previsión por mitad de dorsales, 12 variantes, ENTRENO/ELEGIR/CIEGO por fecha): elegida en ELEGIR →
  CIEGO −1,1 puntos de percentil (signo contrario), pares parejos 47,1 % para la mitad «tranquila». 0 de 12 aprueban (azar 0,6).
- **Veredicto: NO.** El mecanismo de las olas del golf no se traslada: una salida de sprint dura ~1 h y la previsión no
  distingue franjas. Queda registro en papel automático por si las rachas previstas difieren ≥0,3 m/s en alguna carrera.

**Saltos de esquí (top 10 n.º 4).** 26.134 saltos de Copa del Mundo 2013-26 (416 pruebas, hombres y mujeres) con viento medido
y puntos de viento por salto.
- La compensación de la FIS se queda corta, como dijo Aldrin (2015): en unidades del factor de viento de cara falta un 57 %
  (z 12,8); de cara 67 %, de cola 35 %. Se repite en las tres partes: ENTRENO +72 % (z 10,2), ELEGIR +57 % (z 6,9), CIEGO
  2025-26 +31 % (z 5,0; de cara +41 %, z 4,8; de cola +14 %, z 1,5). Va bajando con los años. Hombres +66 %, mujeres +33 %.
- Un saltador con 0,5 m/s más de cara que la media gana ~3,7 puntos netos; la «suerte» típica es ±2,6 puntos por salto.
- El viento NO se repite entre rondas (r −0,003, 10.299 pares): no se puede anticipar antes de la prueba; la previsión por
  franja no sirve aquí.
- Regla en directo tras la 1.ª ronda (cara a cara a resultado final, 4 umbrales): umbral elegido en ELEGIR (≥6 pts de
  suerte por encima de la ventaja, 56,6 %) → CIEGO 55,1 % (140/254 pares, z ≈ 1,6 sin corregir la dependencia entre pares).
  Sin precio histórico (Bet365 en directo no es gratis; Polymarket/Kalshi solo tuvieron mercados olímpicos de febrero de 2026,
  ya cerrados; Smarkets no ofrece invierno): **no aprobada**.
- **Veredicto: efecto físico SÍ (vigila); apuesta: papel.** Registro automático cada 2 h (`registro_saltos.py`): si hay
  prueba hoy con el PDF «Results 1st Round», escribe la clasificación corregida y los pares en
  `datos/registro/saltos/vivo/<prueba>.txt`; al publicarse el oficial, liquida los pares. Mercado Bet365: **«Cara a cara»
  en directo** (o Top 3/10) tras la 1.ª ronda. Pasa a dinero solo si ≥100 pares anotados con la cuota real dan ganancia.

## Polymarket: registro exhaustivo de operaciones y análisis de los que ganan (17/12/2026)

**Registro.** La data-api v1 de Polymarket (`/trades`) responde 410 desde nov-2026; se usa la v2 (`/v2/trades?event_id=…&taker_only=false`,
cursor). Catálogo de TODOS los eventos de deportes cerrados desde 2024 con liquidación oficial: **355.658 eventos, 4,49 M mercados,
57 mil M$ de volumen** (`catalogo.jsonl.gz` en la release `poly-operaciones`). Operaciones con cartera, lado, precio, acciones, hora y
rol tomador/creador, por mes (`ops_<AAAA-MM>_r<run>.tsv.gz`); carteras solo con seudónimo (hash), nunca dirección ni nombre.
Descargado hasta hoy: **103.063 eventos (29 %, elegidos al azar; ~313 M filas estimadas en total para todo el catálogo; 1,66 GB)**.
Dos runs largos se perdieron (tope de tiempo mal puesto y un bucle cuadrático al final, ya corregidos). El workflow
`poly-ganadores.yml` corre a diario (09:17 UTC): añade los eventos cerrados en 4 días y sigue rellenando el histórico (~140 min/día),
así que el 100 % llegará en pocos días; `analisis.sh` es reanudable (posiciones por mes en la release).

**Análisis (sobre el 29 %: 978.010 carteras, 28,6 M posiciones, 14,7 mil M$ arriesgados).** Cortes por capital: ENTRENO hasta
19/06/2026, ELEGIR hasta 09/09/2026, CIEGO hasta hoy. ROI de todas las carteras juntas ≈ 0 (−0,1 / −0,4 / −0,4 %): juego de suma cero
menos comisiones.
- Carteras con ≥30 posiciones en ENTRENO: 65.632; **creadores de mercado (≥50 % del volumen como creador): 11.615** → +1,5 % en ENTRENO,
  −0,7 % ELEGIR, −0,1 % CIEGO (su negocio es el diferencial + reembolsos, que aquí no se cuentan; 438 de las 1.000 primeras de la
  clasificación pública de PnL son creadores).
- Ganadores elegidos SOLO con ENTRENO (4 variantes fijadas antes): V1 n≥30 ROI≥5 % z≥2: 1.431 carteras (ENTRENO +20 % → ELEGIR −0,1 % →
  CIEGO +4,0 %); **V2 n≥50 ROI≥3 % z≥3: 235 → +9,6 % / +5,4 % / +3,5 %**; **V3 n≥100 ROI≥2 % z≥4: 63 → +8,8 % / +5,1 % / +3,8 %**; V4 top100 PnL:
  +8,3 / +0,5 / +2,5 %. Referencia (todas las no creadoras): −1,1 / −1,0 / +0,5 %. Con normal: z≥3 esperaríamos ~73 de 54.017 por azar y
  hay 830. **Hay persistencia real pero pequeña: la ventaja se reduce a la mitad fuera de muestra (≈ +3-5 % sobre su propio precio).**
  El nulo «resultado sorteado al precio de entrada» salió MAL especificado (da más ganadores por azar que reales: las apuestas en
  directo a 0,9-0,99 casi nunca pierden y las posiciones cubiertas tienen menos varianza que la simulada); no se usa para decidir.
- **Copiarlos a ciegas (primera compra real de un tomador tras el retraso, comisión incluida, hasta liquidar), CIEGO:**
  V2 +1 min +0,9 % (z 1,6), +5 min +0,4 %, +15 min 0,0 %, +60 min +2,0 % (z 1,6); V3 −0,1 / −0,4 / −0,5 / +2,7 %; V4 ≈ 0; «persistentes»
  (V1-V3 en ENTRENO y ganando en ELEGIR, 292 carteras) +1,25 % (z 1,8) a 1 min, +1,5 % a 5 min, +0,3 % a 15 min. Las señales se
  agrupan en ~2 por mercado (z real menor). En ELEGIR tampoco hay un retraso que gane de forma estable. **Veredicto: copiar a los
  ganadores NO aprueba → no se monta registro en papel ni fila en la app.** Esports copiado pierde (−3,4 %, z −6,9).
- **Qué hacen los que persisten:** 84 % de su dinero en DIRECTO, 22 % a precios 0,9-1,0 (rematar partidos casi decididos), esports 29 %,
  fútbol 23 %, MLB 13 %, tenis 12 %; compran Más en totales de fútbol en directo (23.709 vs 8.572 Menos; Más en directo: +16,7 / +3,3 /
  +5,9 %). **CLV negativo** (−0,4 c los persistentes, −1,4 c todos los elegidos, 0 el resto): NO compran antes de que se mueva la línea;
  su ventaja es la velocidad en directo, que con minutos de retraso desaparece. No se parece a nuestras pistas (no apuestan viento ni
  árbitros; casi no tocan totales NFL).
- **Nuestras pistas con el dinero real de Polymarket:** NFL viento ≥10 mph (Open-Meteo, 92 partidos de 391): comprar Menos antes del
  inicio +8,5 % ENTRENO y **+12,4 % CIEGO** (n 1.032 posiciones), Más con viento −8 / −17 % → misma dirección que nuestra regla (el público
  de Polymarket sigue comprando Más con viento), sin significación por n. Directo «menos goles» en fútbol: −1,9 / −0,8 / −1,1 % (no hay
  ventaja en Polymarket). Empate en directo «Sí»: +0,5 / −19 / −2 % (no). Empate antes del inicio «Sí» −27 % ELEGIR / −10 % CIEGO; «No» +10 / +3 %.
- **Patrones nuevos (celdas deporte × mercado × lado × fase × precio, solo posiciones de tomador puro):** 451 probadas, 44 pasan ENTRENO y
  ELEGIR (11,4 esperadas por azar), **5 aprueban el CIEGO (2,2 esperadas)**: NBA hándicap favorito en directo a 0,6-0,8 (CIEGO +9,3 %, z 3,2,
  n 8.441); fútbol «No empate» antes del inicio a 0,6-0,8 (+7,3 %, z 2,8); «No empate al descanso» antes del inicio 0,6-0,8 (+16 %, n 361);
  tenis total de juegos Menos en directo 0,6-0,8 (+11,6 %, z 1,8); esports ganador favorito en directo 0,6-0,8 (+4,2 %, z 1,7). Ojo: n son
  posiciones (muchas carteras en el mismo mercado), así que el z real es menor. **Veredicto: papel/vigila**, no uso: la de NBA y el «No
  empate» son las más sólidas; en Bet365 serían hándicap NBA en directo (favorito) y «doble oportunidad sin empate» (12) antes del inicio.
  Se volverán a medir con el 100 % del histórico.
- Scripts: `scripts/comite/poly_ganadores/` (`catalogo.py`, `operaciones.py`, `posiciones.py`, `ganadores.py`, `copiar.py`, `cruce.py`,
  `leaderboard.py`, `analisis.sh`); salida `salida_analisis.txt`.

## Mercados nicho: béisbol asiático (KBO/NPB), WNBA, dardos, voleibol, balonmano y snooker (18/12/2026)

**Datos (todo gratis y permitido, descargado en Actions → rama `mercados-nicho-datos`).** KBO 9.503 partidos y NPB 9.870 (2015-2026,
calendario-resultado oficial de koreabaseball.com y npb.jp, con estadio, hora y suspensiones); tiempo horario de Open-Meteo en los 27
estadios (17.874 partidos con tiempo, 3 h desde el inicio); WNBA 3.556 partidos 2012-2026 de ESPN con línea de DraftKings/ESPN BET
(2.265 con total y hándicap de cierre, 931 con apertura, 2017-2026); Polymarket operaciones reales de tomador (data-api v2) de 3.964
eventos: WNBA 686 (ganador, hándicap y total 2025-26), KBO 751 y NPB 461 (solo ganador), dardos PDC 649, voleibol 771, balonmano 646.
Sondeo de líneas: ESPN no tiene KBO/NPB/balonmano ni voleibol profesional; Polymarket no tiene totales de KBO/NPB; snooker solo 2 futuros.

**1) Efecto físico KBO/NPB sobre las carreras (no hay línea de total gratis → solo efecto).** Residuo = carreras − media de liga y año −
factor del estadio (medido en ENTRENO). Cortes 29/05/2021 y 24/04/2024.
- Calor: +0,046 carreras por °C en estadio abierto con control de mes (z 5,9); en cúpula −0,014 (placebo nulo). Abierto ≥30 °C: KBO
  +0,85/+1,11/+0,15 (ENTRENO/ELEGIR/CIEGO), NPB +0,90/+1,86/+0,65. Frío <12 °C: KBO −0,79/−0,91/−0,79, NPB −0,59/−1,77/−1,53.
- Viento: +0,058 carreras por m/s en abierto (z 2,4), cúpula +0,008. Koshien/Jingu/Sajik/ZOZO Marine con ≥6 m/s: +0,85/+0,74/+0,43
  (n 351). La dirección aprendida por estadio en ENTRENO no se repite en ELEGIR (−0,02) y sí en CIEGO (+0,81): inestable.
- Lluvia: sin efecto claro (KBO −0,5, NPB +0,3). Suspensiones KBO: 713 por lluvia, 34 por calor, 14 por polvo fino, 2 por viento.
- **Veredicto: el efecto físico es real y del tamaño del de la MLB (≈ medio carrera entre 20 y 30 °C), pero no se puede demostrar que el
  mercado no lo descuente porque no hay totales históricos gratis. → REGISTRO EN PAPEL automático** (workflow
  `mercados-nicho-papel.yml`, rama `mercados-nicho-papel`, marzo-noviembre 2027, 2 fotos diarias + liquidación): MÁS con ≥30 °C previstos
  en estadio abierto o ≥6 m/s en Koshien/Jingu/Sajik/ZOZO; MENOS con <12 °C. Mercado Bet365: «Total de carreras» (más/menos). Se cruzará
  con la línea del registro de Smarkets o la de Bet365 apuntada a mano; pasa a dinero solo si ≥100 señales ganan a la línea real.

**2) KBO/NPB ganador con el precio real de Polymarket** (2.089 lados con compra real 6 h-1 min antes, comisión incluida): comprar
cualquier lado −3,7 % (el mercado cobra su margen). 13 familias × 3 (KBO, NPB, juntas: local/visitante, favorito/no favorito por tramos,
rival que viajó ≥250 km sin descanso, rival de día tras jugar de noche, no favorito con viento/calor/lluvia, favorito en cúpula):
**0 pasan ENTRENO+ELEGIR (azar ~0,6), 0 aprueban.**

**3) WNBA cansancio y viajes** (back-to-back, descanso −2/−3 días, viajes ≥1.500/2.500 km, husos al este/oeste, 3 en 5 días, giras,
al este y temprano, local que vuelve de gira) contra la línea de ESPN: 14 familias, 84 variantes (hándicap del descansado, total
más/menos; cierre y apertura): **0 pasan ENTRENO+ELEGIR (azar ~1,1), 0 aprueban.** El efecto bruto existe pero es pequeño y ya está en la
línea (b2b viajando ≥1.500 km: el cansado rinde −1,6 ± 1,0 puntos peor que su hándicap). Con el precio real de Polymarket 2025-26 (1.313
mercados, línea principal): 30 variantes, 0 pasan. Total real − línea: +0,4 puntos, más gana 50,3 % (bien calibrado). Calor: la WNBA
juega bajo techo, no aplica. **Veredicto: no.**

**4) Dardos, voleibol, balonmano y snooker** en Polymarket: liquidez mínima (6 h antes del inicio: dardos 62.000 $, voleibol 36.000 $,
balonmano 343 $ en total). Tramos de precio y local/visitante: 0 pasan. Snooker sin mercados de partido. Sin efecto físico que medir
(pabellón cerrado). **Veredicto: no; siguen en el registro de Smarkets existente.**

**Recuento:** ~200 variantes contra precio (84 WNBA ESPN + 30 WNBA Polymarket + 39 KBO/NPB + 12 dardos/voleibol); pasan ENTRENO+ELEGIR 0
(azar ~2-3), aprueban 0 (azar ~0,1). Ningún registro en papel por aprobación; el de KBO/NPB es por efecto físico sin línea.
Scripts: `scripts/comite/mercados_nicho/` (`descarga.py`, `calendario_asia.py`, `beisbol_asia.py`, `wnba.py`, `poly_precios.py`,
`poly_nicho.py`, `registro_papel.py`); salidas `salida_beisbol_asia.txt`, `salida_wnba.txt`, `salida_poly_nicho.txt`.

## CFL, rugby union y GAA: el «viento NFL» fuera de la NFL (agente viento-cfl-rugby, 17-22/12/2026)
Scripts: `scripts/comite/viento_cfl_rugby/` (sondeo.py, sondeo2.py, descarga.py, mercado.py, analisis.py, registro.py,
salida_analisis.txt; workflow `viento-cfl-rugby.yml`). Datos en la rama `viento-cfl-rugby-datos`.

**Fuentes de líneas (sondeo 17/12)**: CFL → ESPN la cubre solo en 2021-22 (API core, con total de Caesars a −110: 120 partidos);
Polymarket tiene O/U de la CFL desde junio de 2026 (56 mercados, 26 con operaciones reales del «Menos» en las 12 h previas)
y Kalshi `KXCFLTOTAL` (64 partidos de 2026, escalera de «más de x» con operaciones reales y el total final). Rugby union
(Premiership, Top 14, URC, Champions Cup, Seis Naciones): **ninguna línea de total gratuita y legal** — ESPN solo guarda
cuotas Bet365 de ganador y totales EN DIRECTO sin la línea; Polymarket y Kalshi solo ganador; Smarkets rugby solo ganador y
hándicap. Super League (rugby league): ESPN no la tiene; Polymarket solo ganador. GAA (fútbol gaélico/hurling): nada en
Polymarket, Kalshi ni Smarkets → descartado.

**1) Efecto físico** (9.096 partidos, 8.705 con tiempo de Open-Meteo en la sede; residuo frente a medias móviles):
| Liga (aire libre) | Viento | Lluvia | Extremos |
|---|---|---|---|
| Rugby union junto (n 8.090, total 46) | −0,12 pts/mph (z −3,6) | −1,67 pts/mm (z −11,9) | lluvia ≥1 mm −6,2 pts (n 850, z −12,0); ≥3 mm −9,1; viento ≥20 mph −5,3 (z −5,7); viento ≥15 y lluvia ≥1 −7,9 (z −8,4) |
| URC (n 2.026) | −0,25 (z −4,1) | −1,71 (z −6,1) | viento ≥15 o lluvia ≥1: −4,1 pts en el 23 % de partidos (z −5,9) |
| Premiership (n 2.088) | −0,08 (z −1,2) | −2,63 (z −6,5) | lluvia ≥1 mm −7,6 (z −6,4) |
| Top 14 (n 2.876) | nulo | −1,25 (z −6,5) | lluvia ≥1 mm −5,6 (z −6,5) |
| Champions Cup (n 899) / Seis Naciones (n 201) | −0,20 / −0,18 | −2,13 / −3,25 | viento ≥20: −9,4 (Champions) |
| CFL (n 117, solo 2021-22) | nulo (+0,18, z 0,5) | nulo | muestra muy pequeña |
Control con techo (Principality, La Défense Arena, n 183): el viento de fuera no influye (z −1,0), como debe ser.
En rugby la LLUVIA pesa más que el viento (como NRL/Super Rugby); el viento solo cuenta a partir de ~20 mph.

**2) Mercado CFL, «Menos» con precio real** (201 apuestas: ESPN 2022 a −110, Polymarket 26 y Kalshi 55 con comisión;
ENTRENO hasta 17/09/2022 → ELEGIR hasta 31/07/2026 → CIEGO ago-nov 2026 con tiempo previsto): «Menos» en todos −0,7 %.
7 familias, 17 variantes: **aprueban 0** (por azar ≈ 0,4). Viento ≥10 mph: +6,9 / −34 / +8,7 % (n 25/14/9). Muestra entera
viento ≥15 mph: +12,3 % pero n 12. La línea no se mueve con el viento previsto (+0,05 pts/mph, z 0,5) y el total tampoco
se aparta de ella (+0,18, z 0,5): en la CFL de estos años no hay efecto que explotar ni muestra para verlo.

**Veredicto**: CFL **no** (sin efecto físico visible y 0 de 17 a ciegas; muestra corta). Rugby union: efecto físico **grande
y muy significativo** (lluvia ≥1 mm ≈ −6 pts sobre ~46) pero **sin línea gratis** para saber si Bet365 lo descuenta → **papel**:
`viento-cfl-rugby.yml` corre cada 3 h (registro.py) y apunta los partidos de Premiership, Top 14, URC, Champions/Challenge Cup
y Seis Naciones de los próximos 7 días con la previsión de viento/lluvia en la sede, marca «SEÑAL» con viento ≥15 mph o lluvia
≥1 mm (aire libre), busca un total en Smarkets y liquida con el marcador de ESPN; en la CFL (junio 2027) guarda además el ask
real del «Menos» de Polymarket y Kalshi. Para decidir hará falta anotar a mano la línea de Bet365 «Total de puntos» (más/menos)
en los partidos con señal y comparar con el total esperado (~−6 pts con lluvia). Mercado Bet365 equivalente: Rugby union →
«Total de puntos» (más/menos, y «Total de puntos – 1.ª parte»); CFL → «Total de puntos» del fútbol canadiense.

## NFL viento plus: ampliaciones de la regla «viento ≥10 mph → Menos» (22/12/2026, scripts/comite/nfl_viento_plus/)
Datos (workflow `nfl-viento-plus`, rama de datos `nfl-viento-plus-datos`): nflverse (cierre con cuota real, viento medido), ERA5 de Open-Meteo a la hora del
saque (velocidad, dirección, rachas, lluvia, nieve, temperatura; 4.066 partidos al aire libre 2006-26), previsión archivada 2022-26 y previous-runs
(previsión de 1 a 6 días antes, 2024-26), eje del campo de OpenStreetMap (19 estadios), SBR 2007-21 (apertura, cierre y línea de 2.ª mitad del descanso),
ESPN core odds (apertura y cierre con cuota, ESPN BET/DraftKings 2023-26; total pre-partido de Bet365 2019-23). Fases ENTRENO 2006-15 · ELEGIR 2016-20 ·
CIEGO 2021-26 (familia «apertura»: ENTRENO/ELEGIR con SBR y viento medido, CIEGO 2023-26 con la previsión real de 6 días antes y la apertura real).
**19 familias, 61 variantes · pasan ENTRENO+ELEGIR 4 (azar ~0,8) · aprueban 1 (azar ~0,04), y es sospechosa.** Salidas: `salida.txt`, `salida_sbr.txt`, `salida_investigar_apertura.txt`.

1) **Momento de apostar.** La línea SÍ baja hacia el Menos con viento: SBR 2007-21 (viento medido) apertura→cierre −0,17 pts en calma, −0,58 con ≥10 mph
(z −4), −0,71 con 15-20, −1,81 con ≥20; ESPN 2023-26 (previsto) −0,5 en calma, −1,82 con ≥10 (cae ≥1 pt en el 70 %), −2,5 con ≥15. El «Menos» con viento
≥10 gana ~3-8 puntos de ROI más a la apertura que al cierre. Pero la previsión de lejos acierta poco: ≥10 previsto a −1/−2/−3/−6 días coincide con la
previsión final en 64/57/59/46 % (precisión). Al CIERRE, la regla con la previsión de −1 o −2 días da +7 % (n 152-174, 2024-26) y con −3 a −5 días ~0 %:
**conviene apostar cuando la previsión a ≤2 días ya marca ≥10 (el aviso actual sale ≤30 h antes, bien) y no esperar al último momento si la línea aún no ha caído.**
Familia apostable «previsión a −6 días ≥12 → Menos a la APERTURA»: CIEGO +32,9 % (n 95, z 3,62) → aprueba pero **>30 %: sospechosa**. Investigación: 2024 +1 %
(n 36), 2025 +48 %, 2026 +61 %; en 2026 el Menos a la apertura de DraftKings gana +9,7 % en TODOS los partidos (aperturas altas en general) y los mismos
partidos ganan +34/+42 % también al cierre (racha de resultados). La parte real es ~+10 pts por la caída de la línea. **Papel**, no dinero.
2) **Filtros (mejora dentro de la regla, diferencia subconjunto − resto):** dirección respecto al eje (por el eje <30/45/60° o cruzado ≥45/60/75°), rachas ≥20/25/30,
racha/medio, lluvia o nieve, línea alta ≥42/44/46, viento ≥13/15/18, frío ≤0/5 °C → **ninguna mejora a ciegas** («cruzado ≥45°» pasó ENTRENO+ELEGIR y a ciegas
−4 pp). Volumen nuevo (fuera de la regla): umbral 7-9 mph (ciego −9 %), componente por el eje ≥5-8 con viento <10, rachas ≥18-25 sin viento medio, lluvia + viento
5-10, nieve, ERA5 ≥8-12 con medido <10 → **ninguna aprueba** (algunas dan bien a ciegas sin pasar ENTRENO+ELEGIR: rachas ≥25 +31 % n 43; ERA5 ≥12 +40 % n 29 —
para vigilar, no válidas). «Equipos de pase» no se probó (sin ritmo de pase gratis previo al partido en estos datos).
2.ª mitad en el descanso con viento → Menos (SBR, −110): elegida ≥15, ciego +3,8 % (n 92) → no. El «Más» de 2.ª mitad con viento pierde −10 a −28 % en todas las fases.
3) **Precio y stake** (regla vigente, CIEGO 2021-26, n 345, acierto 60,3 %): a 1,83 +10,3 %; a **1,87 +12,7 %** (z 2,58); a 1,91 +15,2 %; a 1,95 +17,6 %. Toda la
historia 2006-26 a 1,87: +4,2 % (n 1.360). Con acierto encogido a 57 %, ¼ de Kelly = 1,9 % del banco a 1,87 (≈2 € con 100 €), 2,4 % a 1,91. Ojo: el total
«pre-partido» de Bet365 que guarda ESPN (2019-23) está de media 1,07 pts por DEBAJO del cierre de mercado y con él la regla da +8,5 % (n 309) en vez de +20 %
(mismos partidos): si Bet365 ya ofrece la línea baja, buscar otra casa/exchange con la línea alta o respetar el «si ya ha bajado más de 3 pts, déjalo».
4) **Libro 2026**: en nflverse la regla lleva 23 ganadas y 16 perdidas en 2026. Las perdidas del 13/12 (ATL@CLE, CHI@MIA con 17 mph, DEN@NYJ) tenían el viento casi
por el eje (16-26°), justo lo que en ENTRENO salía peor, pero ese filtro falló a ciegas: **ningún filtro pre-registrado las habría quitado sin ajustar a posteriori.**
Kalshi (total, 1.ª mitad, equipo) ya estaba probado en viento_props (no). **Polymarket** (17.008 mercados NFL cerrados, última OPERACIÓN real ≥30 min antes del saque, sin comisión; solo temporada 2026, varias líneas por partido, así que n está inflada y no hay ENTRENO/ELEGIR): «Menos» del total con viento ≥10 +12,0 % (n 508 líneas, z 1,86) frente a +3,6 % en todos; totales de equipo ≥10 +20,3 % (n 106); 1.ª mitad ≥10 −3,4 % (n 45); 1.ª mitad de equipo +10 % (n 36). Coherente con la regla, sin examen posible: vigilar en 2027.
**Veredicto**: la regla vigente no se toca (ninguna variante la mejora a ciegas). Lo único nuevo y robusto es el **momento**: con viento la línea cae ~1-2 pts
antes del cierre, así que apostar en cuanto la previsión a ≤2 días marque ≥10 es mejor que al final. Bet365: «Fútbol americano → Total de puntos → Menos».
## Rugby: búsqueda de líneas históricas de «Total de puntos» para la regla lluvia/viento → Menos (22/12/2026)
Scripts nuevos en `scripts/comite/viento_cfl_rugby/` (sondeo3.py ESPN, sondeo4.py Kalshi/Polymarket, sondeo5.py series de
totales de Kalshi; logs en la rama `viento-cfl-rugby-datos`). Objetivo: ≥150 partidos con línea de total para probar si las
casas ya descuentan el −6,2 pts de la lluvia ≥1 mm (n 850, z −12) y el −5 de viento ≥20 mph.

**Resultado: no hay ninguna línea de total de rugby (union ni league) en una fuente gratuita y permitida. No se pudo hacer
la prueba de mercado; 0 variantes probadas.**
- **Hugging Face** (API /api/datasets: rugby, nrl, odds, betting, bookmaker, sportsbook, over/under…): 61 datasets de
  «rugby» (reglas de touch rugby, visión, glosarios) y ~70 de cuotas (fútbol, NBA, NFL, NHL, MLB, tenis, UFC, esports);
  revisadas las fichas de los 12 multideporte: ninguno trae rugby.
- **GitHub** (~35 búsquedas de repos y de código, 15 repos clonados): todo lo que tiene totales de rugby/NRL es copia de
  AusSportsBetting (octonion/rugby `super_rugby.csv`, benlucas27/nrl-totals, stan522m, NixonS24, simpzboat, ConnorMcareavey)
  u OddsPortal (kieranbd `super_rugby_oddsportal.csv`, 1401RavenClaw) → prohibido. Lo demás: gmalbert/rugby (DraftKings
  vía odds-api-io, 14 filas, total vacío), iampreetdave/odds-api-data (NRL, 16 partidos de un solo día), lukepothier/bet
  (solo 1X2 de Super Rugby), Victory-Vision (scraping de Betclic/Zebet, Mundial 2023) → inservibles.
- **ESPN** (sondeo3: Super Rugby, Major League Rugby, test internacionales, Rugby Championship, Mundial, Challenge Cup,
  Currie Cup, NPC, Champions Cup, Lions y NRL; 2014-2026, 8 partidos por temporada, ~900 partidos): nunca hay `overUnder`
  con número ni total en el pickcenter. Solo Bet365 (2018-2024, irregular) con claves de total EN DIRECTO sin la línea;
  MLR y NRL sin ninguna cuota.
- **Kalshi** (sondeo4/5): 40 series de rugby, todas de ganador (Prem 20 partidos, Top 14 ~40, URC 32, Champions 12,
  Nations 6, NRL 0); entre las 427 series de totales deportivos no hay rugby, NRL ni AFL. **Polymarket**: sin O/U de rugby
  (sondeo2). Smarkets: solo ganador y hándicap.

**Alternativa estudiada y descartada** (sí hay mercado de ganador/hándicap): ¿comprime el mal tiempo el margen del
favorito? Con Elo por liga (7.487 partidos 2012-26 al aire libre): con lluvia ≥1 mm o viento ≥20 mph el favorito queda
−1,0 pts por debajo de lo esperado frente a +0,3 en seco (diferencia 1,3 pts, z ≈ 2,7); gana el 67,8 % frente al 69,2 %.
Son ~3 puntos de probabilidad en el hándicap, del orden de la comisión de Smarkets, y tampoco hay hándicaps históricos con
línea para probarlo → no merece la pena.

**Veredicto (sin cambios en el fondo)**: efecto físico grande y real, **ventaja NO demostrada** porque no existe la línea.
Como el usuario no anotará nada a mano, el registro deja de depender de Bet365: `registro.py` sigue cada 3 h y ahora además
detecta solo cualquier serie de TOTAL de rugby que abra Kalshi (y Smarkets, que ya se miraba) y guarda su libro; si
aparece, la prueba se hará con ese precio real. Hasta entonces el rugby **no se apuesta**. La regla de dinero sigue siendo
solo el viento NFL; lo más parecido con precio real automático ya está en papel (Kalshi total NFL con viento previsto ≥10
mph: +19,5 %, n 72, sin aprobar; y CFL Polymarket/Kalshi desde junio de 2027).

## Laboratorio en papel hacia delante (registro automático desde el 22/12/2026, scripts/comite/laboratorio_futuro/)

Para las ideas que no tienen historial gratis con cuotas (lluvia en rugby, viento/lluvia/frío/calor en fútbol, viento en NCAAF y tenis, etc.)
se registra hacia delante, solo en papel, cada hora: precio real de Smarkets (ganador/1X2, totales en todas las líneas, hándicap) a −24 h, −6 h y −1 h,
previsión de Open-Meteo en la sede en la misma foto y el resultado (liquidación de Smarkets y marcador de ESPN). Las hipótesis están en
`hipotesis.json` con fecha de registro y solo cuentan partidos posteriores. Regla de paso a dinero: n ≥ 60, ROI > 0 y z > 1,65 (CLV positivo de apoyo).
Ampliado el mismo día: fotos tempranas a −72 h y −48 h (hipótesis «apostar ya con la previsión de mal tiempo», medidas por CLV y ROI al precio temprano),
directo cada 12 min con el tiempo observado (el viento/lluvia arrecia o amaina frente a lo previsto → «Menos»/«Más» en juego) y carreras de caballos y galgos
(lluvia de las 72 h previas y lluvia aún por caer → favorito/segundo favorito al precio temprano). No hay datos abiertos y legales de preferencia de terreno por caballo.
Esta sección se actualiza sola una vez por semana cuando alguna hipótesis llega a n ≥ 60.

<!-- laboratorio-futuro:inicio -->
Actualizado automáticamente: 2026-12-28 (workflow laboratorio-futuro.yml; informe completo en la rama laboratorio-futuro-datos, informe.md).

Ninguna hipótesis pasa todavía (n ≥ 60, ROI > 0, z > 1,65). Mayor n hasta ahora: 204.

| hipótesis | n | ROI | z | CLV |
|---|---|---|---|---|
| FU-VIENTO-LLUVIA-U25 | 20 | +3.0 % | +0.1 | -5.2 % |
| FU-VIENTO-FUERTE-U25 | 38 | +1.3 % | +0.1 | -3.8 % |
| FU-VIENTO-EMPATE | 11 | +14.4 % | +0.2 | -6.8 % |
| FU-LLUVIA-1P-U15 | 19 | +4.3 % | +0.3 | -4.4 % |
| FU-CONTROL-INVERSO (control) | 20 | -16.6 % | -0.9 | -4.5 % |
| FU-CONTROL-CALMA (control) | 61 | -19.9 % | -1.6 | -7.2 % |
| ANT72-FU-VIENTO-LLUVIA-U25 | 14 | -35.3 % | -1.6 | -12.8 % |
| ANT48-FU-VIENTO-LLUVIA-U25 | 15 | -23.1 % | -0.9 | -9.5 % |
| ANT72-FU-CONTROL-CALMA (control) | 15 | +26.7 % | +1.1 | -11.1 % |
| DIR-FU-CONTROL-ESTABLE (control) | 133 | -3.6 % | -0.4 | — |
| CA-LLUVIA-PREVIA-FAVORITO | 102 | -35.0 % | -2.9 | -13.8 % |
| CA-LLUVIA-PREVIA-SEGUNDO | 103 | -34.4 % | -2.4 | -6.3 % |
| CA-LLUVIA-PENDIENTE-FAVORITO | 24 | -42.7 % | -2.0 | -19.4 % |
| CA-LLUVIA-PENDIENTE-SEGUNDO | 24 | -8.1 % | -0.2 | -16.1 % |
| CA-CONTROL-SECO-FAVORITO (control) | 150 | -32.0 % | -3.4 | -18.8 % |
| GA-LLUVIA-FAVORITO | 34 | -34.4 % | -2.1 | -7.5 % |
| GA-CONTROL-SECO-FAVORITO (control) | 204 | -26.3 % | -4.1 | -7.2 % |
<!-- laboratorio-futuro:fin -->
## Barrido del registro mundial: todo lo que quedaba «no probado» o «parcial» + ideas nuevas en EE. UU. (22/12/2026, scripts/comite/barrido_registro/)
Datos nuevos (workflow `barrido-registro.yml`, rama `barrido-registro-datos`): calidad del aire horaria de Open-Meteo (CAMS:
PM2,5, CO, ozono) en 45 estadios MLB ago-2022 → nov-2026; calendario NHL 2010-27 con hora de inicio (api-web, 23.474 partidos) y
goles de 21.057 partidos (situación de porteros y «empty-net»). El resto, con lo que ya había: SBR (NBA, NHL con puck line, MLB,
NCAAB, NFL 2.ª mitad), nflverse, ERA5 por hora del partido (nfl-viento-plus-datos), StatsAPI + ESPN/Bet365 (mlb-fisico-datos), ESPN
NCAAB con sede, Kalshi golf (cara a cara de 18 hoyos) y operaciones reales de Kalshi/Polymarket NHL. Protocolo de siempre: fases por
fecha 50/25/25, umbrales solo con ENTRENO+ELEGIR, aprueba si CIEGO ROI > 0, z > 1,65 (n ≥ 80) al precio real con margen o comisión.

| Prueba | Registro | Familias / variantes | Pasan ENTRENO+ELEGIR | Aprueban | Lo mejor a ciegas |
|---|---|---|---|---|---|
| Meta-regla: ¿va la línea de total por detrás del nivel goleador de la liga? (deriva de los últimos K partidos; sigue / contra) en NBA, NHL, MLB, NCAAB, NFL | #30, #32, #33, #43 | 10 / 90 | 0 | 0 | correlación señal–resultado ≤ 0,016 en las 5 ligas; «sigue» pierde −2 a −7 % |
| MLB 2023 (reloj, sin shift) y NFL 2024-26 (patada nueva): primeras semanas (descriptivo) | #30, #32 | — | — | — | MLB mar-abr 2023: Más 47,6 %, −8,7 %; NFL sem. 1-4 de 2024: Más 46,9 %. El mercado no fue por detrás |
| MLB contaminación (PM2,5, CO, ozono) a la hora del partido, estadios abiertos, cierre ESPN con cuota real 2022-26 (8.795 partidos) | #6 | 6 / 18 | 0 | 0 | CO ≥ p80 → Menos: ELEGIR +4,6 %, CIEGO +6,9 % (n 165, z 0,9) pero ENTRENO −1,8 %; «Más» con CO alto pierde en las 3 fases (−6/−14/−16 %) |
| NHL entrenadores que retiran antes al portero (tasa previa de goles con un portero fuera) → Más / favorito −1,5 / Menos | #35 | 3 / 9 | 0 | 0 | la tasa sí predice esos goles (r 0,07) pero no el total (r 0,01); favorito −1,5 −1 a −2 % a ciegas |
| NHL movimiento de la línea dentro del día (−6 h → −90 min), Kalshi + Polymarket 2024-27 (3.820 partidos) | #65 (llevada a la NHL) | 2 / 8 | 0 | 0 | «contra» |Δ| ≥ 2 c: +20,7 % (n 42); «sigue» pierde en todo (−12 % a ciegas) |
| Golf: ¿pesa demasiado el mercado la ronda anterior? Cara a cara de 18 hoyos de Kalshi R2-R4 2026 (926 con precio) | #54 | 4 / 16 | 0 | 0 | comprar al que viene peor que su nivel (≥1 golpe): +18,1 % (n 53, z 1,63) sin pasar ENTRENO/ELEGIR |
| NCAAB en estadio de la NFL (Final Four, regionales, torneos) y en el JMA/Carrier Dome de Syracuse → Menos | #12 | 3 / 6 | 0 | 0 | estadio NFL: total − línea −0,10 pts (n 131); Syracuse −0,58 (n 318). Sin efecto |
| **Nueva** NFL 2.ª mitad cuando el viento SUBE durante el partido (ERA5 horas 2-3 − horas 0-1) → Menos (línea SBR del descanso 2007-21) | — | 4 / 16 | 0 | 0 | Δ ≥ 3 mph: CIEGO +23,8 % (n 37, z 1,57), ENTRENO −0,4 %. Δ ≥ 5 mph: 9 de 10 Menos (−6,9 pts) en 15 años → <1 apuesta por temporada |
| **Nueva** NHL visitante del Oeste (≥2-3 husos) en partido temprano (≤13:30-15:00 local) → local / Menos | — | 2 / 8 | 0 | 0 | n 111-175 en 13 años; local gana 52,6 % con implícita 57,0 % (al revés de la idea) |
| **Nueva** MLB doble jornada (2.º partido: bullpens gastados) → Más / Menos | — | 2 / 7 | 0 | 0 | 2.º partido → Más: CIEGO +13,6 % (n 80, z 1,29), ENTRENO +1,9 %, ELEGIR +0,8 % |
| **Nueva** NHL y NBA vuelta de parón largo (los dos equipos ≥4/5/7 días) → Menos («óxido») / Más | — | 4 / 12 | 0 | 0 | el «óxido» no existe: con ≥5 días NBA +2,1 pts y NHL +0,4 goles sobre la línea, sin pasar fases |
| **Total** | | **40 / 190** | **0** (azar ≈ 1,5) | **0** (azar ≈ 0,08) | |

- **Trampa de método nueva (como el volumen en Polymarket):** la 1.ª pasada de la NHL dio una «aprobada» (entrenadores agresivos →
  favorito −1,5, ciego +7,1 %, z 2,07) con el favorito −1,5 dando **+5,3 % de base**. Era falsa: se cruzaba SBR con la NHL por fecha y
  marcador descartando marcadores repetidos el mismo día, y esos son sobre todo victorias por 1 gol (3-2, 2-1), justo las que hacen
  perder el −1,5. Cruzando por fecha y equipos la base vuelve a −4,1 % y no pasa nada. **Nunca cruzar por marcador quitando
  duplicados cuando la apuesta depende del marcador.**
- Ya probado antes y que no constaba en este fichero: NCAAF lluvia ≥0,5/1 mm, frío ≤5/0 °C y calor ≥30/33 °C → Menos (run 48241140357
  del 9/12): ninguna pasa ENTRENO+ELEGIR; nieve/césped helado en NCAAF: muy pocos partidos (y en la NFL la nieve ya dio «no» dos veces).

**Estado del registro mundial tras el barrido** (72 entradas): todas las «no probadas» y «parciales» con datos gratis y precio real ya
están resueltas. Quedan sin probar solo por falta de precio o de datos permitidos: #10 esquí alpino (dorsal + nieve blanda: sin cuotas),
#13 críquet con nubes (sin líneas de carreras), #14 F1 con lluvia (Polymarket sin carreras de F1), #44 victorias de temporada (solo
una temporada en Kalshi/Polymarket: 30 equipos, sin examen posible), #46 popularidad en Wikipedia en la WTA (prioridad C, la
réplica de 2023 la desmonta y solo hay cuotas de tenis 2025-26), #58 «momentum» en fútbol en directo (no hay tiros por minuto gratis).
#7 (contaminación en fútbol) y #31 (tiempo añadido) son de fútbol: se dejan al agente del tiempo en fútbol. #25, #53, #55, #59, #66-#69
son contexto o no aplicables a Bet365; #61 quedó cubierta por las 451 celdas de Polymarket (17/12) y #62 sigue en «vigila».

**Veredicto: 0 de 190 variantes aprueban (por azar se esperaban ~0,1). No hay ninguna regla nueva «igual o mejor que el viento NFL».**
No se monta registro en papel (nada aprueba) y la regla de dinero sigue siendo solo «NFL, viento previsto ≥10 mph al aire libre →
Menos del total» (Bet365: Fútbol americano → Total de puntos → Menos), ~60 apuestas por temporada (≈12 al mes de septiembre a enero).
Scripts: `datos.py`, `deriva_liga.py`, `mlb_aire.py`, `nhl_barrido.py`, `nhl_intradia.py`, `golf_forma.py`, `ncaab_estadios.py`,
`nfl_viento_sube.py`, `estructural_rapido.py`; salidas `salida_*.txt`.

## Fútbol y tenis: tiempo A LA HORA del partido + antelación (agente barrido-tiempo, 22/12/2026, scripts/comite/futbol_tiempo/)
Amplía el «Comité físico» del 9/12 (tiempo DIARIO por ciudad y cuota previa): ahora tiempo **horario** de la estación más cercana
(Meteostat, mediana 10 km; NASA POWER si no hay estación) en la ventana inicio → +2 h, **cuota de cierre** (Bet365 de cierre para
aprobar; Pinnacle sin margen para medir el efecto), las 22 divisiones europeas (1X2 + Más/Menos 2,5) y las 16 «new leagues»
(Escandinavia, Rusia, Polonia, Irlanda, MLS, Brasil, Argentina, México, China, Japón…; football-data solo trae 1X2). Sedes: ciudad
del estadio (`sedes.json`: listas del repo + geonames + `ciudades.py`; la API de Wikipedia y la geocodificación daban 429 en Actions).
Datos: workflow `futbol-tiempo`, rama `futbol-tiempo-datos` (`futbol_tiempo.csv.gz`, 156.903 partidos 2012-26, 67 % con hora real).
Fases: ENTRENO < 07/2019 · ELEGIR < 07/2022 · CIEGO desde 07/2022 (53 meses).

**1) Efecto físico frente al cierre sin margen (Europa, Menos 2,5 real − probabilidad justa):**
- Viento medio ≥30 km/h: **+1,5 / +1,5 / +2,0 pp** en ENTRENO/ELEGIR/CIEGO (n 3.927/1.758/1.555; total +1,6 pp, z 2,7). Es real y
  estable, pero más pequeño que el margen: Menos 2,5 a cierre de Bet365 −2,3 % (ELEGIR) y −1,3 % (CIEGO); a Pinnacle ≈0 %; a la
  mejor cuota del mercado +2,7 % (z ≈1). ≥40 km/h +2,3 pp (n 1.667). ~30 partidos al mes en Europa con ≥30 km/h.
- **Lluvia ≥5 mm en el partido → MÁS goles, no menos**: Menos −5,0 pp (n 1.030, z −3,3); por fases +1,0 / −7,2 / −6,5 pp (ENTRENO
  con n 219 y signo contrario). «Más 2,5» a cierre de Bet365: ELEGIR +7,5 % (n 229), **CIEGO +7,1 % (n 582, z 1,80)**, a la mejor
  cuota +11,5 % (z 2,8). **No aprueba**: falla ENTRENO (−10 %) y es lluvia OBSERVADA en el partido, no prevista. ~11 al mes con dato
  de lluvia (solo el 46 % de las estaciones lo da; con previsión serían más). Pista para vigilar, no para apostar.
- Nieve, frío ≤−3 °C, calor ≥27/30 °C, rachas: sin efecto distinguible (±1-2 pp, z <1,5). Empate: nada (lluvia ≥5 → −2,1 pp).

**2) Comité (411 variantes, 390 evaluables; 10 familias × 6 grupos × mercados Menos/Más 2,5, empate, favorito, no favorito):**
pasan ENTRENO+ELEGIR **1** (por azar ~10) — «calor ≥33 °C en BRA/MEX/USA/CHN/JPN/ARG → empate» —, que a ciegas da +4,7 % (n 100,
z 0,3): **aprueban 0** (por azar ~0,5). Mejores ciegos sin pasar fases: lluvia ≥5 → Más 2,5 (+7,1 %, z 1,8) y frío ≤0 °C en el norte
→ no favorito (+23,6 %, n 179, z 1,4): ruido esperable entre 390 variantes.

**3) Antelación (petición del usuario):** cuota PREVIA de Bet365 (la que football-data recoge 1-3 días antes) frente a su cierre,
Europa 2019-26 (48.202 partidos; fases propias ENTRENO < 07/2021 · ELEGIR < 07/2023 · CIEGO desde 07/2023, 41 meses). **Aviso:**
se usa el tiempo REAL de la hora del partido como sustituto de la previsión (cota optimista); la previsión archivada de Open-Meteo
no se pudo usar a esta escala (cupo diario). Movimiento apertura → cierre de la cuota del Menos 2,5: −0,05 % en todos, −0,38 % con
viento ≥25, −0,75 % con nieve, −3,5 % con ≤−3 °C (n 129); con lluvia ≥5 la del Más baja un 0,45 %. Es decir, **el mercado casi no
se mueve con el tiempo** (al revés que en la NFL, donde la línea cae 1-2 puntos): no hay hueco de «apostar pronto». CLV medio de
las variantes en el CIEGO: +0,5 % (Menos), +0,2 % (empate), −0,8 % (no favorito). 134 variantes (116 evaluables): **pasan
ENTRENO+ELEGIR 0 (azar ~3), aprueban 0.** Lo mejor a ciegas vuelve a ser «lluvia → Más 2,5 a la apertura» (+5,5 % n 1.454 z 2,2;
primeras divisiones ≥5 mm +14 % n 207 z 2,2), que en ENTRENO/ELEGIR no pasa.

**4) Tenis:** www.tennis-data.co.uk responde **403** también desde este contenedor (22/12); no se ha forzado ni se han usado copias.
Lo único legal sigue siendo biblioteca_datos/tenis (dic-2024…nov-2026, ya probado con viento horario el 15/12: 0 aprueban). Sin
cuotas de total de juegos ni de breaks, el viento en tenis no se puede probar contra precio. Sin cambios.

**Veredicto: 0 aprobadas (fútbol 411 + antelación 134 variantes; tenis sin datos nuevos). El tiempo en el fútbol sí mueve los
goles (viento fuerte: +1,5-2 pp de Menos; lluvia fuerte: MÁS goles), pero el viento ya está casi entero en el cierre y la lluvia no
supera el examen.** No se monta registro en papel (nada aprueba limpio); «lluvia → Más 2,5» queda anotado como pista en la app.
Mercado Bet365 que habría sido: Fútbol → «Goles: más/menos» → Más de 2,5 (lluvia) / Menos de 2,5 (viento ≥30 km/h).
Scripts: `datos.py`, `ciudades.py`, `sedes_local.py`, `sedes.json`, `analisis.py`; salidas `salida.txt`, `variantes.csv`, `variantes_antelacion.csv`.

## Aire libre sin estudiar: motor, cricket (lluvia y swing), ciclismo y otros (22/12/2026, scripts/comite/aire_libre/)
Datos (workflow `aire-libre.yml`, rama de datos `aire-libre-datos`): calendario de Jolpica (sucesor de Ergast) y resultados
1999-2025 del conjunto 3amthoughts de la release (2026 de Jolpica); ERA5 horario de Open-Meteo en cada circuito a la hora de la
carrera (526 GP 2000-26) y previsión de 1 a 5 días antes (previous-runs, 71 GP 2024-26); cricsheet (23.541 partidos 2002-26,
todos los formatos) con NASA POWER diario en la sede (22.098 con tiempo) y previsión de 1 y 3 días antes para 300 partidos
2025-26 con mercado; **Polymarket**: catálogo de la release `poly-operaciones` → 8.777 mercados elegidos (F1, NASCAR, MotoGP,
IndyCar; cricket ganador, «Completed match?», empate en Test, «match to go till») con **todas sus operaciones reales** (data-api
v2); **Kalshi**: sondeo de todas las series deportivas por palabra clave y operaciones de las de motor y cricket. Coste en
Polymarket: p + 0,01 + 0,05·p(1−p). Open-Meteo limita mucho a los runners de Actions (≈10 llamadas/min): por eso solo hay
previsión de 300 partidos de cricket.
**Recuento: 74 variantes con precio (48 cricket ENTRENO/ELEGIR/CIEGO, 6 «Completed match», 20 F1 descriptivas) · pasan
ENTRENO+ELEGIR 0 · aprueban 0 (por azar ≈ 0,0-0,2). Nada pasa a dinero.**

**1) Motor (F1).** Efecto físico (salida_motor.txt): con lluvia ≥1 mm entre −1 h y +2 h del inicio (63 de 526 GP, ~2,5 al
año) gana el de la pole el 43 % frente al 53 % en seco (n 353); ganador desde ≥4.º 17 % frente a 12 %; podio desde fuera del
top 3 1,21 frente a 1,03 por carrera; abandonos 5,0 frente a 4,7. Real pero pequeño y menguante (2014-26: pole 48 % frente a 53 %).
Con precio: Polymarket tiene 40 GP de ganador (2024-07…2026-12, favorito a 0,50 gana 20/40: bien calibrado) y 23 de podio;
**solo 8 GP con lluvia prevista** (d−1 ≥0,5 mm). «No» al favorito +4 % (n 8), antelación −72 h +47 % (n 6), directo tras empezar a
llover −2 % (n 8): n ridícula, ninguna partición posible. Kalshi tiene F1 desde 2025 (KXF1RACEPODIUM 45 GP, vuelta rápida 23,
retraso/bandera roja), MotoGP (KXMOTOGPRACE, 19 carreras 2026), IndyCar (pole y top 5, 3-5 eventos); Polymarket NASCAR 48
ganadores 2025-26, MotoGP 11, IndyCar ~20. En NASCAR no se corre con lluvia en óvalo (se aplaza). **Veredicto: no (sin muestra).
Papel:** `F1_LLUVIA` — si la previsión del día anterior (Open-Meteo, hora a hora en el circuito) suma ≥1 mm entre −1 h y +2 h
de la salida, «No» al favorito del ganador (o «Sí» a los 2.º-4.º favoritos a 0,05-0,35) a −2 h; Bet365 «Fórmula 1 → Ganador de
la carrera» (no favorito) o lay del favorito en Betfair Exchange. Unas 3-4 carreras al año (≈0,3 al mes): aunque funcionara, no
da volumen.

**2) Cricket.** Efecto físico de la lluvia (salida_cricket_fisico.txt), enorme: en overs limitados, lluvia del día <0,5 mm →
sin resultado 0,4 % y D/L 1,3 % (n 11.830); 2-5 mm → 5,3 % y 13 %; 5-10 → 10,3 % y 13,6 %; ≥10 → 14-16 % y 13-17 %. Test: lluvia
acumulada <2 mm → empate 16 % (n 359); 10-20 → 24 %; ≥20 → 30 %. Primera clase (MDM): 27 % → 58-62 %. (Cricsheet no incluye los
suspendidos sin lanzar una bola: las tasas reales de «sin resultado» son mayores.)
Swing (nubes/humedad → wickets del powerplay de la 1.ª entrada, frente a la media de formato y año): T20 +0,014 wickets por
10 pp de nubes (z 4,2), ODI +0,012 (z 2,2), Test +0,018 (z 1,8); cielo cubierto frente a despejado ≈ +0,1 wickets y ~0 carreras.
**Real pero diminuto**: no cubre ningún margen. Descartado.
Con precio (Polymarket, operaciones reales; salida_cricket_mercado.txt y salida_cricket_completo.txt):
- «Completed match?» (1.416 mercados 2025-26, liquida «No» el 6,9 %, sobre todo partidos sin operaciones previas): con precio
  real antes del inicio el «No» cuesta 0,037 y sale el 1,6 % (n 496) → **comprar «No» pierde −70 % (z −5,0)**; el mercado
  sobrevalora la suspensión. Con lluvia prevista solo hay 1 caso con forecast. Ojo, trampa evitada: emparejar con cricsheet
  descarta los suspendidos sin bola y hunde el «No» a 0 (sesgo de selección); ese contraste se hizo sin cricsheet.
- Empate en Test con lluvia prevista: 44 mercados en total; ≥0,5 mm d−1 ENTRENO +66 % (n 11), ELEGIR vacío, CIEGO −100 % (n 3).
- Ganador (2-way; si no hay resultado Polymarket paga 0,5 a cada lado): «No» al favorito con lluvia prevista d−1 ≥0,5 mm en la
  ventana del partido → ENTRENO +36 % (n 12), ELEGIR n 1, CIEGO +25 % (n 42, z 1,12); en total n 55, ≈ +26 %. Antelación −72 h
  n 4; directo tras empezar a llover −37 % (n 13). **No pasa** (ELEGIR vacío por falta de previsiones). A posteriori, con la lluvia
  OBSERVADA el precio del no favorito apenas cambia (0,32-0,34 en todos los tramos de lluvia): el mercado no parece mirar el tiempo.
**Veredicto cricket: no aprobada; papel** (la pista más prometedora de este bloque):
  `CRICKET_LLUVIA_NOFAV` — T20/ODI con mercado en Polymarket o Kalshi (KXT20MATCH: 2.295 partidos y 1.000 M$ de volumen;
  KXODIMATCH 391; Kalshi liquida «sin resultado» como escalar, 52 de 878 en ODI): si la previsión de Open-Meteo del día anterior
  en la sede suma ≥0,5 mm entre el inicio y +4 h (T20) / +8 h (ODI), comprar al no favorito (precio <0,50) a −2 h. Volumen
  estimado ≈15 al mes (55 señales en 300 partidos con previsión; ~1.500 partidos con mercado en 18 meses). Pasar a dinero solo con
  ≥100 señales liquidadas y ROI > 0 al ask real. **En Bet365 y Betfair la apuesta «Ganador del partido» se ANULA si no hay
  resultado**, así que allí desaparece la mitad del mecanismo (queda solo el efecto D/L, sin demostrar): no trasladar a Bet365
  sin papel propio.
  `CRICKET_TEST_EMPATE` — Test con previsión acumulada ≥10 mm en los días de juego → «Empate» (Bet365 «Resultado del partido –
  Empate»; Betfair «Match Odds – The Draw»). Física clara (16 % → 24-30 %), precio sin muestra (44 mercados). ≈1 al mes.

**3) Ciclismo (abanicos).** Kalshi `KXCYCLINGSTAGE`: 7.728 mercados pero solo 42 etapas (Tour y Vuelta 2026), 22.789
operaciones; la API no da la llegada ni el recorrido (títulos «Stage N – Tour de France»), y Polymarket solo tiene ganador final y
top 5. Sin histórico ni geografía no hay prueba posible. **Papel:** `CICLISMO_ABANICO` — etapa llana (perfil del organizador)
con previsión de rachas ≥40 km/h y viento lateral (≥45° respecto a la dirección de los últimos 50 km) → «No» al sprinter
favorito de «Ganador de la etapa» (Bet365 «Ciclismo → Ganador de etapa»); requiere anotar a mano recorrido y perfil.

**4) Resto (una línea cada uno).** Vela: 2 futuros de SailGP en Polymarket, nada en Kalshi → sin precio. Remo: 0. Vóley playa:
3 futuros (Mundial/JJ. OO.) → sin precio de partido. Atletismo: solo pruebas olímpicas de 2024 y 13 maratones → sin muestra.
Esquí alpino: 1 mercado olímpico (Polymarket) y combinada nórdica olímpica en Kalshi (9 eventos, cerrados) → sin precio de Copa
del Mundo. Surf: Kalshi 7 competiciones → sin muestra. **Waterpolo: ningún mercado en Polymarket ni en Kalshi → descartado.**
Caballos: ya probado (no se repite).

**Lectura honesta**: los efectos físicos existen (lluvia en cricket muy grande; lluvia en F1 moderada; swing mínimo), pero en
ningún deporte de este bloque hay precio histórico suficiente para demostrar que el mercado no los descuenta. La regla de dinero
sigue siendo solo el viento NFL. Mercados de Bet365 equivalentes: Fórmula 1 «Ganador de la carrera»; Críquet «Ganador del
partido» y, en Test, «Resultado del partido – Empate»; Ciclismo «Ganador de etapa».

## Viento NFL: sencillas frente a dobles (22/12/2026, scripts/comite/nfl/dobles_viento.py)
1.328 picks 2006-2026 (viento medido ≥10 mph, línea de cierre), dobles = todas las parejas del mismo día, mismo dinero total por día.
- Sencillas a 1,87: +3,3 % (bache 36 importes). Sencillas a 1,95 netos: +7,7 % (bache 27). Dobles a 1,87: +4,2 % (bache 70).
- Por periodos, dobles a 1,87: 2006-15 −3,3 %; 2016-20 +10,7 %; 2021-26 +15,5 %. Las parejas aciertan lo que daría la independencia (30,5 % frente a 30,6 %).
- Sencillas completas a 1,95 más un 25 % extra en dobles: beneficio +102 → +114 importes, bache 27 → 40; el crecimiento de la banca apenas cambia.
- Decisión: la base son las sencillas en Betfair; las dobles van como extra opcional del 25 % (radar-betfair/src/dobles-viento.mjs).
- Ojo: 1,95 netos en Betfair es un supuesto, no un histórico de precios reales de Betfair.

## NFL viento fino: eje completo, patadas y estilo, sol, niebla, combinados, calma en estadios ventosos y previsión (22/12/2026, scripts/comite/nfl_viento_fino/)
Datos: nflverse games.csv (cierre y cuota real) + play-by-play 2006-26 (resumen_pbp.py: puntos por mitad, FG/XP por distancia, pases y carreras por equipo), ERA5 y previsiones de `nfl-viento-plus-datos`, eje OSM de 4 estadios más (BUF 122°, PIT 155° —descartado, el centro queda a >150 m—, TAM 180°, LAX97) → 21 estadios, 3.392 partidos con eje; METAR/ASOS del aeropuerto más cercano (Iowa Environmental Mesonet, 3.931 partidos: visibilidad, niebla FG/BR, techo, nubes) en la rama `nfl-viento-fino-datos` (workflow `nfl-viento-fino`). Open-Meteo no respondió desde GitHub Actions el 22/12 (nubes ERA5 y visibilidad prevista: sin datos; se sustituyeron por METAR). Fases ENTRENO 2006-15 · ELEGIR 2016-20 · CIEGO 2021-26, cuota fija 1,87 (y 1,95 / real). Salida: `salida.txt`.
**12 familias, 53 variantes · pasan ENTRENO+ELEGIR 4 (azar ~0,5) · aprueban 1 (azar ~0,02), con mancha (ver 2).**
1) **Orientación**: con el eje de 21 estadios se repite lo de viento plus: el viento cruzado ≥10 baja el total algo más (−1,7 pts) que el que va por el eje (−1,0); el % de FG 50+ baja más con viento cruzado (54 % vs 62 % por el eje, 65 % en calma). Ninguna variante mejora la regla a ciegas («ángulo ≥45°»: ciego −3,6 pp). **No.**
2) **Patadas y estilo**: con viento baja el % de FG (86 % → 82 %), los intentos de 50+ (0,61 → 0,37 por partido con 20+ mph), los TD (5,1 → 4,6) y suben los despejes; el XP apenas cambia (96 → 95 %). El efecto NO se concentra en la 1.ª parte (frente a la calma: ENTRENO 1.ª 0,0 / 2.ª −1,6; ELEGIR −2,4 / −0,7; CIEGO −1,0 / −2,2): **el «Menos» de la 1.ª mitad no es mejor mercado** (y no hay precios históricos de 1.ª mitad). Lo que sí sale: los equipos de mucho pase pierden más puntos con viento (puntos − total implícito: −2,3 en el tercio más pasador frente a −0,5 en el más corredor). Con precio (total del partido): dentro de la regla ≥10, **«pase medio de los dos equipos ≥ media de la liga de esa temporada»** (últimos 16 partidos, solo información previa): ENTRENO +3,4 % vs −5,4 % del resto, ELEGIR +12,5 % vs +1,5 %, **CIEGO +23,0 % (n 149, z 3,15; 1,95: +28,3 %; real +26,5 %) vs +3,8 % (n 191)**, diferencia +19,2 pp (z 1,93); mejor que el resto en 5 de 6 temporadas del ciego (2026 no); con ERA5 como señal igual (+26,9 % vs +2,7 %); en calma no hay diferencia (el filtro no es «Menos» en general). ~25 apuestas por temporada (≈5 al mes de septiembre a enero). **Mancha**: esta familia (pase RELATIVO) se definió después de ver que la versión en valor absoluto (que sufría la deriva del pase con los años) daba bien en el ciego; ENTRENO y ELEGIR pasan justo (z 1,20 y 1,01). Por eso: aprobada como **subida de importe moderada (×1,5) o papel**, no como regla nueva. Patadas largas (relativas o absolutas): no. Volumen 7-9,9 mph con equipos pasadores: no. Total por EQUIPO pasador con viento (sin precio real: línea = implícita redondeada, cuota supuesta 1,87): CIEGO +7,7 % (n 251, z 1,43) — no mejor que el total del partido.
3) **Sol y niebla**: sol bajo (<15°) alineado con el eje y cielo despejado ≥40 min: solo 34 partidos en 21 años (−1,4 pts, Menos 62 %), 3 en el ciego: no apostable. Niebla/neblina, visibilidad <3 mi, techo <1.500 ft (METAR) sin viento → Menos: ninguna pasa (niebla ciego −10 %); dentro de la regla tampoco mejoran. **No.**
4) **Combinados**: viento ≥15 y ≤0 °C (ciego +19 %, n 11), ≥15 y ≤5 °C (ciego +38 %, n 23; falla ELEGIR), ≤0 °C con lluvia/nieve, ≥15 con lluvia/nieve; fuera de la regla 7-9,9 con frío: ninguna pasa (n pequeñas).
5) **Calma en estadios ventosos → Más** (CHI, BUF, CLE, NE, NYJ/NYG; viento <4-6, seco, templado): la línea en calma es igual que en el resto (44,5 vs 44,3: el mercado no descuenta viento «por costumbre»); ninguna pasa (ciego −5 % a +4 %).
6) **Previsión vs viento medido** (2022-26, mismos partidos): previsión archivada a la hora del saque ≥10 +15,3 % (n 206) frente a medido +8,6 % (n 217) y ERA5 real +12,5 %; en 2024-26 la previsión de −1/−2 días da lo mismo que la del día (+4-6 %). La regla usa ya la previsión: bien; no hace falta esperar al viento real.
**Propuesta (sin aplicar)** en radar-betfair/src/nfl-viento.mjs: calcular para cada equipo la cuota de pase de sus últimos 16 partidos con `stats_team_week_<temporada>.csv` de nflverse ((attempts + sacks_suffered) / (attempts + sacks_suffered + carries)) y la media de la liga; si la media de los dos equipos ≥ la de la liga, `importe: stakeValor('NFL_VIENTO', 0, 1.91) * 1.5` y añadir «(equipos pasadores)» al texto; si no, igual que ahora. Alternativa prudente: solo anotarlo en el pick y medirlo en papel 1 temporada. Sin hipótesis nuevas en el laboratorio: sus variables (tiempo, liga) no pueden expresar el estilo de los equipos ni el total por equipo.

## Viento NFL: más aciertos y más días en verde (23/12/2026, scripts/comite/nfl_viento_fino/opcion_segura.py)
1.328 partidos 2006-26 con viento medido ≥10 mph. No hay cuotas históricas de líneas alternativas: son **estimadas** con la distribución de los partidos sin viento y un margen del 4,5 %.

| Apuesta | Cuota est. | Acierto | ROI | Días verdes | €/temporada a 100 € |
|---|---|---|---|---|---|
| Menos (línea) | 1,91 | 55,3 % | +5,7 % (z 2,20) | 49 % | +361 |
| Menos línea+3 | 1,62 | 64,4 % | +3,9 % (z 1,85) | 58 % | +247 |
| Menos línea+5 | 1,46 | 70,0 % | +2,5 % | 60 % | +156 |
| Menos línea+7 | 1,35 | 74,4 % | +0,8 % | 65 % | +51 |
| Menos línea+10 | 1,24 | 80,2 % | −0,7 % | 64 % | −44 |

Subir el acierto cuesta dinero. +3 es el último punto con ganancia clara (2021-26: +10,0 %, z 2,30) y se ofrece en el aviso como opción, a cuota ≥ 1,60. El aviso pasa de 30 a 50 h antes.

## Pago anticipado con la comisión de Betfair (23/12/2026, scripts/comite/pago_anticipado/comision_betfair.py)
El estudio del 10/12 usaba un 2 % de comisión y ponía el lay al precio de la foto. Rehecho con 5 % y un salto de cuota peor (jul-2024 a nov-2026, cierre de B365 y Betfair). La frecuencia de «2 arriba y no gana» sale solo de 2005 a mayo de 2024.

| Comisión y lay | Regla | n/mes | ROI real | EV teórico | €/mes a 100 €: real / teórico |
|---|---|---|---|---|---|
| 2 %, precio de la foto | pérdida ≤2 % (la del 10/12) | 55 | +5,2 % | +3,4 % | +287 / +185 |
| 5 %, precio de la foto | EV ≥1 % | 38 | +3,8 % (z 2,0) | +3,0 % | +143 / +115 |
| 5 %, un salto peor | EV ≥1 % | 18 | +4,5 % (z 1,6) | +3,0 % | +80 / +53 |

Las reglas «EV» excluyen pérdidas cualificantes por encima de +1 % (casi siempre cuotas desfasadas). El ROI real supera al teórico porque la promoción saltó más de lo esperado: la referencia es el teórico.
Defecto del registro en papel: compara el lay de ahora con cuotas B365 de football-data (mediana 24 h de antigüedad, hasta 49 h); 32 de 66 fotos candidatas tienen ganancia segura, señal de cuota desfasada. Antes de abrir resultados se fija el corte adicional: cuota B365 de <24 h, comisión 5 %, pérdida cualificante ≤ +1 % y EV ≥ 1 %.

## Examen en papel de «menos goles» en directo: SUSPENDE (23/12/2026)
La regla pedía ≥100 picks con ROI > 0 a la cuota mínima. Con 1.448 liquidados (10-23/12): acierto 58,6 % frente al 62,9 % del modelo (z −3,39), **ROI −4,0 %** (z −1,89).
LAB_SIN_GOLES −4,8 % (n 949); LAB_HT_SIN_GOL −2,6 % (n 499). Es a la cuota mínima, que muchas veces ni se paga. No pasa a dinero.

## Modelo conjunto: qué hace falta para 1.000 €/mes (23/12/2026, scripts/comite/modelo_conjunto/modelo.py)
Simulación de 20.000 años con ventaja incierta en cada pieza (salida en salida.txt).

| Cartera | €/mes a 100 € | Importe para 1.000 €/mes | Peor bache (1 de cada 10 años) con ese importe | Años en verde |
|---|---|---|---|---|
| Viento + pago anticipado | +59 | 1.691 € | 16.600 € | 78 % |
| Más NCAAB femenino, hockey y NRL/AFL, si aprueban | +117 | 854 € | 13.900 € | 80 % |

El pago anticipado está pendiente de examen y las otras tres pistas no han aprobado: sus ventajas entran encogidas.

## Directo «Más de 2,5 en la 1.ª parte» a precios reales (23/12/2026, scripts/comite/directo_precio_real/p1t.py)
Los 1.270 €/mes de la app (100 € fijos, ago-2025 a nov-2026) salían de liquidar todos los avisos a la **cuota mínima**, no a un precio observado. Con compras reales de Polymarket en ese estado (2 goles, min 22-26, último gol hace ≥5 min):

| Apuesta | n | Cuota media | Acierto | ROI |
|---|---|---|---|---|
| Más, a cualquier precio | 234 | 1,73 | 55,1 % | −6,6 % (z −1,1) |
| Más, solo si paga ≥ 1,95 | 91 | 2,24 | 45,1 % | −2,8 % |
| Más, solo si paga ≥ 2,05 | 60 | 2,38 | 45,0 % | +2,9 % (z 0,2) |
| Más, solo si paga ≥ 2,15 | 42 | 2,51 | 45,2 % | +8,6 % (z 0,5) |
| Menos (lado contrario) | 256 | 2,21 | 45,3 % | −10,6 % (z −1,7) |

Smarkets en nuestros avisos: Más +1,0 % (n 41), Menos −13,9 % (n 36). El mercado paga lo justo o menos en los dos lados. La cuota de entrada se alcanzó en 8 de 42 avisos. La app ya no suma el directo en sus previsiones.

## Pago anticipado, partido a partido: APRUEBA el histórico (23/12/2026, scripts/comite/pago_anticipado/partido_a_partido.py)
Hasta ahora la probabilidad de «va 2 arriba y no gana» era una por banda de cuota. Ahora sale de los goles esperados del partido (1X2 y más/menos 2,5) y una logística entrenada solo hasta mayo de 2024.
Examen jul-2024 a dic-2026, 34.320 apuestas posibles: predice mejor que la banda (z +3,21). Octavo más alto: modelo 2,60 %, real 2,63 %, banda 1,69 %.

| Regla (comisión 5 %, un salto peor, EV ≥ 1 %, pérdida ≤ +1 %) | n/mes | EV teórico | ROI real | €/mes a 100 €: teórico / real |
|---|---|---|---|---|
| Por banda | 18 | +3,0 % | +4,5 % (z 1,6) | 53 / 79 |
| **Partido a partido** | **35** | **+3,3 %** | **+5,9 % (z 2,5)** | **116 / 206** |
| Partido a partido con comisión del 2 % | 84 | +3,2 % | +3,8 % (z 2,9) | 272 / 322 |

- Solo primeras y segundas divisiones (16 ligas): 26 al mes, EV +3,2 %, real +6,8 % (z 2,3). Positiva en 8 de 10 trimestres y 13 de 20 ligas.
- Riesgo a 100 €: pierde unos 7 € en casi todas y gana unos 460 € en 1 de cada 40. Meses en verde 50 %; 1 de cada 10 meses pierde ≥ 282 €; años en verde 81 %.
- Cerrar en Betfair al ponerse 2 arriba (supuesto: se deja un 15 %): meses en verde 62 %, años 92 %, pero la mitad de ganancia. Coste del cierre sin medir.
- Dinero retenido en Betfair por día: mediana 861 €, 1 de cada 10 días ≥ 2.986 €.
- Reservas: cuotas de cierre de las dos casas, no tomadas a la vez; el periodo ya se había usado con la regla por banda; no se sabe en qué ligas da bet365.es la oferta; la casa puede limitar la cuenta.

En papel desde hoy como 2.ª regla (`cand2` en partidos.json; no toca la 1.ª). Informe con ≥ 150 liquidadas. La calculadora de la app usa este modelo.

## Corrección del coste y dos momentos (23/12/2026, pago_anticipado/{dos_equipos,dos_momentos,dos_momentos_dudas,coste_real}.py)
**Fallo propio.** Las cuotas de Betfair del histórico son el precio **a favor** (la suma de 1/cuota da 1,019 días antes y 1,007 al cierre). En contra cuesta más. Los 116 €/mes de la sección anterior, con un solo salto, quedan en **79**.
Con la horquilla deducida de cada partido (comisión 5 %, 100 € por apuesta):

| Cuándo se mira | n/mes | EV | real | z | €/mes: esperado / habría dado |
|---|---|---|---|---|---|
| Cierre | 25 | +3,2 % | +5,1 % | 1,78 | 79 / 128 |
| Días antes | 19 | +3,2 % | +4,9 % | 1,27 | 62 / 95 |
| **Las dos, la primera que cumpla** | **40** | **+3,1 %** | **+5,6 %** | **2,25** | **125 / 225** |
| Las dos, pidiendo a mitad de horquilla (si lo aceptan) | 83 | +3,3 % | +6,6 % | 3,86 | 274 / 550 |
| Las dos, comisión 2 % | 100 | +3,0 % | +5,4 % | 3,87 | 305 / 538 |

«Días antes» sola no llega al listón (z 1,27); la unión sí, pero se eligió después de ver el fallo, así que decide el papel. Pedir a mitad supone que siempre lo aceptan y no se ha comprobado.
Dinero: cada apuesta de 100 € retiene unos 485 €. Esperado con saldo total de 1.000 / 3.000 / 5.000 €: 47 / 88 / 107 €/mes (5 %) y 71 / 147 / 197 €/mes (2 %).
Más ganancia donde Bet365 es la que más paga (+8,1 %) que donde no (+2,5 %, z 1,65): parte puede venir de cuotas atrasadas que ya no estén.
Apostar a los dos equipos en Bet365 y al empate: 103 apuestas, +4,2 % (z 1,52). No aprueba.
El registro en papel mira ahora hasta 100 h antes y hace foto cuando football-data cambia sus cuotas; solo cuenta para la 2.ª regla.

## Pago anticipado SIN cubrir (23/12/2026, pago_anticipado/{sin_cubrir,sin_cubrir_dudas,sin_cubrir_extra,combinada,examen_sin_cubrir}.py)
Si la cuota de Bet365 ya es casi la justa, la oferta la hace ganadora sin pagar comisión ni horquilla ni retener saldo en Betfair. EV = cuota·(justa + promo) − 1 ≥ 1 %, cuota ≤ 12 (elegida entre 15 variantes).

| Periodo | n | EV al coger | EV con la justa del cierre | real | z real |
|---|---|---|---|---|---|
| Entreno 2012-19 | 33.991 | +4,3 % | +3,95 % | +4,15 % | 4,68 |
| Elegir 2019-24 | 18.752 | +4,3 % | +3,45 % | +3,31 % | 2,65 |
| Examen jul-2024 a hoy, dato limpio | 5.259 | +3,7 % | +2,44 % (z 16,9) | +3,72 % | 1,55 |

**El examen, tal como se escribió, NO aprobó**: +1,1 % (z 0,51), con precios de Betfair sin dinero detrás (EV medio de +22 %). La limpieza (1/cuota suma 0,995-1,03) se fijó después y sin mirar ganancias, pero es una segunda mirada. La ganancia real sigue sin llegar a z 1,65.
A favor: el EV al cierre es positivo los 15 años; la oferta saltó 2,40 % (previsto 2,11 %). El z del EV al cierre supone que la promo está bien estimada y no agrupa por día.
Tendencia a la baja: del 3,8-4,3 % en 2013-2020 al 2,2-2,7 % en 2024-2026. El 40 % de las tempranas sigue cumpliendo al cierre.

**Con el mismo saldo** (jul-2024 a hoy, comisión 5 %, €/mes esperados; entre paréntesis, lo que habría dado):

| Saldo | Solo cubrir | Solo sin cubrir (1/4 Kelly) | Combinada | Combinada, máx. 5 sin cubrir al día |
|---|---|---|---|---|
| 1.000 € | 47 (77) | 40 (44) | 52 (91) | 48 (68) |
| 3.000 € | 88 (216) | 125 (130) | 128 (184) | 107 (130) |
| 5.000 € | 107 (243) | 204 (203) | 184 (263) | 146 (170) |
| 10.000 € | 123 (239) | 377 (355) | 298 (420) | 205 (213) |

Combinada: unas 270 apuestas al mes, 46-54 % de meses verdes, peor racha de −970 € con 3.000 € y −1.508 € con 5.000 €. Riesgo de límites en Bet365 mayor que cubriendo: son muchas apuestas a buen precio.
Papel: 3.ª regla (`cand3`) desde hoy, sin avisos. Examen fijado: n ≥ 150, EV al cierre ≥ +1 % con z > 1,65 agrupada por día, y sin alarma en la ganancia real.

## Pago anticipado sin cubrir en 15 ligas de fuera (23/12/2026, pago_anticipado/{ligas_mundo,ligas_mundo_oferta}.py)
Argentina, Austria, Brasil, China, Dinamarca, EE. UU., Finlandia, Irlanda, Japón, México, Noruega, Polonia, Rumanía, Suecia y Suiza. Misma regla congelada, solo cuota de cierre, desde ago-2025. La promo sale del 1X2 (no hay cuota de goles), con un modelo entrenado solo en Europa.
- Oferta: listón fijado antes de ver los goles (real/previsto ≥ 0,85 y cota baja ≥ 0,75). Con 44.802 partidos desde 2012: 1,66 % real y 1,72 % previsto, **0,97 (cota baja 0,93): se mantiene**.
- Por liga hay diferencias: salta más en EE. UU. (2,35 frente a 1,93) y China; menos en Brasil (1,15 frente a 1,53), Argentina e Irlanda. No se quitan ligas a posteriori. Finlandia y Polonia no están en ESPN: sin comprobar.
- Elegidas: 1.749 (108 al mes), EV al cierre +4,0 %. Con goles conocidos (1.499): real +2,3 % (z 0,48), compatible con lo esperado pero sin demostrar.
- Cartera combinada, €/mes esperados con y sin ellas (`salida/combinada_mundo.txt`): 1.000 € 52→60, 3.000 € 128→158, 5.000 € 183→235, 10.000 € 294→398.
Límites: el EV de estas ligas se mide con la misma cuota de Betfair que las elige, así que no es una comprobación independiente. Falta saber si Bet365 España ofrece ahí la promo.
Papel: `cand4`, examen el 06/04/2027 con el mismo criterio que la 3.ª regla.

## Comisión del 2 %, combinadas aumentadas y NFL a 17 puntos (24/12/2026, pago_anticipado/)
**Comisión.** La ayuda de Betfair (support.betfair.com/es, respuesta 3214, y betfair.es/es/conocenos) da una tasa base del 2 % a residentes en España; otras webs dicen 5 %. Leído en resúmenes de búsqueda, sin comprobar en la cuenta. Hasta hoy se calculaba con el 5 %.
Cartera combinada, €/mes esperados jul-2024 a hoy, 5 % → 2 %: 1.000 € 52→66, 3.000 € 128→159, 5.000 € 184→227, 10.000 € 298→351. Con las 15 ligas (desde ago-2025): 60→77, 158→199, 235→293, 398→483. En esos 16 meses lo real queda por debajo de lo esperado (3.000 €: +76). Papel: `cand5` = 2.ª regla con el 2 %, examen aparte.

**Combinadas aumentadas** (combinadas_bono.py, combinadas_dinero.py, sistema_bono.py, sistema_dudas.py). Tabla de guías y bet365 Alemania: 2,5 % dobles, 5 % triples, 7,5 % cuádruples, 10 % quíntuples… 100 % con 20. No se paga si solo gana por el pago anticipado. En España, sin confirmar la tabla.
- Dobles con EV ≥ 0: esperado al cierre +9,9 / +8,1 / +5,6 %; real +8,0 / +10,0 / +15,8 % (z 2,63 / 2,59 / 2,23). Pasan el examen fijado antes de mirar.
- Pero con el mismo riesgo rinden menos que las sencillas (49 frente a 61 €/mes con 3.000 €): una doble repite el riesgo de las sencillas y solo añade el bono.
- Añadir un sistema (N 14, EV ≥ 0, cuota ≤ 2): primera pasada 44→56 €/mes, justo por encima del listón (+11 %). Repetido con más simulaciones: 40→49, mejora por riesgo del 7-9 %, y 3-4 % con las 15 ligas. **No llega al listón del 10 %**: no se suma a ninguna cifra.

**NFL, 17 puntos** (nfl_17.py, nfl_nba_bet365.py, nfl_bet365_dudas.py). La oferta salta sin ganar en el 1,03 % de las apuestas y vale 2,7 puntos, casi el margen. Con las cuotas de Bet365 del archivo de ESPN salía EV +4,5 % y real +11,7 % (z 2,71): **falso**. El hándicap guardado de Bet365 solo coincide con el cierre en el 24 % (las otras casas, 63 %): es de otra hora. Con la foto buena quedan 32 partidos. Sin datos para demostrarlo. NBA: el archivo no trae moneyline de Bet365 utilizable.

## Pago anticipado en otras casas (24/12/2026, pago_anticipado/casas.py)
La ayuda de Betfair España tiene página propia de «2 Goles de Ventaja» (prepartido, sencillas y múltiples). Según las fichas de sus partidos es un mercado aparte («Resultado – 2 Goles de Ventaja»), distinto de «Cuotas de partido»; su cuota no está en ningún histórico. Otras fuentes dicen que William Hill también lo tiene aparte; bwin, sin detalle.
Mismas reglas congeladas, comisión 2 %, con la cuota NORMAL de cada casa (football-data), €/mes esperados:

| Casas | 1.000 € | 3.000 € | 5.000 € |
|---|---|---|---|
| Bet365 (jul-2024 a jun-2025) | 69 | 165 | 238 |
| + Betfair a su cuota normal | 95 | 241 | 357 |
| + Betfair con la cuota un 3 % más baja | 81 | 199 | 291 |
| + Betfair con la cuota un 6 % más baja | 75 | 179 | 261 |
| Bet365 (jul-2024 a mar-2025) | 74 | 177 | 256 |
| + Betfair, William Hill y bwin a cuota normal | 128 | 339 | 499 |

No se suma a ninguna previsión: falta la cuota real de esos mercados. Solo 8-11 meses de datos.
**Riesgos de la oferta de Bet365** (leídos en resúmenes de búsqueda): no vale en «Cuotas mejoradas» (Enhanced Prices), ni hay aumento de combinadas ahí; sus condiciones ponen fecha «hasta el 31/12/2026» y otra versión anuncia cambios desde el 01/06/2026. Si no se renueva, las reglas de pago anticipado dejan de existir.
Comprobado: el margen de las cuotas de Bet365 del histórico no ha bajado (5,0 % en 2015-17, 5,4-5,6 % desde 2020), así que no parecen las mejoradas.

## Tenis: «garantía por abandono» de Bet365 (25/12/2026, scripts/comite/tenis_abandono/)
Oferta (leída en resúmenes de búsqueda de las páginas de bet365): apuesta previa a ganador, cuadro final ATP/WTA/Grand Slam. Se retira el rival → gana (en sencillas, la ganancia en créditos de 7 días; aquí valen el 80 %). Se retira el mío → anulada. Falta confirmar en la cuenta que sigue activa.
- **Las retiradas se prevén**: modelo entrenado hasta 2018; ciego 2022-26 AUC 0,663; 5 % de más riesgo: previsto 3,7-5,1 %, real 4,4-6,6 %. Manda la tasa de retiradas del jugador en su carrera; después, los juegos de la última semana.
- Valor de la oferta en ciego: +1,22 puntos reales, +1,21 previstos. No cubre el margen de Bet365 (−6,7 %) si se apuesta a todo.
- **Sin cubrir** (elegida entre 27: EV ≥ 2 %, cuota ≤ 3): ENTRENO +2,7 % (n 1.470), ELEGIR +9,7 % (n 1.019), **CIEGO +2,35 % (n 1.052, z 0,81; EV +3,7 %) → no aprueba**. Con la media de todas las casas como cuota justa, el EV de esas mismas apuestas es 0: parte de la ventaja puede ser solo discrepancia con Pinnacle.
- **Cubierta en Betfair** (exploratoria, 6 variantes, sin histórico de Betfair: en contra = justa de Pinnacle + 0,5 %, comisión 2 %, EV ≥ 1 %, cuota ≤ 6): ENTRENO +0,4 % (z 1,3), ELEGIR +1,6 % (z 2,5), CIEGO +2,8 % (z 4,0; n 613, 13/mes). EV +1,75 % → unos 23 €/mes a 100 €. El z alto es de esperar: con precio supuesto solo varía por las retiradas.
- Con en contra +2 % quedan 5 al mes. WTA solo hasta 2023 en los datos. Calculadora en la app; no entra en ninguna previsión.
- **Confirmado (25/12): la oferta le aparece al usuario en su cuenta de bet365.es.**
- Coste real de ir en contra en Smarkets, 11-24/12 (sobre la justa, 80-300 min antes): ATP Next Gen mediana +1,8 % (23 precios), Challenger +2,9 %; más de 5 h antes, +9 %. Con +2 % la cubierta queda en unas 5 apuestas al mes (ciego +3,0 %, z 2,5): entre 9 y 23 €/mes. Betfair no está medido.
- Lista automática en la app (scripts/comite/app/tenis_lista.mjs, dentro de sync_db.mjs): próximas 26 h, cuota mínima de Bet365 por jugador. Informa; no es un pick ni va a Telegram.

## NFL: teasers de 6 puntos con viento (25/12/2026, scripts/comite/nfl_teaser_viento/)
24 variantes. «Menos» +6 con viento ≥ 10: 68,1 / 74,2 / 73,8 % (hace falta 73,9 % a 1,83) → no. No favorito +1,5/+2,5 con viento ≥ 12: 82,8 / 79,6 / 78,0 %; pasa entreno y elegir solo a 1,91, ciego z 0,81 con 41 partidos → vigilar, unas 6 patas por temporada.

## Ventajas por reglas de la casa (25/12/2026)
Idea común: lo que paga la casa cuando pasa algo raro es previsible y puede no estar en la cuota.
- **Ligas menores de tenis** (Challenger, ITF, WTA 125, previas; ahí Bet365 anula si hay retirada, según guías): AUC 0,64-0,69 a ciegas y valor bruto real igual al previsto (diferencia de riesgo ≥ 5 %: +5 %). Con el coste medido en Smarkets (+3 %) la cuota de Bet365 tendría que superar la justa: 0 partidos en 4 días de Challenger. No.
- **Sustituto+** (bet365.es y Betfair.es; scripts/comite/sustituto/): Transfermarkt, 1,3 M titulares: marcar él o su sustituto sube +12 % (3 cambios) → +18 % (5 cambios); se prevé quién sube más (ciego 2025-26, delanteros: previsto 24 / 34 %, real 25 / 34 %). A cuota DraftKings, 6.418 partidos: ninguna aprueba. Subida: tiros a puerta 1+ +17 %, faltas cometidas 1+ +14 %, tarjeta +17 %, goleador +17 %. Rendimiento normal −26 a −44 % → −18 a −42 %. Con modelo por jugador (calibrado a ciegas) tampoco aprueba nada.
  Falta el margen de Bet365 y Betfair: la regla compensa si es menor que la subida.
- **Mejor cuota garantizada** en caballos (Reino Unido e Irlanda): 338 carreras, valor +5 puntos desde 50-75 min antes, +4 desde 10-25 min; diferencia real con resultados +3 a +5. Con salida oficial −7 % y Bet365 un 2 % por debajo de la justa: +0,9 a +4,3 % para probabilidad 6-33 %; a −8 % casi todo pierde. Cubrir en la bolsa no compensa. Desde hoy se guardan precios desde la mañana (smarkets_apertura.mjs).
- **Aces** (scripts/comite/tenis_aces/): modelo jugador × rival × torneo, correlación ATP 0,683 frente a 0,613 con solo la media; calibrado a ciegas. Sin cuotas históricas.
- **Primeras cuotas de bet365.es con Sustituto+** (capturas del usuario, Aston Villa – Leeds, 25/12). El icono sale en goleadores, anotará o asistirá, remates, remates a puerta, tarjetas, faltas concedidas y recibirá falta. Contra el modelo sin cuota (minimas.py, calibrado a ciegas en los 12 mercados): goleador 4 de 4 y anotar o asistir 4 de 4 por debajo de la mínima, valor esperado −12 a −28 % ya con el sustituto. Faltan las cuotas de faltas y remates.

## Jugadores: fueras de juego, segundo examen y «quién entra por quién» (25/12/2026, scripts/comite/sustituto/)
- **Bet365 frente a DraftKings** (6 cuotas de gol y asistencia de un partido): media geométrica 0,87. DraftKings sirve de aproximación sin pedir capturas.
- **Fueras de juego por jugador**, umbral 1,05, última cuota, con Sustituto+: ENTRENO +27,0 % (135), ELEGIR +73,9 % (66), CIEGO +75,8 % (32, z 1,13). Segundo examen con meses sin usar (abr–jul 2026, ESPN conserva cuotas de jugadores desde abril): **+27,6 % (74, z 0,74); sin Sustituto+ −12,8 %**. No aprueba. Cuota media 11.
- **Modelo 2 (quién entra por quién)**: predice mejor al suplente a ciegas (AUC faltas recibidas 0,643 → 0,772; remates 0,558 → 0,727), pero ningún mercado aprueba. Todos juntos ≥1,05: +13,8 % / +9,7 % / **−8,8 %** (626 a ciegas).
- Paradas del portero: pierde 12 % (nov–dic) y 16,5 % (abr–jul).
- Queda en papel diario (jugadores-proximos.yml), examen el 01/04/2027.

## Viento en pretemporada de la NFL y ligas de primavera (25/12/2026, scripts/comite/viento_primavera/)
Regla de la NFL sin tocar, protocolo escrito antes de descargar. 627 partidos al aire libre con total (pretemporada 2014-26; XFL 2020 y 2023; UFL 2024-26; AAF y USFL sin partidos en ESPN).
**No aprueba:** ≥10 mph −5,6 % (n 99, z −0,59); con menos viento −3,0 % (n 528). Pretemporada −5,0 % (61), primavera −6,5 % (38). La regla se queda solo en la temporada de la NFL.

## NFL: viento calibrado por estadio, precio y tamaño de apuesta (25/12/2026, scripts/comite/nfl_viento_estadio/)
- **Viento corregido por estadio** (aprendido solo con temporadas anteriores): acierta más el viento medido (error 2,58 → 2,37 mph a ciegas) pero no gana más: ciego +7,8 % (335, z 1,55) frente a +11,6 % (280, z 2,13) de la regla vigente. **No aprueba**, la regla no se toca.
- **Toda la historia de la regla con viento de modelo, 2009-26:** 890 apuestas, 55,4 % de aciertos, **+4,6 % a 1,87 (z 1,48)**, 11 de 18 temporadas en verde. Por fases −0,5 / +3,4 / +11,6 %. La cifra a ciegas es optimista: para prever, usar ~5 %.
- **Precio:** a 1,83 +2,4 %, 1,87 +4,6 %, 1,91 +6,8 %, 1,95 +9,0 %, 2,00 +11,8 %. Pasar de 1,87 a 1,95 dobla la ganancia.
- **Saldo:** ¼ de Kelly = 1,3 % del saldo a 1,87 y 2,4 % a 1,95. Con 360 € de saldo y 100 € por apuesta, 52 % de quedarse sin saldo en 44 apuestas aunque la ventaja sea real; con 10 €, 0 %.

## Pocos fallos: pago anticipado sin cubrir con cuota ≤ 2 (25/12/2026, scripts/comite/pocos_fallos/)
La parte de la 3.ª regla que menos falla: 7.404 apuestas, 61,3 % cobradas, +2,12 % (z 2,26 por día); con cuota ≤ 1,60, 72-77 % cobradas. En el examen con la limpieza oficial da −2,71 % (431, z −0,76), así que **no está aprobada**. Papel congelado, ver PROTOCOLO.md. La captura del usuario confirma que en la Premier la etiqueta «2 goles de ventaja» está en «Resultado final».

## ¿Cuota menor y más segura? (25/12/2026, scripts/comite/pocos_fallos/{lineas_viento,bandas}.py)
- **Viento NFL (890, 2009-26, viento de modelo, cuota alternativa ESTIMADA con margen del 5 %):** línea 56,0 % y +4,6 %; +3 puntos 65,1 % y +2,8 %; +5 71,4 % y +2,3 %; +7 76,1 % y +1,2 %; +10 82,5 % y +1,3 %; +14 88,8 % y −0,8 %. Ninguna llega a z 1,65 por separado. El aviso añade +5 (≥ 1,48) y +10 (≥ 1,28), mínimos calculados con el acierto más bajo de los dos estudios.
- **Sin ventaja detrás, bajar la cuota no gana:** fútbol 1X2 en Bet365 (493.643): cuota ≤ 1,30 rinde de −0,8 a −1,0 %; 1,50-1,60 −3,9 %; > 3,50 −11,4 %. Más/Menos 2,5 (112.046): −1,9 a −23 %. NFL ganador (11.038): ≤ 1,40 entre 0,0 y −2,8 %. Se pierde menos, no se gana.

### La línea segura, a precios reales, pasa a ser la principal (25/12/2026, scripts/comite/pocos_fallos/{segura_principal,precio_real_alternativas}.py)
| 890 partidos, 2009-26 | Acierto | Rinde | z | Días verdes | Temporadas verdes | Peor bache | Por época |
|---|---|---|---|---|---|---|---|
| Línea a 1,87 | 56,0 % | +4,6 % | 1,48 | 52 % | 11/18 | 26,0 | −0,5 / +3,4 / +11,6 % |
| +3 a 1,60 | 65,1 % | +4,1 % | 1,61 | 61 % | 11/18 | 21,2 | 0,0 / +1,4 / +11,6 % |
| **+5 a 1,48** | **71,4 %** | **+5,6 %** | **2,49** | 60 % | 14/18 | **15,1** | +2,7 / +5,1 / +9,2 % |

Precio real en Smarkets justo antes del partido (31 partidos NFL, dic 2026, con o sin viento; a favor, sin comisión): +5 mediana 1,48 (llega a 1,48 en 11 de 20), +3 mediana 1,60. En 17 de 31 paga una de las dos. Con el otro estudio (1.328 partidos, viento medido) +5 acierta el 70,0 %: +3,6 % a 1,48. **Límites:** la línea +5 se eligió viendo estos datos, no hay historial de su cuota y no se sabe el margen de Bet365. Por eso el aviso es una escalera con cuotas mínimas: +5 a 1,48, si no +3 a 1,60, si no la normal a 1,87.
El **empate** pasa a papel: seguía enviándose marcado como «prueba» y su ventaja encogida es del +0,2 %.

## Buscando otro filón como el viento: hándicap, más partidos, viento en Betfair y lluvia prevista (25/12/2026)
**Cuatro estudios, 0 aprobadas.** Carpetas `viento_handicap/`, `viento_futbol_betfair/`, `lluvia_goles/`, con el protocolo escrito antes de mirar.
1) **NFL, viento en hándicap y ganador:** 0 de 14. Lo mejor (no favorito +0,5 a +3) falla a ciegas (−2,1 %).
2) **NFL, ampliar a más partidos con la línea segura (+5 a 1,48):** 0 de 12. Sin viento, +5 pierde un 4,2 % (2.563 partidos): la ventaja viene del viento, no de la línea.
Con 9-10 mph da +3,4 % (n 253, z 0,78), con 8-9 mph −0,3 % y −12,5 % a ciegas. Frío, calor, total alto, total bajo y diciembre-febrero: nada. El corte de 10 mph se queda.
3) **Fútbol, viento ≥30 km/h → Menos 2,5 en Betfair:** 0 de 12 y el modelo tampoco. El efecto existe (−2,3 % de goles frente al mercado, z −3,30, mismo signo en las tres fases),
pero es pequeño: con la comisión del 5 % se esperaba −0,2 % y con la del 2 % +1,4 %. En 640 partidos con precio real de Betfair salió +3,8 % y +5,4 % (z 0,93 con el 5 %): puede ser suerte.
4) **Fútbol, lluvia PREVISTA → Más 2,5:** la pista era muy fuerte con lluvia medida (≥5 mm: +8,5 % de goles, z 4,42; 1.030 partidos). Se bajó la previsión del GFS de las 00 UTC
del día del partido (1.326 días, 34.051 partidos). Umbral elegido ≥4 mm: ELEGIR +7,2 % (n 202), **CIEGO +0,2 % a Bet365 (n 304, z 0,04) y −3,2 % a Betfair con el 5 %** → **no aprueba**.
Goles frente al mercado con ≥4 mm previstos: +10,8 % en ELEGIR y +3,3 % a ciegas. La previsión acierta poco la lluvia fuerte de un sitio y una hora: de 294 partidos con >5 mm previstos
y dato de estación, solo 136 pasaron de 5 mm. Con ≥1 mm los goles suben ~4 % en las dos fases, pero no paga el margen (+1,2 % a ciegas, z 0,53).
**Límites:** solo la pasada de las 00 UTC de un modelo; la pista ya se había visto con parte de estos partidos.
5) **NFL, viento ≥10 con dos equipos pasadores y la línea segura (`viento_handicap/pasadores.py`):** no aprueba. Con +5 a 1,48 los pasadores dan +4,1 % (n 416, z 1,25) y el resto +6,8 %
(n 474, z 2,25). Con la línea normal van mejor (+7,7 % frente a +1,9 %), pero la diferencia no es clara (z 0,94) y casi todo sale del ciego ya visto. **Se retira la propuesta de subir ×1,5 en esos partidos.**

## Valor contra la media del mercado, y el directo deja de enviarse (25/12/2026, scripts/comite/valor_media/)
El `fixtures.csv` gratuito de football-data trae antes del partido las cuotas de Bet365, la media de casas y Betfair: la regla de valor se podría usar sin clave. **9 pruebas, 0 aprobadas.**
- **Bet365 contra la media** (precio justo por potencia; ENTRENO/ELEGIR/CIEGO): 1X2 con EV ≥1 %: ciego 0,0 % (n 1.042), aunque gana +1,4 % al cierre justo.
Goles 2,5: muy pocas apuestas, ningún umbral vale. Hándicap con EV ≥0: ciego +10,3 % (n 177, z 1,60), pero −0,7 % contra el cierre: no aprueba.
- **Betfair contra la media o contra Bet365** (2024-26, comisión 5 %): 0 de 6. 1X2 −6,8 % y −12,8 % con EV ≥0 en ELEGIR: cuando Betfair se separa de las casas, suele acertar Betfair.
- **Directo «Más de 2,5 en la 1.ª parte»: en pausa.** Acertó 62 de 122; a precios reales −6,6 % (n 234) y solo pagaba la cuota mínima en 8 de 42. Se mide en papel, sin Telegram.
Desde hoy, en los días sin nada que apostar no se manda ni el mensaje de la mañana ni el resumen de la noche (los fallos sí se avisan).

## Pago anticipado CUBIERTO: examen limpio en 15 ligas de fuera, APRUEBA (25/12/2026, pago_anticipado/{mundo_cubierto,cubierto_todo}.py)
Regla congelada (Bet365 + en contra en Betfair, coste completo en contra, EV ≥ 1 %, pérdida normal ≤ +1 %, cuota < 12) en ligas donde nunca se había probado cubierta. Protocolo escrito antes: `PROTOCOLO_mundo_cubierto.md`.
| Comisión | Zona | n | EV | real | z | saltos: reales / previstos / para empatar |
|---|---|---|---|---|---|---|
| **5 % (principal)** | **15 ligas de fuera, ago-2025 a dic-2026** | **246** | **+3,4 %** | **+15,2 %** | **2,28** | **10 / 4,9 / 2,6** |
| 5 % | Europa, dos momentos | 1.130 | +3,1 % | +5,6 % | 2,25 | 34 / 26,3 / 19,8 |
| 5 % | Todo | 1.376 | +3,2 % | +7,3 % | 3,09 | 44 / 31,1 / 22,1 |
| 2 % | 15 ligas de fuera | 568 | +3,4 % | +10,6 % | 2,91 | 20 / 11,2 / 6,5 |
| 2 % | Todo | 3.397 | +3,1 % | +6,2 % | 4,78 | 100 / 75,1 / 49,1 |

- **Intentos de tumbarla (5 %):** sin las 3 mayores ganancias +5,3 % (z 2,58); cuando Bet365 no paga más que Betfair +8,8 % (z 2,48), así que no depende de cuotas atrasadas; solo Argentina, Brasil, México y EE. UU. +14,0 % (z 1,62). Lo más flojo: cuotas 2-3, 0,0 %.
- **La referencia es el EV (+3 %), no lo real:** la oferta saltó más de lo previsto, y eso es suerte.
- **Dinero esperado con 100 € por apuesta** (desde ago-2025, las dos zonas), por saldo total entre las dos casas. Comisión 5 %: 1.000 € → 59 €/mes, 3.000 € → 113, 5.000 € → 139, 10.000 € → 170. Comisión 2 %: 83 / 180 / 241 / 340.
- **Riesgo:** casi todas pierden unos euros y 2-3 de cada 100 ganan varios cientos. Meses verdes 28-57 % (5 %) o 33-66 % (2 %); años verdes 79-89 % o 89-97 %. Cada 100 € retienen unos 450.
- **Límites:** cuotas de cierre de las dos casas, no cogidas a la vez; el precio en contra se deduce; sin cubrir ya se habían mirado estas ligas el 23/12 (+2,3 %, parte de los mismos partidos); falta ver el icono de la oferta en cada partido y que siga en 2027. El registro en papel con precios reales sigue sin cambios.

**Avisos activados (25/12/2026, permiso del usuario):** `radar-betfair/src/cubierto-aviso.mjs`, 100 € en Bet365 y el importe exacto en contra. Cálculo con el 5 % de comisión. El aviso lleva la cuota mínima de Bet365 y la máxima de Betfair; solo se entra si se cumplen las dos y sale el icono. El balance suma el neto de las dos apuestas, aparte del porcentaje de aciertos. Las ligas de fuera se apuntan en `cand6`; los registros en papel anteriores no cambian. Para pararlo: `PAUSA_MANUAL.PAGO_CUBIERTO` en plan.mjs.

**Parados el mismo 25/12/2026:** al usuario no le gusta este tipo de apuesta (en contra, muchas pérdidas pequeñas). `PAUSA_MANUAL.PAGO_CUBIERTO`; los dos avisos enviados pasan a papel.

## NCAAB: trío arbitral que pita poco → Menos puntos. Regla afinada: APRUEBA (25/12/2026, scripts/comite/ncaab_arbitros/)
La mejor ventaja encontrada fuera del viento de la NFL, con la misma idea: una causa medible que el mercado no mueve. Protocolo escrito antes de cada parte.
| Regla | Antes de dic-2018 | Examen dic-2018 a dic-2026 | Veredicto |
|---|---|---|---|
| Congelada el 15/12 (TL o faltas ≤ 10 %) | +4,6 % / +1,5 % | +3,5 % (n 5.008, z 2,65) | no: pedía z ≥ 2,8 |
| **Afinada (trío + faltas que provocan los equipos + línea)** | +4,8 % (validación cruzada, n 2.830) | **+6,3 % (n 3.085, z 3,73; por días 3,56), acierta el 56,0 %** | **sí** |

- **Tramos:** 2018-21 +6,1 % (n 848), 2021-26 +6,4 % (n 2.237). Temporadas perdedoras claras: 2020 (−7 %) y 2022 (−10 %).
- **La causa es el árbitro:** el mismo modelo sin árbitros pierde un 5,7 %; solo con árbitros gana un 5,4 %. Menos al azar: −4,6 %, y 0 de 3.000 sorteos lo igualan.
- **Precio real (Kalshi, 27-29 partidos en papel, minutos 0-4, comisión incluida):** línea normal +4,9 %; +2 puntos +4,9 % (acierta 61 %); +4 puntos +3,5 % (acierta 65 %).
- **Muy sensible a la línea:** 1 punto peor +1,9 %, 2 puntos peor −3,0 %. A cuota fija 1,83, +2,5 %; a 1,87, +4,7 %.
- **Ejecutable:** ESPN enseña al trío en los minutos 0-4. En 8 partidos con línea en directo, era 0,1 puntos más baja que la previa.
- **Volumen y horario:** unas 79 al mes de noviembre a marzo; unas 32 antes de medianoche en España. Meses verdes 74 %, días verdes 50 %, peor mes −14 importes.
- **Lo que falta:** el precio en directo de Bet365 no se puede comprobar; la primera regla (no la afinada) lleva 31 liquidadas en papel, 18 ganadas. Los datos ya se habían mirado con reglas parecidas el 15/12, aunque no con esta.
- El registro en papel apunta también la afinada (`picks_af.jsonl`) y mira cada 90 s. Sin avisos hasta tener permiso del usuario.

## NFL y NCAAF: líneas seguras con precio real (25/12/2026, scripts/comite/nfl_margen/)
0 de 179 combinaciones de hándicap y total con margen; de media −3,3 % en el tramo ciego. Dar margen no gana por sí solo. Pista en papel: no favorito +1,5/+2,5 con total < 45 y 4-5 puntos más (positivo desde 2013; todo el histórico +2,5 a +3,5 %, z ~1).

## Más bazas «que se ven al empezar»: árbitro en otros mercados y estrella fuera del quinteto (25/12/2026): 0 aprueban
- **Árbitro** (scripts/comite/arbitros_mas/): 2.ª parte al descanso −3,7 % y −1,0 %; femenino −3,3 % (n 1.104); WNBA −12,0 % (n 115); hándicap −7,5 % (n 3.871). Solo vale para el total del universitario masculino.
- **Estrella fuera del quinteto** (scripts/comite/quinteto/): 17 temporadas masculinas y 9 femeninas. Masculino, examen 2021-26: contra su equipo +0,7 % (n 679), Menos −3,0 % (n 782). Dos pistas en papel (femenino al hándicap y masculino ≥ 25 % al Menos) con examen el 13/04/2027.

## La pista neutral que resta puntos en el universitario (26/12/2026, scripts/comite/ncaab_memoria/): APRUEBA
- Memoria de cada pista neutral = media encogida de (puntos − línea) de sus partidos anteriores. Si es ≤ −3,19 → Menos. 891 apuestas, 59,2 %, +12,6 %, z 4,04 (por día 4,29; por pista 4,52); ciego 2020-26 +12,0 % (n 297, z 2,23). Unas 45 por temporada, casi todas en noviembre y marzo.
- Aguanta: umbrales vecinos, quitar las 3 mejores pistas (+8,1 %), un punto peor (+8,9 %), 0 de 394 repartos al azar, sin los partidos de árbitros (+12,3 %), femenino (57,1 %, n 140). Con +4 puntos acierta el 68,2 %.
- En contra: esta temporada (2026-27) va mal, 11 de 26 (−19 %). El femenino es un apoyo flojo (z 0,86).
- Aviso listo (radar-betfair/src/pista-aviso.mjs), en papel (PAUSA_MANUAL) hasta el permiso.
## Árbitros con más exigencia (26/12/2026): se queda como está
- 25 combinaciones de corte (10 % a 1 %) y margen (0 a +10): el acierto no sube con un corte más duro; más margen acierta más, pero la cuota se come la ganancia. Tope real de 3 al día con la línea segura: días rojos del 42 % al 33 % en dos temporadas, y la ganancia baja un 30 %.

## 26/12/2026 · Auditoría de las tres bazas (`scripts/comite/auditor`)
Reprogramadas desde cero: pista 887 apuestas +12,5 % y árbitros 3.085 +6,3 %, sin fuga. Cambios aplicados:
- **Viento:** el aviso saltaba la primera vez que la previsión llegaba a 10 mph. Con la previsión de verdad (2023-26, cierre, 1,87) eso da −1,8 % (n 220). Con −2 y −1 días las dos ≥ 10: +14,3 % (n 117, z 1,71; 2024 −9 %, 2025 +22 %, 2026 +32 %). Solo la de −1: −27 % (n 41). Solo la de −2: −15 % (n 62). Repetido aparte en `viento_repetido.py`. El filtro es posterior a los datos: se vigila. Aviso a ≤ 28 h con las dos previsiones de previous-runs, la misma fuente del estudio.
- **Mínimas** para ganar ~2-3 % con la ventaja encogida: pista 1,60 / 1,72 / 1,87 (antes 1,55 / 1,68 / 1,80); árbitros 1,57 / 1,70 / 1,87 (antes 1,57 / 1,68 / 1,83).
- **Pista:** futuro esperado +4 % (−1 a +9). Solo el 31 % de sus cuotas son reales; el resto se supuso 1,909. Con línea de apertura +16,5 %.
- **Reparto:** 24 esquemas, ninguno sube a la vez ganancia y días verdes. Los dobles no quitan días rojos y oscilan más del doble.
- **Calendario simulado:** el viento ya usa la previsión de la víspera y no el viento medido (`calendario.py`).
## 26/12/2026 · Agentes: NFL (`nfl_memoria`, 186 variantes) y NCAAB (`ncaab_tercera`, 136): 0 aprueban
- NFL: la única que llegó al ciego (2+ receptores de baja → Menos) da −1,6 % (n 156). Ojo: `weekly_rosters` hasta 2015 filtra el futuro.
- NCAAB: «todo junto» pasa el ciego (+5,7 %, n 2.510, z 3,05) pero sin el trío da −3,5 % y con 1 punto peor de línea se cae: es la regla de los árbitros. Tercer partido + trío bajo: +8,4 % (n 601, z 2,20; pedía 2,4), a papel.
- Pista: la línea de apertura rinde 3,4 puntos más que la de cierre (761 partidos, z 2,55). El aviso sale ahora en cuanto hay línea (hasta 40 h antes, eran 22).
## 26/12/2026 · Agentes: segunda tanda (ninguna aprueba)
- `basket_pistas` (355), `tenis_vivo` (167), `futbol_memoria` (1.577), `criquet` (220), `caballos_dia` (1.146), `galgos_trotones` (1.738).
- **A papel:** descanso del universitario por ritmo (`ncaab_descanso`): +8,9 % con líneas de casas 2008-21 y +0,5 % con Kalshi 2025-26; se graba la línea en directo de DraftKings. Examen 01/03/2027.
- **Sesgo del día en Francia:** señal real (z 3,9 a ciegas) que el 17,7 % del PMU se come; modelo conjunto +3,6 % a ciegas (n 1.082, z 0,40).
- **Galgos en contra por cajón:** +4,5 % a ciegas (n 1.313, z 3,11), concentrado en 18 celdas (sin las 5 mejores, −2,1 %); la mitad ya estaba en papel. No jugable en Bet365.
- Fuga anulada: en Betfair Australia, precio medio, mínimo y volumen «previos» incluyen lo casado tras la hora programada.
- **APROBADO Y ACTIVADO el 26/12 (permiso del usuario): descanso del universitario, trío que pita mucho + ritmo alto → Más** (`basket_vivo`, anexo y réplica): +15,2 / +10,7 / +7,4 % con líneas de casas (n 1.093) y +18,3 % a precio real de Kalshi 2025-26 (n 169, z 2,57); réplica con otro modelo +11,9 % a ciegas y +13,1 %. Contra: su gemela al Menos falla y con un punto peor de línea queda en +3,5 %.
- `directo_sucesos` (146, 0): fútbol, NHL, NFL, NCAAF y MLB en directo a precio real. A vigilar: abridor de MLB que pierde velocidad y ritmo de la NCAAF al descanso.
- `individuales_memoria` (unas 586, 0): golf, UFC, esports, tenis de mesa, dardos y motor. Mala memoria en el campo de golf → «No» al top 20: efecto real en los golpes, pero −1,9 % en el examen único (n 286). Fuera también del papel.
- `tenis_previo` (3.434 variantes, 0): 5 llegan al ciego y las 5 pierden. El viento no mueve el acierto del favorito en 19.886 partidos. A vigilar sin dinero: pista extrema × gran sacador o restador (+4,7 puntos contra el precio medio, n 579, z 2,5; ciego cerrado).
- **`beisbol_universitario`: con ≤ 10 °C → Menos carreras.** +18,8 / +16,7 / +18,1 % (2024, 2025 y 2026 a ciegas); junto n 396, 63 %, z 3,92; al azar se iguala el 0,05 %. **Con la previsión del día antes +15,3 % (n 490, z 3,73): ACTIVADA con 50 € para febrero de 2027.** Descartados viento, calor y memoria del campo.
- **`hockey_beisbol` (363, 0 aprobadas): primavera de la MLB, viento ≥ 6 mph hacia dentro → Menos.** +39,9 / +31,0 / +25,2 % (n 70, 34 y 38); junto n 142, 70,8 %, z 4,69; con la etiqueta oficial del estadio +17,5 % (n 194, z 2,62). Le falta muestra en el ciego. NHL y MLB en temporada, nada.

## Críquet T20 en directo con hora de cada bola (29/12/2026): descartado
854 partidos enlazados (Kalshi por minuto + ESPN bola a bola); 302 con hora exacta. 46 reglas (wickets, overs de 18+ o de 2-, subidas de 15 puntos, favoritos y no favoritos, mezcla con modelo propio): ninguna gana con z > 1 en ENTRENO y ELEGIR. El modelo no añade nada al precio (log-pérdida 0,628 frente a 0,532). CIEGO sin abrir. Detalle: `scripts/comite/criquet/salida_f.txt`.

## Examen en papel de raqueta y esports (29/12/2026): ninguna aprueba
Reglas congeladas el 5/12, 3.447 partidos posteriores. Setka masculina −6,0 % (n 61), Setka femenina −4,5 % (n 5), todo el tenis de mesa +0,2 % (n 248), Honor of Kings −33,8 % (n 10), esports −5,3 % (n 50). No pasan a dinero.
Los precios posteriores al 5/12 salen de la última operación real (la serie de precios del CLOB se retiró), no del punto medio.

## Resumen del 29/12/2026: cuatro estudios, ninguno pasa a dinero
- **NCAAF a fondo** (ncaaf_filon, 250 variantes): ráfagas ≥ 30 mph → Menos +10,8 % con el tiempo guardado (n 818, z 3,28), pero con la previsión real de la víspera +5,1 % (n 210, z 0,78) y −0,9 % con un punto peor. Papel desde agosto de 2027.
- **Fútbol con tiempo previsto** (futbol_tiempo/previsto, 1.008 variantes): 0. Lluvia ≥ 5 mm → +3,6 % de córners, sin margen a cuotas normales.
- **Cruces al descanso** (cruces, 69 variantes): la ampliación del aviso NCAAB y el Menos de la NBA, en papel.
- **Sófbol y árbitros de béisbol universitario:** ESPN no da los datos.
**Lección:** toda regla de tiempo se examina con la previsión de la víspera, no con el tiempo guardado.

## Minero automático y rastreo mundial (29/12/2026)
- **Minero antes del partido** (minero, 128.759 partidos de 7 ligas, 62 pistas, 3 modelos, 126 combinaciones): 6 a ciego, 0 aprueban. La línea de cierre se deja mejorar menos que el margen de la casa.
- **Minero al descanso** (33.891 NCAAB y 19.193 NBA): NBA nada; NCAAB total con árboles +12,5 % elegir, +9,3 % ciego, +13,1 % a precio real; lo que no manda ya la regla activa, +10,6 / +2,7 / +10,1 % (z 1,27). Papel, examen el 9/03/2027.
- **Rastreo mundial** (rastreo, 73 ideas nuevas en 9 idiomas, 10 probadas, 84 variantes): 1 a ciego (NCAAB desde las 21 h → Menos) y falla, −1,2 %.

## Mapa de líneas flojas (29/12/2026): 0 de 38, pero sirve de guía
- **mapa_lineas**, 360 ligas revisadas, 91 medidas, 262.301 partidos. Mide dónde se equivoca más la casa y solo después busca la causa. Encuentra solo las dos reglas del NCAAB que ya usamos (árbitros y pista): el método funciona.
- 74 señales fuertes, repiten 30 (por azar 12). Fuera del NCAAB repiten Turquía, Portugal, China, total de Francia, total del NCAAB femenino.
- 38 causas probadas, 0 llegan al examen ciego. La más cercana, NCAAB femenino con pista + equipos + árbitros (≥ 4 puntos): +14,7 % (n 45) y +9,1 % (n 87), se queda en z 0,92 cuando pedía 1. A papel, examen el 14/04/2027.

## APROBADO: MLB con calor anormal → Más carreras a la apertura (29/12/2026, verano)
- Campo abierto y unos 14 °F (8 °C) sobre lo normal en ese campo y mes. Entreno +14,4 % (n 391), elegir +6,7 % (416), **ciego 2024-26 +15,6 % (n 265, z 2,74)**.
- Con la previsión de la víspera +14,3 % (n 342, z 2,84); con otro modelo (GFS) +16,2 % (n 202, z 2,53); Kalshi 2026 a precio real +15,9 % (n 133, z 1,93). 11 de 13 años en verde.
- Contras: con media carrera peor +4 %; 2018, 2021 y 2024 a cero o en negativo; al cierre solo +5,8 %. Lo prudente es esperar un +4 a +6 %. Bet365 sin comprobar.
- **Activada a 50 €** desde abril de 2027 (`beisbol-tiempo.mjs`, BEISBOL_CALOR). Entre 91 y 148 apuestas por temporada en 2024-26.
- Resto de `verano`: fútbol de verano y americano con el tiempo (50 variantes, 33.985 partidos) y árbitros de la WNBA (14): 0.

## Viento de primavera de la MLB con previsión real y campos nuevos (30/12/2026, scripts/comite/primavera_campos/)
1.206 partidos 2021-25 con línea, orientación de OpenStreetMap y GFS de la víspera. Viento en contra ≥6 mph → Menos: +8,1 % (n 159, z 1,08); 2024-25 −6,0 %; cuatro campos nunca mirados −35,6 % (n 15). Con la previsión de la mañana +9,9 % (z 1,35). **No se confirma**; el +33,8 % anterior venía de usar el tiempo casi real. Sigue en papel.

## Previsiones reales de 2006-19 para las reglas de tiempo (30/12/2026, scripts/comite/viento_reforecast/)
Archivo GEFSv12 de NOAA. Viento NFL activo +2,1 % al cierre (n 747, z 0,62; 2013-19 +8,0 %), línea segura +2,3 a +4,8 %. Menos a la apertura con previsión a 6 días: +0,8 % (n 526) → descartada. Universitario −2 %. Calor MLB +4,0 % (n 458, z 0,92), sigue en 50 €.

## Temperatura rara para ese campo y esas fechas (30/12/2026) → `../temperatura_rara/PROTOCOLO.md`
Universitario de EE. UU. con previsión real de la víspera y clima 2000-19: **7,8 °C o más por debajo de lo normal → Menos: +20,9 % (n 168, z 2,97; por día 2,62), 2024, 2025 y 2026 en verde; pasa el anexo. ACTIVA con 50 € desde febrero.** Calor raro → Más −8,9 % (n 191): no. Primavera de la MLB: 16 y 31 partidos, no decide.

## Viento raro en la MLB, tarjeta forzada y altitud (31/12/2026)
- **MLB, viento hacia fuera y calor muy por encima de lo normal en ese campo → Más: +7,6 % (n 1.115, z 2,73), pasa el anexo. ACTIVA con 50 € desde abril.** El espejo (Menos), +5,7 % (z 2,02): papel. `../temperatura_rara/PROTOCOLO_2.md`
- Frío raro en la MLB −2,5 %; NFL y NCAAF, temperatura rara: nada; universitario de béisbol entre 5 y 7,8 °C, +9,3 %: papel.
- Tarjeta forzada (idea del usuario): real en equipos grandes (×1,31), no paga el margen. `../tarjeta_forzada/PROTOCOLO.md`
- Altitud con cuota de casa (idea del usuario): +0,9 %, no aprueba. `../altitud/PROTOCOLO.md`

## Segunda ola de ideas: altitud entre países, inventores, disciplina y noticias (31/12/2026). NADA APRUEBA
- **Altitud entre países** (idea del usuario) → `../altitud_paises/`. El efecto deportivo es grande: con 3.000 m o más de subida el local gana el 54,9 % (esperado 27,3 %, n 71, z 4,8). Con cuota real, ≥ 2.000 m +6,2 % (n 227, z 0,92); ≥ 3.000 m +24,9 % (n 62, z 1,92) pero ENTRENO −11,9 %: papel, revisión 22/03/2027. Local gana la 2.ª parte +16,6 % con cuota estimada. Rugby en el Highveld contra extranjeros: +11,7 puntos (n 326), falta la línea.
- **Inventor de fútbol** (76 ideas, 59 filas) → `../inventor_futbol/`. Lanzador titular de penaltis → Marca: +4,0 % (n 616, z 0,66; confirmación z 1,94 y pedía 2): papel. Contra el campeón recién coronado: ciego +2,4 % (n 49): papel. El resto, no.
- **Inventor de otros deportes** (72 ideas, ~75 variantes) → `../inventor_deportes/`. NHL a un gol de 20/30/40/50 → Más tiros, últimos 3 partidos: +15,5 % con cuota estimada en 2021-26 (n 257), real 6 de 7: papel, registro desde 29/03/2027. NFL con prima a su alcance: llega el 83 % frente al 59 % (n 23): papel, 10/01/2027.
- **Faltas en la NBA en directo** → `../disciplina_basket/`. El informe daba +13,2 % a ciegas; **ANULADA en la revisión**: las velas eran de 5 minutos y el precio era anterior a la falta el 74 % de las veces. Con precio posterior (≥ 90 s) +0,8 % (n 599), ciego −0,1 %.
- **Castigos en otros deportes** (36 variantes) → `../disciplina_otros/`. NCAAF targeting, NHL cuentas pendientes y 5 contra 3, NFL interferencias, MLB tangana, F1 sancionado en parrilla: ninguna pasa.
- **Noticias previas de tarjeta** → `../tarjeta_forzada/noticias/`. 98 casos con titular del jugador: 15,3 % ve amarilla frente al 19,0 % sin noticia. No sirve como señal.

**Aviso de datos.** En `mapa/base.pkl` el ganador de la NHL (`mh`/`ma`) hasta 2022 es a 60 minutos sin el empate (las probabilidades suman 0,81). Liquidado con prórroga sale un beneficio falso. Ninguna de las siete reglas activas es de hockey, así que no les afecta. `mapa_lineas` lo usó y no aprobó nada de la NHL. No usar esos años para el ganador de la NHL.

**Regla para estudios en directo.** El precio de compra tiene que ser de una vela cerrada DESPUÉS de la señal. Comprobar siempre la separación entre velas.

## APROBADO: viento en contra raro para ese campo, béisbol universitario → Menos (31/12/2026) → `../viento_uni/`
- Viento previsto la víspera 10 mph o más en contra respecto a lo normal en ese campo y fechas. 2.257 partidos de 71 campos orientados con OpenStreetMap: **+29,5 % (n 192, z por día 4,49)**, 2024 +34,6, 2025 +24,7, 2026 +29,5 %. **En campos no mirados antes, +31,4 % (n 148, z 4,35).** Pasa los ocho intentos de tumbarla. ACTIVA con 50 € desde febrero.
- Espejo (viento a favor y calor → Más) +14,6 % (n 187, z 2,25; pedía 2,5): papel.
- **Faltas → amarilla** (`../faltas_tarjeta/`): tras la 5.ª falta solo el 8,4 % ve amarilla después (3,1 % desde el 80). Nada paga; el modelo JSON se queda en la rama agente-ola2-faltas_tarjeta.
- **Tarjetas en América** (`../tarjeta_forzada/america/`): grandes de Brasil ×1,86 (n 193), ligas nuevas ×1,15-1,25 a ciegas: papel. Cruce propio con cuotas reales de DraftKings: 1 solo caso con cuota; titulares de Brasil en general −43 % (n 164).
- **Mercados y cuotas de tarjeta** (`../tarjeta_forzada/mercado/`): antes del partido no compensa; en directo desde el 80 haría falta cuota ≥ 11-12.
- Con los ocho métodos: +157 €/mes prudente (+1.878 €/año), +521 € si se repitiera el pasado.

## APROBADO: gran favorito y total corto, fútbol americano universitario → Más (31/12/2026) → `../estudios_eeuu/`
- (total − |hándicap|) / 2 ≤ 7. A ciegas 2020-26 **+17,8 % (n 213, z por día 2,91)**, cuota real; a la apertura +21,5 %; con la línea más alta disponible +13,4 %; otra fuente (2007-21) +19,6 %. Rehecho con código aparte desde `mapa/base.pkl`: 288 apuestas 2017-26 (con FCS), 67,9 %, +28,7 %, z 5,34. Favoritos de 21 o más sin la contradicción: +1,8 %. Flojo: 2006-11 en negativo y 2025 a cero. ACTIVA con 50 € desde finales de agosto de 2027 (NCAAF_CERO, `ncaaf-cero.mjs`). Parada: n ≥ 40 y rendimiento a la cuota mínima < −10 %.
- Otras 21 variantes de estudios publicados: nada.
## CONFIRMADO: viento en contra universitario en 33 campos no mirados (31/12/2026) → `../campos67/`
- V4 +27,5 % (n 66, z 2,54; pedía 1,65). Total 104 campos: +29,0 % (n 258, z 5,07). El motor pasa de 70 a 100 campos. V1 (a favor → Más) +5,2 % en los nuevos: sigue en papel.
## NO: mercados de jugador y parciales con tiempo raro (31/12/2026) → `../props_tiempo/`
- 12 variantes con cuota real, ninguna aprueba. Los parciales de la NFL con viento (+11,6 %) repiten peor el total del partido (+31,7 % en esos mismos).
- Con los nueve métodos: +172 €/mes prudente (+2.059 €/año), +577 € si se repitiera el pasado.

## Tercera oleada, 1/01/2027: cuatro estudios cerrados, nada aprueba
- **Tiempo raro en el mundo** (`../rareza_mundo/`): 98.165 partidos de fútbol (101 ligas), AFL y NRL con GFS de la víspera. Fútbol con viento raro −3,3 / −4,2 %; frío raro en sitios cálidos +23,4 / +19,0 % y a ciegas −9,9 % (n 302). Con viento raro solo hay 0,03 goles menos.
- **Béisbol universitario, otros mercados** (`../uni_mercados/`): 27 reglas. Presión ≥ 8 hPa sobre lo normal → Menos: +22,8 % a ciegas, pero +8,5 % en días no vistos y +0,6 % sin los partidos de V4 y frío raro: papel. **Norma nueva: si la señal es un frente o anticiclón, se reservan DÍAS, no solo campos.**
- **Viento en contra (V4), repaso por días** (`../campos67/dias_nuevos.py`): campos nuevos en días nuevos +34,8 % (n 129, z 4,92); mismos días, campos sin viento en contra, Menos −0,8 % (n 1.981); con viento a favor ≥ 5 mph, −14,5 % (n 544). Manda la orientación, no el día. Sigue activa.
- **Estudios de fútbol, tenis y resto** (`../estudios_mundo/`): 49 leídos, 24 reglas, ninguna llega al ciego. Líneas que se contradicen en AFL y NRL: +11,9 % (n 76), a papel. «Menos» en la NFL al aire libre sin filtro: +8,7 % en 2020-23, pero −11,0 % en 2024-26 y −1,9 % en 2006-19: no existe.
- **Tiempo medido una hora antes contra el previsto** (`../observado/`): 8 variantes, ninguna pasa. Tampoco sirve para confirmar o anular avisos activos.
- Comprobación de la regla de la NFL con GFS original de la víspera, una sola previsión: +18,4 % en 2021-26 (n 372, z 4,1); 2006-19, +2,1 %.
- **Viento cruzado y raro en el fútbol americano** (`../ncaaf_viento/`): 17.753 partidos universitarios, 225 estadios con eje; 10 reglas, ninguna pasa (cruzado ≥ 10 mph +3,5 / +7,0 %). NFL: la regla activa tal cual (≥ 10 mph en dos previsiones) da +12,8 % en 2021-26 (n 321, z 2,51) y +5,9 % en 2007-26 (n 990); ni el cruzado ni la rareza la mejoran.
- **Ligas poco vigiladas** (`../poco_vigilado/`): precios reales de Kalshi 2026 en voleibol, hockey y lacrosse universitarios, Liga Mexicana y béisbol de invierno. 9 reglas, ninguna aprueba. El viaje de noche en autobús (béisbol latino, a favor del local) dio +36,6 % y +21,0 % con 41 apuestas y a ciegas −3,7 % (n 42). Se vigilan poco, pero el margen se come el fallo.
- **Cierre de la oleada:** nueve estudios. Uno aprueba (gran favorito universitario) y otro confirma el viento en contra en campos nuevos.

## Fútbol esport a fondo (1/01/2027) → `../esoccer_directo/`
- **Antes del partido:** 24.741 partidos con cuota real (8/12 a 1/01), 115.680 combinaciones en cuatro mercados. Pasan 17 a ciegas (por azar, de 4 a 14); de las 10 mejores, 8 pierden y ninguna aprueba. Goles reales menos línea: −0,01. Margen 9,9 %. Única pista que sigue positiva en las tres fases: pareja irregular y jugador con 7 o más partidos en 2 h → Más (+7,2, +4,6 y +4,5 %, n 893); congelada para examen en febrero (`examen_futuro.py`).
- **Directo al descanso:** 139.976 partidos 2022-26. Empatado al descanso acaba en empate el 31,5 % en 2026 (Poisson 25,6 %); repetido en todas las épocas y en otra fuente (32,4 % contra 25,2 %, n 1.131). El que pierde marca en la 2.ª parte unos 7 puntos más de lo calculado. Sin cuota en directo gratuita no se puede saber si da dinero: tabla de cuotas mínimas en la app (Comprobar).
- **Trampa:** las cuotas minuto a minuto de un repositorio público daban «Más» +33 %. Su programa solo guardaba la última vez que salía cada línea, así que miraban al futuro. No valen. TotalCorner tiene barrera contra programas: no se usa.
- **Dos fallos nuestros arreglados:** el grabador apuntaba el resultado al revés cuando entraban varios a la vez (daba un falso +50 %), y el comité diario se cancelaba solo todos los días.

## Viento en contra: 15 sedes más (1/01/2027) → `../campos14/`
- Orientación leída en fotos aéreas del USGS. A ciegas: **+29,5 % (n 60, 69,5 %, z 2,82)**; girado 90° −4,0 y −3,0 %. Total: 318 apuestas, 119 campos, +29,1 %, z 5,69. Ojo: 53 de las 60 caen en días ya usados; en días nuevos solo hay 7 (−19,9 %).
- El motor vigila 115 campos. Calendario: +177 €/mes prudente (+2.128 €/año), +598 € si se repitiera el pasado. El viento de la NFL baja su cifra «del pasado» de 14,3 a 12,8 % por la comprobación con GFS.

## APROBADO: viento en contra y frío sumados, béisbol universitario → Menos (1/01/2027) → `../suma_tiempo/`
- Viento raro / 10 mph + temperatura rara / 7,8 °C ≤ −1 sin que ninguna llegue sola. +26,7 % (n 234, z 4,71), 2026 a ciegas +19,6 % (n 54, z 1,90); con las normales del motor +17,8 % (n 239, z 3,23). Pasa los siete intentos de tumbarla. Décimo método: BEISBOL_SUMA, 50 €.
- Las dos líneas juntas en baloncesto y fútbol americano: 13 variantes, 0 aprueban.
- Calendario: +195 €/mes prudente (+2.344 €/año, 94 de 100 años en verde), +671 € si se repitiera el pasado.

## Más dinero al mes: cuatro estudios (1/01/2027, tarde)
- **Cuándo apostar en el universitario:** apertura frente a cierre, mismos partidos: viento en contra +32,7 / +27,2 % (n 186), frío raro +30,5 / +23,9 % (n 86), suma +30,0 / +24,2 % (n 146). El aviso pasa de 14 a 30 horas antes.
- **MLB, cada campo aprende su viento** (`../mlb_campo_propio/`): Menos +8,4 % (n 847, z 2,68), falla la prueba de media carrera peor (−2,7 %): papel. Más no mejora al índice activo. Todo sumado (árbitro, estadio, equipos, línea): peor.
- **Corea y Japón** (`../asia_raro/`): el tiempo raro mueve las carreras (+0,10 por °C, z 6,0; cúpulas 0). Examen con precios en 2027.
- **Pretemporada MLB, suma** (`../suma_primavera/`): +8,9 % (n 157, z 1,22), 2024-25 en negativo: papel.

## Subida automática del importe y cuota alta con antelación (1/01/2027, noche)
- **Subida automática** (`../calendario_2027/ascenso.py`, `radar-betfair/src/vigilante.mjs`): un método con dinero pasa de 50 a 100 € cuando lleva ≥ 40 apuestas reales con z ≥ 1 frente a 0 (y CLV no negativo si se mide). Simulado con la ventaja prudente y su duda: 194 → 251 €/mes; percentil 10 del año 429 → 512 €; 94 de 100 años en verde en los dos casos.
- **Cuota alta con días de antelación y cerrar antes** (`../recorrido_cuota/`): partidos de Polymarket 245 variantes, 0 pasan; futuros de Polymarket 154 + 16 con orden puesta, 0 pasan; el NO, +0 a +1,7 %. Bet365 fútbol, cuota ≥ 15 y ≥ 3 % sobre la media del mercado, cerrando antes de empezar: +12,1 % (n 239, z 5,6; ciego +7,1 %), pero −0,9 % con la cuota un escalón peor: papel.

## Línea alta en el béisbol universitario: muy prometedora, EN PAPEL hasta 2027 (1/01/2027) → `../suelo_cero/`, `../linea_rara/`
- Suelo del cero (lo que paga en el fútbol americano universitario) en béisbol universitario y fútbol: 0 de 6.
- De ahí sale que la línea alta universitaria se queda por encima de la realidad. Línea ≥ 13 → Menos: +8,9 / +8,5 %, a ciegas 2026 +4,0 % (n 459, z 1,04): no aprueba sola.
- Línea + temperatura rara + viento raro en una sola cuenta, P ≤ −1 → Menos. Cada año calculado sin usar ese año: n 981, +22,7 %, z 7,72; sin lo que ya avisan los métodos activos n 648, +20,6 %; a la línea de cierre +20,1 %; media carrera peor +16,7 %. **No es un ciego limpio:** las piezas se eligieron viendo 2024-26. Único examen con partidos nuevos: 2023, n 40, +24,0 %, z 2,39, por debajo de las 60 exigidas. Queda en papel (BEISBOL_FORMULA) con examen escrito para 2027.
- Lo mismo en baloncesto universitario (83.896 partidos): 0 de 12.
- La subida automática a 100 € cuenta ya solo apuestas enviadas con dinero, no las de papel.

## APROBADO: pretemporada de la MLB, línea alta + frío + viento raros en una cuenta → Menos (1/01/2027) → `../linea_rara_primavera/`
- Fórmula universitaria copiada sin tocar un número (solo cambia el centro de la línea). Un solo intento: n 228, **+20,7 %, z por día 3,20**, acierta 63 %; cinco años de cinco en verde; 2024-25 +13,6 %; media carrera peor +13,8 %. Solo Bet365: n 138, +23,5 %. Con las normales del motor n 220, +19,1 %.
- Solo con años anteriores +20,7 % (n 169, z 2,99); sin los 5 mejores días ni los 3 mejores campos +9,0 %; Arizona +26,8 %, Florida +11,6 %; azar, 0 de 1.000.
- Reserva: el viento de esta pretemporada ya se había mirado en estos datos; no hay cuotas de 2026. Activa con 50 € (BEISBOL_PRIMAVERA). Prudente: +4,5 %.
- Cuenta prudente: 195 → 204 €/mes con importe fijo; 251 → 260 € con la subida automática.

## Entrar a cuota alta y retirar antes: NO en Kalshi ni en Polymarket (1/01/2027) → `../recorrido_cuota/`
- La cuota sí baja muchas veces (a 25-50, más de 90 días antes, 52 de 100 llegan a 1,5×), pero la horquilla y las que se pierden se lo comen: −15 a −32 %. Kalshi 0 de 189 y 0 de 36 con orden puesta; el NO, 0 de 27.
- La primera pasada daba +25/+34 % a 3-7 días: era la muestra, ordenada por volumen final. Corregido.

## Cuarta ola: siete agentes (1/01/2027) → `../ola4/`
- **Auditoría de la pretemporada de la MLB:** rehecha desde los datos crudos con programas propios, sale igual (228 apuestas, +20,7 %, z 3,20). Mantener con cambios: importe fijo de 50 € (hecho), línea, cuota y campo guardados en el aviso (hecho), alias del campo de Fort Myers (hecho), revisar en abril la orientación de JetBlue, Scottsdale y Sloan. Esperanza realista +5 a +10 %.
- **Corrección de la línea alta universitaria (en papel):** se contaba la apertura a la cuota final. Bien contada, 888 apuestas, +19,9 %, z 6,40; sin lo que ya avisan los activos +16,6 %.
- **Totales poco vigilados:** 33 variantes, 0 aprueban. La línea extrema solo falla en el béisbol sin vigilancia. En la MLB regular, el fútbol americano y el baloncesto está bien puesta. Béisbol de invierno +30 % pero con 17 apuestas: en papel (rama `beisbol-invierno-papel`).
- **Noticias:** 109 variantes, 2 llegan al ciego y fallan. La casa cuenta las bajas antes de cerrar. La MLB no guarda la hora de las alineaciones (la sonda solo da horas posteriores al inicio): cerrado.
- **Fútbol mundial:** 112 variantes, 5 al ciego, 0 aprueban. En papel, goles totales a la apertura (examen 1/10 y 31/12/2027).
- **Estudios mundiales:** 61 hallazgos nuevos catalogados, 22 variantes, 0 aprueban. En papel, Menos en la MLB si el cierre patronal acorta la pretemporada.
- **Directo:** 79 variantes, 0 aprueban. La regla activa del descanso gana casi todo con 10 puntos o menos de diferencia (+10 a +22 %, frente a entre −1 y +6 %): en papel, la diferencia se guarda en cada aviso.
- **Cierre patronal de la MLB desde el 2/12/2026:** tres métodos (pretemporada, calor y vuelo) suman 518 de los 2.450 € anuales de la cuenta prudente. Sin MLB, 161 €/mes en vez de 204.
- **Dónde está cada apuesta** (`radar-betfair/src/donde.mjs`): no hay fuente gratis con el catálogo de Bet365 España; el aviso dice si lo normal es que esté o si puede faltar.
- **Polymarket y Kalshi:** 7.744 variantes (3.841 con muestra), 33 al ciego, 0 aprueban. Los monederos buenos existen (1 millón revisados; en directo +6 a +10 % a su precio), pero copiarlos un minuto después cuesta 3,7 puntos y queda en +0,5 %. Bet365 sigue a Polymarket en fútbol (63-66 % de las veces), menos que el margen. Dos reglas congeladas que solo valdrían dentro de Polymarket: no se siguen, porque allí no se apuesta. Aviso: las posiciones publicadas (`pos_*`) solo cubren 103.000 de 267.000 partidos; ningún método activo las usa.
- **Privacidad:** 90 programas se presentaban ante otras webs con el nombre del proyecto; ahora usan uno genérico.
- **Importe según la fuerza de la señal** (`../ola4/importe/`): una prueba conjunta de los once métodos. La mitad fuerte gana 1,6 puntos MENOS que la débil (z −0,69; se pedía +2). No se suben importes por fuerza. Con el mismo dinero de más, repartir por igual da +3.636 €/año y 100 € solo en las fuertes +3.444 €. En papel: frío raro ≥ 8,7 °C por debajo (1/07/2028) y descanso con modelo + ½ trío ≥ 3,15 (15/04/2028).
- **Cuándo apostar en la MLB:** calor +5,3 % a la apertura y −0,1 % al cierre (z 3,7); vuelo +5,6 / +2,9 % (z 2,0). Los dos avisan ahora hasta 32 h antes (antes 22 y 26): en cuanto haya línea y previsión.
- **Escalera:** la línea normal deja más euros con las ganancias pasadas; con los aciertos prudentes casi no hay diferencia (+2,7 frente a +2,9 %). La segura acierta 71 de cada 100 y deja el 63 % de los días en verde (normal: 59 y 54 %). Se mantiene la segura primero.
- **Ampliar lo que ya gana** (`../ola4/ampliador/`): 4 exámenes sin tocar cortes, 0 aprueban. Árbitros con 5 a 14 partidos de historia +6,5 % (n 118, z 0,75) y sin mínimo +13,7 % (n 191, z 1,97, visto después): en papel, examen con 60 nuevas hacia enero de 2028. Viento en campo ajeno −5,8 % (n 28), techo móvil de la MLB −0,9 % (n 269), pista sin marcar +5,3 % (n 29). Campos propios sin orientar: quedan USC y Utah (campos nuevos, sin foto fiable) y una docena con menos de 8 partidos en tres años. Vía casi agotada.
- **Fallos del motor arreglados:** Kennesaw State tenía el campo de otra universidad a 640 km; el frío raro en campo neutral sin sede tomaba la ciudad del local; dos árbitros tenían la ficha partida por un doble espacio; la NFL con viento se queda ahora con la primera línea válida del marcador y, si falta, la busca en la ficha de cuotas.

## Ola 5 (1-2/01/2027): deportes rápidos, otras casas y revisión
- **Fútbol esport, jugadores que empatan** (`../ola5/esoccer/`): propensión estable por jugador (2025 a 2026, correlación +0,79; 18 de 18 trimestres). Diciembre a ciegas: tercio alto 29,6 % frente a 20,1 % (z 3,77). Repetido con otra cuenta (solo tasas de empate, sin modelo): 31,0 % (n 487) frente a 21,1 % (n 942). Solo en Battle de 8 minutos. Examen congelado con 600 partidos desde el 2/01/2027. No hay cuota gratuita del empate: footystats responde 403 a programas y se deja. Cuotas mínimas en Comprobar.
- **Fútbol esport en directo, mapa de la 2.ª parte:** 619 hechos; quien va ganando afloja. El total par no se confirma (54,2 % en diciembre). Más/Menos con cuota real en parejas de índice alto, −9,9 %.
- **Tenis de mesa en directo** (`../ola5/mesa/`): 116 variantes con 370.000 operaciones de Kalshi durante el partido; 4 llegan a ciegas y se quedan entre −3,2 y +1,1 %. Hecho nuevo: quien iba 2-0 y pierde el 3.º gana el 4.º el 56,7 % frente a 53,4 % (17.115 casos, z 4,1); compensaría a 1,75.
- **Otras casas** (`../ola5/casas/`): quien ya compara Bet365 y Betfair gana un 1,3 % de cuota con Bwin (2026-27) y un 1,0 % con William Hill (2024-25), a cuotas 1,60-2,60 de fútbol. Comparar no vuelve buena una apuesta mala.
- **Revisión del sistema** (`../ola5/revision/`): ocho fallos demostrados y arreglados el 2/01/2027. El más caro: el aviso del descanso usaba la línea de ESPN, que al empezar el descanso suele ser la vieja; con 3 puntos o más de diferencia acertaba más Kalshi en 39 de 60, y 3 de los 4 avisos enviados no cumplían con la línea buena (pagaban 1,34-1,41 y se pedía 1,49). Ahora manda Kalshi si se aparta 2 puntos o más y, con ESPN sola, se espera a la segunda foto. Además: viento de la NFL (enviar antes de apuntar, repetir si falla la previsión), reloj que repite lo que acaba mal, subida a 100 € solo con precio confirmado, béisbol universitario que avisa aunque ESPN no publique línea (en feb-mar de 2026 no dio ninguna de 2.825), cierre del día a las 4:00 de Nueva York y partidos no jugados como devueltos. 43 de 43 resultados liquidados, correctos.
- **Adelantador** (`../ola5/adelantador/`): muestra nueva de la MLB con cuota de SALIDA de Bet365 y otras cinco casas, 2021 a agosto de 2025. **BEISBOL_VUELO deja de jugarse** (papel): −4,8 % en 410 apuestas, y −5,7 % en 337 rehecho desde cero con las normales del motor (7.049 partidos; el resto de «Más», −7,8 %). Ganaba hasta 2019 y con las aperturas de ESPN BET de 2025, que se apartan 1 carrera o más de Bet365 en el 49 % de los partidos. CALOR sigue: +8,7 % en 2022-23 sin mirar, +3,5 % en 2021-25 con Bet365 (ventaja prudente de 5 a 3,5 %). PRIMAVERA confirmada: +19,0 % (n 197, z 2,77), con Bet365 +14,2 %. Campo propio → Menos: +22,8 % en 2022-23 (n 149, z 3,45), falla con media carrera peor: papel hasta el 30/06/2027. Cuenta prudente: de 204 a 186 € al mes.
- **Mejor cuota entre casas** (`../ola5/mejorcuota/`): 464 reglas de «la casa que se aparta», 0 aprueban (en EE. UU. el ciego se quedó en 5 apuestas; no se recorta). William Hill en el 1X2, en vigilancia (114 a ciegas, z 1,41). Comparar dos casas sí suma: +0,60 € por 50 € en la MLB y hasta +1,28 € en el universitario (techo: ESPN no guarda la hora). Los avisos de béisbol y NCAAF ya mandan mirar las dos.
- **Baloncesto esport** (`../ola5/ebasket/`): 5.824 partidos de NBA 2K; cansancio, orden y cruces no añaden nada. Precios en directo de Kalshi (baloncesto y fútbol esport, con empate) en descarga; protocolo de 54 variantes escrito antes de verlos, ciego desde el 12/12.
- **Deportes rápidos** (`../ola5/rapidos/`): 16 deportes, 15.850 partidos y 182.836 mercados de Smarkets (9/12-1/01), 2.642 variantes, 0 aprueban (tres llegan al ciego y cambian de signo). Los mercados de un mismo partido encajan al 97,8 %. Arreglo: el registro guarda ahora la hora real de cada precio (`h`), porque una foto grande tardaba hasta 35 min. Ojo: una selección sin resultado es PERDIDA, no «sin dato».
- **Baloncesto esport con precio real** (Kalshi, 7.876 partidos, 7/10-1/01): 0 de 54 aprueban. La más cercana, comprar al que gana por 9+ tras el primer cuarto: ENTRENO +3,4 %, ELEGIR +2,5 %, CIEGO +2,8 % (n 214, z 0,92); repetida aparte, +2,9 % (n 800, z 1,84). Papel, una mirada con 800 partidos nuevos. Comprar al que pierde, siempre mal. Arranque lento → Menos en el resto: 57-65 % sin línea de casa.
- **Baloncesto universitario casa por casa** (`../ola5/mejorcuota/`, 6.756 partidos 2019-24, release `ncaab__espn_casas_2019_24`): 96 reglas de «la casa que se aparta», 0 pasan. Betfair casa paga 1,845 frente a 1,91 con la misma línea (1.560 partidos contra MGM; repetido aparte): los avisos universitarios mandan Bet365 primero. Comparar dos casas: +0,59 € por 50 € en la pista; árbitros y descanso, solo extrapolación.
- **Madden esport** (Kalshi, 3.113 partidos): 38 variantes, 0 pasan al ciego, que sigue sin abrir; horquilla de 21 céntimos antes del partido.
- **Fútbol esport en Kalshi** (`../ola5/ebasket/PROTOCOLO_FUTBOL.md`, 40.840 partidos; Valhalla/Valkyrie, no Battle): 88 variantes, 0 pasan; ciego (desde 12/12) sin abrir. Descanso real en el min 5 (enmienda 2, reloj medido sin mirar ganancias); 5 reglas del min 10, no examinables. Réplica aparte (`prog/verif_futbol.py`): las 15 situaciones del descanso, en negativo. El empate depende del jugador (18,9 % frente a 17,2 % del precio en ELEGIR), pero no cubre horquilla y comisión.

## Ola 6 (2/01/2027): lo que se juega, a fondo
- **Árbitros, uno a uno** (`../ncaab_arbitros/PROTOCOLO.md`, `salida/lista.txt`): la ganancia sale de 10 árbitros. Lista rehecha cada día solo con lo anterior: 2021-26 +17,9 % (n 548, z 4,58) frente a +1,9 % sin ellos; examen escrito antes en 2011-18, +7,6 % (n 646, z 2,10) frente a +1,8 %. ACTIVADO a 100 €; lo demás, en papel.
- **Árbitros, otras ideas** (`../ola6/arbitros/`): 54 variantes, 0 aprueban.
- **Pista y descanso, auditoría** (`../ola6/baloncesto/`): sin fallos; +8,8 % a 1,60 y +4,7 % a 1,49.
- **Tenis de mesa con cuota de Bet365** (`../ola6/mesa/`): 39.270 cuotas, 6.536 partidos, 1.473 con resultado; 73 variantes, 0 pasan; ciego sin abrir. Favorito: 63,3 % según el precio y 64,3 % real.
- **Primer escalón de los métodos del tiempo** (`../ola6/escalones/`): cambian 2 de 7 (viento en contra y pretemporada, a +1). **Fallo en el calor de la MLB:** con total entero redondeaba hacia abajo también para el «Más»; corregido (9 → 9,5) y la ventaja prudente baja de 3,5 a 1,6 %.
- **NBA, árbitros uno a uno** (`../ola6/nba_arbitros/`): 56 variantes, 24.842 partidos, 0 pasan; ciego sin abrir. El árbitro repite estilo (faltas +0,71) pero no ganancia (−0,02). En el universitario sí se repite algo (+0,10 a +0,32; `../ncaab_arbitros/lista_dura.py`).
- **NBA, bajas y valor de cada jugador** (`../ola6/nba_bajas/`): 24.741 partidos, 60 variantes + la regla 61. Hándicap: el cierre ya cuenta la baja entera (quedan 0,05 ± 0,06). Total: se queda corto (0,47 por punto). Dos reglas llegan al ciego y ninguna aprueba: +1,4 % (n 857, z 0,44) y regla 61, +9,4 / +6,7 / +3,7 % (n 551, z 0,94; se apaga desde 2022, `diag61.py`). La idea pasa al universitario y la WNBA (`ncaab_bajas`).
- **NBA, estudios del mundo y mercados especiales** (`../ola6/nba_mundo/`): 53 ideas nuevas, 0 pasan; ciego sin abrir. Tabla de cuotas mínimas de especiales (`especiales.csv`). Comprobado aparte (`verif_cuartos.py`): cuarto con más puntos en 2025-27, 3.º 27,8 % y 4.º 17,1 % (en 2015, 23 y 23 %). Sin cuota guardada de esos mercados: no hay aviso.
- **NBA en directo, total por cuartos** (`../ola6/nba_directo/`): 60 variantes con precio real por minuto (1.515 partidos); 1 llega al ciego. Primera señal del partido con ritmo, faltas y árbitros en el 10 % más extremo: +9,1 / +9,5 / **+9,4 % a ciegas** (n 201, z 1,19; pedía 2). Todo junto n 579, z 2,19. Rehecho aparte. Lo prudente, +5 %; con la línea un punto peor, −4 %. PAPEL: examen 1/07/2027. Los triples con suerte y las colas de prórroga, cerrados.
- **NBA, proyección completa por jugador** (`../ola6/nba_props/`): 155.810 líneas de Kalshi, 60 variantes, 0 pasan; Kalshi acierta algo más que el modelo. «Más» de 30+ puntos y dobles-dobles, −25 %. Contra DraftKings 2025-27, «Menos» con modelo × cuota ≥ 1,05: +2,2 % (n 8.242, z 1,87), y no crece al exigir más (≥ 1,10: +1,8 %). Papel PP1 y PP2 con cuotas con hora segura desde el 2/01 (`nba-cuotas-papel.yml`, rama nba-cuotas-papel); examen en abril.
- **Bajas en el universitario** (`../ola6/ncaab_bajas/`): 83.695 partidos, 60 variantes, 10 al ciego (k = 10, z ≥ 2,81). **R61≥3 (total, efecto de quien falta ≥3 puntos): +10,4 / +17,9 / +11,8 % a ciegas (n 567, z 3,05): supera**, 19 de 20 temporadas en verde, azar 0 de 1.000. PERO usa quién no jugó. Versiones jugables con el quinteto (`PROTOCOLO_QUINTETO.md`): Q +3,1 % (no); W≥3 +12,4 % (z 2,11, pedía 2,24: no llega); W≥2 +7,5 % (mirada después). Al descanso la línea ya lo recoge. Papel y registro de la hora de cada baja desde el 2/01; examen 7/04/2027.
- **Universitario en directo** (`../ncaab_vivo/`, estudio en `../ola6/vivo_ligas/`): previsión con ritmo, faltas y árbitros frente a la línea viva en los minutos 10, 20 y 30. **Examen directo +7,2 % (n 1.341, z 3,32; pedía 2,24): APROBADA.** Casas 2007-21 al descanso +7,2 % (n 7.225, z 6,67). Solo se avisa el 5 % más fuerte (+8,9 % en casas, +14,1 % en Kalshi). Activa desde el 2/01/2027, 50 €. Femenino +10,5 % (n 135, no llega), WNBA −6,3 %.
- **Gol en la 1.ª parte por liga, equipos y remates en vivo** (`../ola6/primera_mitad/`, petición del dueño del 2/01/2027): 50 variantes a precio real, 0 pasan, ciego sin abrir. Lo mejor pronosticado (1 % de 45.970 partidos a ciegas) acierta el 80 %. 0-0 al 20 con 8-9 remates, 57 % (media 53 %); al 30 con asedio, 44 % (media 39 %). Polymarket en directo: el precio ya cuenta los remates. Smarkets antes de empezar, 173 competiciones: ligas ≥ 74 %, precio 78,7 % y real 80,3 %, −3,3 / +2,2 %. Sin probar: ligas pequeñas en directo con remates y precio → registro propio desde el 2/01 (`primera_mitad/registro.mjs`, rama primera-mitad-vivo), examen 12/04/2027 con 5 reglas congeladas.
