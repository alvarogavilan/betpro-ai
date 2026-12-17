# Registro mundial de ventajas «tipo viento NFL» (17/12/2026)

Revisión de literatura académica, repositorios públicos, blogs técnicos y libros sobre factores estructurales, físicos o de
comportamiento que el precio de cierre podría no descontar. **Aquí no hay backtests**: solo el registro, el cruce con lo ya
probado (`scripts/comite/exploracion_8dic/RESULTADOS.md` y la lista del comité) y un plan de prueba para las 10 mejores ideas
sin probar.

**Cómo se hizo.** 45 búsquedas web (SSRN/RePEc/IDEAS, arXiv, NBER, PMC, Journal of Sports Economics, IJF, JQAS,
Management Science, tesis, Data Golf, Tennis Abstract, Action Network/PFF/VSiN como fuentes secundarias), 26 búsquedas de
repositorios en la API de GitHub y lectura de 2 repositorios con backtest publicado. En total **≈ 150 fuentes distintas
consultadas** y **72 entradas** en el registro.
Limitaciones: arxiv.org no resuelve desde este contenedor (los datos de arXiv salen del resumen indexado por el buscador, no del
texto completo); la API de GitHub solo deja leer los repositorios de la sesión (los demás se leyeron como página web pública);
Pinnacle Betting Resources no salió en el buscador. No se ha consultado ningún asistente de IA: solo fuentes primarias.
Los efectos «publicados» son los que da cada fuente; las cifras de prensa o blogs (marcadas *secundaria*) no son resultados revisados.

Leyenda «¿Probado?»: **sí** = ya pasó por el comité (se indica el resultado); **parcial** = se probó algo cercano pero no la idea
concreta; **no** = nunca se probó. Prioridad: **A** = probar ya (efecto plausible hoy, datos y precio a mano); **B** = probar si hay
tiempo o solo en papel (falta precio histórico o n pequeña); **C** = descartar o solo como contexto.

## 1. Tiempo, luz, aire y físico del recinto

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Mal tiempo (viento, lluvia, calor) → el total NFL está alto | NFL total | [Borghesi, Applied Financial Economics](https://ideas.repec.org/a/taf/apfiec/v18y2008i12p947-953.html) | 2008 | 1984-2004; estrategia con el tiempo previsto supera el 52,38 % fuera de muestra | Sí (solo el viento) | **sí: EN USO** (viento ≥10 → menos, +13,6 % a ciegas) | nflverse, Open-Meteo | Total de puntos | — |
| 2 | Ventaja local con frío extremo frente a visitante de clima cálido o domo | NFL hándicap | [Borghesi, J. Economics & Business (nota UF)](https://archive.news.ufl.edu/articles/2004/06/weather-plays-major-role-in-outcomes-in-sport-and-financial-arenas.html) | 2007 | Local con frío muy por debajo del habitual del visitante: +1 a +4 pts sobre lo esperado; local no favorito rentable | Dudoso (la ventaja local general bajó) | **parcial** (frío solo en totales; nunca diferencia de clima en hándicap) | nflverse (temp, techo, equipos), Open-Meteo, clima medio de cada ciudad | Hándicap | **A** (barato, pocas variantes) |
| 3 | Tiempo en NCAAF (3 variables) → totales | NCAAF total | [Salaga y Howley, Applied Economics Letters](https://econpapers.repec.org/RePEc:taf:apeclt:v:31:y:2024:i:8:p:779-782) | 2024 | El tiempo predice el total y no mueve la línea; estrategias rentables | No (en nuestros datos) | **sí: no** (NCAAF viento) | — | — | C |
| 4 | Nubosidad: con cielo despejado hay deslumbramiento, más ponches y menos bateo | MLB total, ponches | [Kent y Sheridan (JQAS, vía CBS)](https://www.cbsnews.com/news/batters-do-better-on-cloudy-days-study-finds) · [DOI JQAS](https://www.sciencegate.app/document/10.2202/1559-0410.1045) | 2010 | 35.000 partidos, 21 estadios, 1987-2002: con nubes, promedio .259→.266 (local); ~0,5 ponches más por partido con cielo despejado; varía por estadio | Desconocido: el mercado mira viento y temperatura, no nubes | **no** (mlb_fisico probó viento, T, densidad, humedad, lluvia y techo; nubes no) | StatsAPI (día/noche, techo), Open-Meteo `cloudcover` horario (histórico y previsión archivada) | Total de carreras; Ponches del lanzador | **A** |
| 5 | Crepúsculo y sombras: más «swing and miss» en partidos que empiezan al atardecer | MLB total, ponches | [Swings and Takes (blog)](https://swingsandtakes.substack.com/p/t-mobile-park-after-dark?r=1d5107) · [Baseball Prospectus (en contra)](https://www.baseballprospectus.com/news/article/54487/expanding-the-zone-do-shadows-affect-postseason-play) | 2019-2025 | Blog: +10 % de fallos tras la puesta de sol, +17 % en crepúsculo civil (p<0,05); BP (playoffs 2019): sin efecto en ponches | Sin consenso | **no** | StatsAPI (hora de inicio), cálculo de la posición del sol, orientación de estadios (ya en `orientacion_estadios.json`) | Total de carreras; Ponches | **A** |
| 6 | Contaminación (CO, PM2,5) → peores decisiones del árbitro de home | MLB | [Archsmith, Heyes y Saberian, JAERE](https://www.journals.uchicago.edu/doi/10.1086/698728) | 2018 | +1 ppm de CO en 3 h → +11,5 % de errores del árbitro; +10 µg/m³ de PM2,5 → +2,6 % | Física, no arbitrable por el mercado salvo que lo mire | **no** | Open-Meteo Air Quality (CAMS: Europa desde 2013, global desde ~2022), StatsAPI | Total de carreras | B |
| 7 | Contaminación → menos rendimiento de futbolistas (pases) | Fútbol | [Lichter, Pestel y Sommer, Labour Economics](https://econpapers.repec.org/RePEc:eee:labeco:v:48:y:2017:i:c:p:54-66) | 2017 | Bundesliga 1999-2011: PM10 reduce los pases; más en veteranos | Desconocido | **no** | Open-Meteo Air Quality (Europa 2013+), football-data | Más/menos 2,5 | B |
| 8 | Viento en el campo de tiro según la hora de salida (como las olas del golf) | Biatlón | [realbiathlon (blog)](https://www.realbiathlon.com/blog/index.php/tag/weather/) · [CBC](https://www.cbc.ca/1.6336248) | 2020-2022 | Viento máximo y cambios de viento son lo que más baja la puntería; la dirección no importa | Sin estudio de mercado | **no** | API pública del datacenter IBU (biathlonresults.com: salidas, tiros), Open-Meteo horario | Cara a cara, Top 3/6/10, Ganador | **A** (temporada en curso) |
| 9 | Compensación de viento de la FIS insuficiente en saltos | Saltos de esquí | [Aldrin, JQAS](https://ideas.repec.org/a/bpj/jqsprt/v11y2015i4p231-245n3.html) · [Pietschnig et al., PLOS ONE](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7446911/) · [Virmavirta y Kivekäs, J. Biomech.](https://jyx.jyu.fi/jyx/Record/jyx_123456789_80866) | 2015-2022 | 80 concursos: la compensación de viento en contra debería ser +48 % y la de cola +22 %; la mala compensación crece con viento variable | Vigente (fórmula sin cambios conocidos) | **no** | Resultados FIS públicos (puntos de viento y puerta por salto), Open-Meteo | Cara a cara, Ganador, Top 3/10 | **A** (temporada en curso) |
| 10 | Dorsal alto + nieve que se ablanda con calor | Esquí alpino | [Frontiers in Sports](https://www.frontiersin.org/articles/10.3389/fspor.2022.858123/full) · [dlib.si (eslalon)](https://dlib.si/stream/URN:NBN:SI:WEB-OTEYBRXJ/fa824b3a-322e-49d0-92da-1c1097e43d7c/PDF) | 2022 | 15 temporadas de gigante: el dorsal pesa en tramos empinados; con calor la pista se degrada antes | Vigente | **no** | Resultados FIS (dorsal, tiempos), Open-Meteo (temperatura, nubes) | Cara a cara, Top 3/10 | B |
| 11 | Velocidad real de la pista por torneo y año (no solo la superficie) | Tenis total de juegos, tie-break | [Tennis Abstract, Surface Speed](https://www.tennisabstract.com/reports/atp_surface_speed.html) · [2025](https://www.tennisabstract.com/cgi-bin/surface-speed.cgi?year=2025) | 2016-2025 | Índice por torneo según los aces; pistas lentas suben juegos (secundaria) | Desconocido | **no** (tenis físico probó altitud, indoor, calor, viento; no velocidad por torneo) | Sackmann (aces por partido → índice propio de años previos), Polymarket total de juegos (operaciones reales) | Total de juegos; Habrá tie-break | **A** |
| 12 | Estadio de fútbol americano en baloncesto (fondo lejano) → peor tiro | NCAAB Final Four | [FiveThirtyEight](https://fivethirtyeight.com/features/the-dome-effect-isnt-real-the-nrg-effect-is-complicated) · [Action Network](https://www.actionnetwork.com/ncaab/final-four-shooting-football-stadiums-over-under-betting) | 2016-2024 | Las casas ya bajan ~4 pts; 538 dice que es el rival, no el recinto | Probablemente sobreajustado | **no** | ESPN (recinto), SBR NCAAB | Total | C (3 partidos al año) |
| 13 | Nubes y swing en críquet | Críquet carreras 1.ª entrada | [Sheffield Hallam (phys.org)](https://phys.org/news/2012-05-cricket-theory.pdf) · [The Conversation (scroll.in)](https://scroll.in/field/752759/scroll_in) | 2012-2015 | Humedad: sin efecto; nubes: hipótesis sin prueba | No probado en la literatura | **no** | cricsheet, Open-Meteo | Carreras 1.ª entrada | C |
| 14 | Lluvia en F1 → más resultados sorpresa | F1 ganador/podio | [Autosport](https://www.autosport.com/f1/news/belgian-weather-key-to-bets-5038117/5038117/) | — | Solo anécdotas | — | **no** | Jolpica/Ergast resultados, Open-Meteo, Polymarket F1 (operaciones) | Ganador, Podio | C |
| 15 | Viento en AFL/NRL/rugby | Totales | (prueba propia) | 2026 | Efecto físico sí; hándicap no | — | **sí: no** (sin total histórico) | — | — | — |
| 16 | Viento en MLB (Wrigley) | MLB total | (prueba propia) | 2026 | Wrigley +10 % fuera de muestra, no aprobado | — | **sí: papel** | — | Total de carreras | — |
| 17 | Olas de salida en golf | Golf R1 | (prueba propia) | 2026 | Efecto z 4; precio sin ventaja demostrable | — | **sí: papel** | — | Líder R1, Top 5/10 R1 | — |

## 2. Cuerpo, viajes y calendario

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 18 | Jet lag hacia el ESTE (no al oeste) en MLB; los lanzadores con jet lag conceden más jonrones | MLB ganador, total | [Song, Severini y Allada, PNAS](https://pmc.ncbi.nlm.nih.gov/articles/PMC5307448) | 2017 | 46.535 partidos 1992-2011, 4.919 casos ≥2 h: local que vuelve al este −3,5 % de victorias (≈ la ventaja de campo) | Desconocido en el mercado | **no** en MLB (sí en NBA/NHL/tenis: no) | StatsAPI (calendario, estadios, husos), SBR 2010-21, ESPN/Kalshi 2022-26 | Ganador; Total de carreras | **A** |
| 19 | Ritmo circadiano: equipos del Pacífico de noche | NFL hándicap | [Smith et al. (PMC, 2013)](https://pmc.ncbi.nlm.nih.gov/articles/PMC3825451) | 1997/2013 | 106 partidos nocturnos: el oeste cubre el 66 % | Probablemente arbitrado | **sí: no** (falla el ciego, +10,3 %, n 97) | — | — | — |
| 20 | Jet lag MLB (estudio clásico) | MLB | [Scientific American](https://www.scientificamerican.com/article/out-of-the-zone-jet-lagge/) | 2009 | 24.121 partidos 1997-2006: cruzar 3 husos → hasta 60 % de derrota | Ver #18 | **no** | Ver #18 | Ganador | (con #18) |
| 21 | Rival con jet lag al oeste, campeón la semana anterior, zurdo en hierba | Tenis | (prueba propia) | 2026 | Efecto a cuota justa; no cubre el margen | — | **sí: no** | — | — | — |
| 22 | Back-to-back, portero suplente, husos, altitud | NHL | (prueba propia) | 2026 | — | — | **sí: no** | — | — | — |
| 23 | Descanso, viajes, altitud, 4 en 6, giras | NBA/NCAAB | (prueba propia) | 2026 | El cierre lo descuenta | — | **sí: no** | — | — | — |
| 24 | Descanso, parón, Europa entre semana, Ramadán, ascendidos… | Fútbol | (prueba propia) | 2026 | 315 variantes | — | **sí: no** | — | — | — |

## 3. Árbitros

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 25 | Más errores arbitrales cuando la diferencia del hándicap es pequeña | NBA | [Belasen, Belasen y Olbrecht, JSE](https://econpapers.repec.org/RePEc:sae:jospec:v:26:y:2025:i:8:p:913-935) | 2025 | % de llamadas erróneas distinto según el hueco de la línea | Integridad, no explotable | **parcial** | — | — | C |
| 26 | Sesgo local de los árbitros NBA (bajó tras la COVID) | NBA | [Pelechrinis, arXiv](https://arxiv.org/abs/2210.13687v1) | 2022 | Sesgo local, mayor en eliminatorias, reducido desde 2020 | Reducido | **sí: no** (trío arbitral NBA) | — | — | — |
| 27 | Trío arbitral de pocos tiros libres → menos | NCAAB total | (prueba propia) · [BettingPros (seguimiento)](https://www.bettingpros.com/nba/referee-report/) | 2026 | Falla el ciego 2018-21, gana 2021-27 | — | **sí: no aprueba (mejor pista)** | — | Total | (papel) |
| 28 | Equipo arbitral NFL (muchas faltas → menos) | NFL total | [Sharp Football Analysis](https://www.sharpfootballanalysis.com/betting/nfl-referee-assignments-penalty-trends-betting-impact/?mm-view=app) | — | Rachas de prensa (Cheffers 11-1 al menos en eliminatorias), sin control | — | **sí: no** (comite_nfl, «árbitro») | — | — | — |
| 29 | Árbitro principal MLB y fútbol | MLB, fútbol | (prueba propia) | 2026 | Sin efecto | — | **sí: no** | — | — | — |

## 4. Cambios de reglas o de régimen (el mercado tarda en recalibrar)

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 30 | Reloj de lanzamiento y prohibición del shift (2023): las casas no subieron los totales al principio | MLB total | [ESPN Chalk](https://africa.espn.com/chalk/story/_/id/36008155/oddsmakers-bettors-trying-gauge-impact-new-mlb-rules) · [Rotowire](https://www.rotowire.com/baseball/article/mlb-betting-trends-getting-ahead-of-the-mlb-betting-markets-by-betting-the-over-71419) | 2023 | Prensa: el mercado tardó semanas en meter la subida de carreras (secundaria) | Episodio pasado; la idea general sigue | **no** | ESPN/Kalshi 2023, Retrosheet | Total de carreras | B (meta-prueba, #33) |
| 31 | Más tiempo añadido (2023-24) → más goles al final | Fútbol más/menos | [Premier League / Opta](https://www.premierleague.com/en/news/4437338/opta-analysis-of-why-more-late-goals-are-being-scored-in-2025-26-premier-league-season) | 2023-2026 | Récord de goles en el añadido 2025-26; 7 de los 10 goles más tardíos desde 2023-24 | Puede seguir (directo) | **no** (sí el más/menos 2,5 por liga en general) | football-data (B365 cierre 2,5), martj42/ESPN minutos de gol | Más/menos 2,5; Gol después del min. 80 (directo) | B |
| 32 | Patada inicial nueva (2024) y touchback al 35 (2025) | NFL total | [VSiN](https://vsin.com/nfl/how-have-the-new-nfl-kickoff-rules-impacted-scoring-and-field-position/) | 2024-2025 | Total medio 43,1 (2023) → 44,6 (2024) → 44,8 (2025); efecto pequeño | Absorbido | **no** | nflverse | Total | C |
| 33 | **Meta-regla**: tras un cambio de reglamento o de nivel goleador de toda la liga, el total va por detrás N semanas | Varias | combinación de #30-#32 y #35 | — | Cada cambio es una sola observación | — | **parcial** («inicio de temporada» probado; cambio de reglas no) | football-data 22 ligas, nflverse, SBR | Totales | B |
| 34 | Partidos sin público (COVID): las casas tardaron en quitar la ventaja local | Fútbol 1X2 | [Winkelmann, Deutscher y Ötting, Applied Economics](https://ideas.repec.org/a/taf/applec/v53y2021i26p3054-3064.html) | 2021 | Bundesliga 2014/15-2019/20 (football-data): estrategia rentable tras el parón | Arbitrado (ya no hay partidos sin público) | **no aplica** | — | — | C (lección: el mercado tarda ante cambios bruscos) |
| 35 | Porteros retirados antes y más goles a puerta vacía | NHL total, puck line | [FiveThirtyEight](https://fivethirtyeight.com/features/nhl-coaches-are-pulling-goalies-earlier-than-ever) · [Daily Faceoff](https://dailyfaceoff.com/news/how-empty-net-goals-have-changed-the-nhl) · [Vegas Slots (prensa)](https://www.vegasslotsonline.com/news/2022/05/05/new-nhl-pulling-the-goalie-early-tactics-hit-sportsbooks-hard-in-over-betting/) | 2022-2025 | 7,0 % de los goles a puerta vacía (2,4 % en 2005-06); récord de 477 en 2021-22 | Probablemente ya en la línea; quedan entrenadores más agresivos | **no** | NHL API (jugada a jugada: momento de retirar al portero por entrenador), minmaxxxer 2025-27, SBR hasta 2022 | Total de goles; Puck line −1,5 | B |

## 5. Sesgos de comportamiento antes del partido

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 36 | Las casas sesgan la línea a favor del público (favoritos, locales) | NFL | [Levitt, Economic Journal](https://ideas.repec.org/a/ecj/econjl/v114y2004i495p223-246.html) | 2004 | Margen bruto +23 % por explotar sesgos; ningún apostador más hábil | Débil hoy | **sí: no** | — | — | — |
| 37 | Momentum y valor apertura→cierre, revertidos por el resultado | NBA/NFL/MLB/NHL | [Moskowitz, J. Finance (NBER)](https://conference.nber.org/conf_papers/f92072/f92072.pdf) | 2021 | 120.000 apuestas: efecto 1/5 del de bolsa; no cubre costes | No explotable | **sí: no** | — | — | — |
| 38 | Racionalidad del hándicap NFL | NFL | [Gandar et al., J. Finance](https://scilit.com/publications/c990659542ad56b524e376acaa847c94) | 1988 | Pruebas económicas rechazan la racionalidad | Antiguo | **sí: no** (rachas, reversión) | — | — | — |
| 39 | Local no favorito NFL | NFL hándicap | [Humphreys, Paul y Weinbach, IJSF](https://ideas.repec.org/a/jsf/intjsf/v8y2013i4p294-311.html) · [Cundith](https://www.csus.edu/indiv/v/vangaasbeckk/courses/145/sup/Cundith.pdf) | 2006-2013 | Desaparecido desde los 80 | Arbitrado | **sí: no** | — | — | — |
| 40 | Semana 1 → menos (13,6 % 2000-10) | NFL total | [DiFilippo et al., JSE](https://ideas.repec.org/a/sae/jospec/v15y2014i2p201-211.html) | 2014 | 13,6 % por partido en 2000-2010 | No en nuestros datos | **sí: no** (familia «Semana 1 → menos») | — | — | — |
| 41 | Totales NBA sesgados la 1.ª semana (58,2 % menos) | NBA total | [J. Prediction Markets](https://ideas.repec.org/a/buc/jpredm/v7y2013i2p1-9.html) | 2013 | 2009-2012: 58,2 % de menos en la semana 1 | No en nuestros datos | **sí: no** («inicio de temporada»: ciego +7,1 %, n 314, sin pasar elegir) | — | — | — |
| 42 | Ineficiencia del mercado NFL (hándicap y totales) | NFL | [Shank, J. Economics & Finance](https://link.springer.com/article/10.1007/s12197-018-9431-4) | 2018 | Ambos mercados estadísticamente ineficientes | General | **sí: no** (31 familias) | — | — | — |
| 43 | Totales eficientes en NFL pero no en MLB/NBA/NHL; ruptura en 2020 | Totales EE. UU. | [Tesis U. Nevada Reno](https://scholarwolf.unr.edu/server/api/core/bitstreams/92ea25df-3c08-4dab-99e7-b6cc1ad42f16/content) | 2026 | Ineficiencia de totales MLB/NBA/NHL; ruptura estructural en totales NFL a finales de 2020 | Reciente | **parcial** | SBR | Totales | C (orienta) |
| 44 | Victorias de temporada: el público sobrevalora el año anterior y a los fuertes | NFL/NBA especiales | [Woodland y Woodland, IJSF](https://ideas.repec.org/a/jsf/intjsf/v10y2015i2p160-174.html) | 2013-2015 | Estrategias rentables al más y al menos en NFL y NBA | Desconocido | **no** | Kalshi/Polymarket victorias de temporada 2025-26 (operaciones reales); el histórico de líneas de casas no es gratis y legal | Victorias en temporada regular | B |
| 45 | WNBA: mercado pequeño | WNBA hándicap/total | [Paul y Weinbach, IJFS](https://ideas.repec.org/a/gam/jijfss/v2y2014i2p193-202d35451.html) | 2014 | 2007-2012: eficiencia rechazada al 10 %; reglas simples no rentables | Desconocido (mercado más líquido hoy) | **no** | ESPN API WNBA (resultados y cierre core), Kalshi/Polymarket WNBA | Hándicap, Total | B |
| 46 | Popularidad en Wikipedia («buzz») → error de la casa en la WTA | Tenis WTA | [Stirling (IJF)](https://dspace.stir.ac.uk/retrieve/757c6612-a3eb-4776-bb85-efd91cc0ffaf/1-s2.0-S0169207022001091-main.pdf) · [corrección, arXiv](https://arxiv.org/pdf/2306.01740) | 2022-2023 | 10.000 partidos WTA; la réplica rebaja la rentabilidad | Discutido | **no** | Wikimedia pageviews API (gratis), Sackmann, Polymarket | Ganador | C |
| 47 | Favorito-longshot inverso en la NHL; «menos» en totales NHL | NHL | [Woodland (EMU) FLB](https://commons.emich.edu/accfin_facsch/91) · [Woodland, totales](https://commons.emich.edu/accfin_facsch/92) · [Traugutt, tesis](https://digscholarship.unco.edu/dissertations/502) | 2010-2018 | Eficiente salvo una estrategia marginal | Arbitrado | **sí: no** | — | — | — |
| 48 | Batir el mercado NHL con modelo | NHL | [JQAS](https://ideas.repec.Org/a/bpj/jqsprt/v12y2016i2p87-98n1.html) | 2016 | Modelo con rentabilidad positiva | — | **sí: no** (Elo/porteros) | — | — | — |
| 49 | Favorito-longshot en hándicap asiático y regresiones correctas | Fútbol AH | [Hegarty y Whelan, CEPR](https://repec.cepr.org/repec/cpr/ceprdp/DP17949.pdf) · [UCD WP24/03](https://www.ucd.ie/economics/t4media/WP24_03.pdf) | 2023-2024 | FLB fuerte en AH | Sí, pero dentro del margen | **sí: no** | — | — | — |
| 50 | Casa vs media del mercado (Kaunitz) | Fútbol | [Kaunitz et al., arXiv](https://arxiv.org/pdf/1710.02824) | 2017 | Rentable hasta que limitan la cuenta | Bet365 limita | **sí: no** (desde 2021) | — | — | — |
| 51 | Identidad beneficio-sesgo: el público se inclina por favoritos pero la casa no sombrea | General | [Dmochowski, arXiv](https://arxiv.org/pdf/2609.06739) | 2026 | Margen real ≈ comisión: sin sombreado detectable | — | **no aplica** | — | — | C (confirma: no hay «lado del público» que explotar) |
| 52 | Modelos de AFL frente a las casas | AFL | [MatterOfStats](https://matterofstats.com/mafl-stats-journal/2024/10/7/reviewing-moshplays-2024-squiggle-performance) · [Squiggle](https://squiggle.com.au/models-leaderboard-winners-2018/) | 2018-2024 | Los «Punters» (mercado) igualan o superan a los modelos | Eficiente | **sí: no** | — | — | — |
| 53 | Golf: las casas cargan el margen en los longshots; Bet365 margen ~7 % en duelos | Golf duelos | [Data Golf](https://datagolf.com/how-sharp-are-bookmakers) · [parte 2](https://datagolf.com/how-sharp-are-bookmakers-part-2) · [FLB no es sesgo](https://datagolf.com/fav-longshot-not-a-bias) | 2019-2024 | 106.204 duelos/3 bolas: −3,3 % en Pinnacle, −7 % en Bet365 apostando al azar | Vigente | **parcial** (golf olas) | — | Duelos 72 h / 18 h | C (solo margen) |
| 54 | Golf: el mercado pesa demasiado la forma reciente de ronda a ronda | Golf duelos R2-R4 | [Data Golf (blog de apuestas)](https://datagolf.com/betting-blog-week20) | 2020s | Apostar contra jugadores con R1 muy lejos de su nivel (secundaria, sin cifras) | Desconocido | **no** | ESPN golpes por ronda (ya en golf-olas-datos), Kalshi/Polymarket golf (operaciones reales) | Duelos de 18 hoyos, Top 5/10 tras R1 | B |

## 6. Directo: sobrerreacción e infra-reacción

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 55 | Sobre-inferir con señales débiles, infra-inferir con fuertes | General (apuestas y bolsa) | [Augenblick, Lazarus y Thaler, arXiv](https://arxiv.org/abs/2109.09871) | 2021-2024 | Exceso de volatilidad con información débil; se invierte con información fuerte | Teoría robusta (sesgo cognitivo) | **parcial** | — | Base teórica de #56 y #57 | (marco) |
| 56 | **Líneas de 2.ª mitad que sobrerreaccionan a la 1.ª** (total de la 1.ª muy lejos de su parte → 2.ª mitad en sentido contrario) | NBA, NCAAB, NFL 2.ª mitad | [Action Network (NBA)](https://www.actionnetwork.com/nba/second-half-nba-betting-total-over-under-system-trend-2019) · [PFF (NFL)](https://www.pff.com/news/betting-nfl-2020-best-approaches-betting-second-half-lines) · [UNC Charlotte WP](https://belkcollegeofbusiness.charlotte.edu/economic-working-papers/wp-content/uploads/sites/850/2012/10/wp2016-012.pdf) | 2016-2020 | NBA: 1.ª mitad ≥10 pts lejos de su parte → menos en la 2.ª, +10,2 % desde 2005 (secundaria); NFL: favoritos de 2.ª mitad cubren el 43,5 % | Desconocido; mercado de 2.ª mitad pequeño y fijado casi a mano | **no** (sobrerreacción probada solo antes del partido) | SBR (columnas «2H» de NBA, NFL y NCAAB: comprobar), marcadores por cuartos | Total y hándicap 2.ª mitad (en directo, al descanso) | **A** |
| 57 | Gol sorpresa del no favorito → sobrerreacción corregida en minutos | Fútbol 1X2 directo | [Choi y Hui, JEBO](https://ideas.repec.org/a/eee/jeborg/v107y2014ipbp614-629.html) · [Ötting et al., arXiv](https://arxiv.org/pdf/2108.00821) | 2014-2021 | 2.017 partidos Betfair segundo a segundo: infra-reacción a la mayoría de goles, sobrerreacción a los del no favorito; beneficio pequeño tras comisión | Corrige en minutos | **parcial** (laboratorio directo: mercados de goles; 1X2 tras gol sorpresa no) | Polymarket operaciones reales 2024-26 (28.857 partidos) + minutos de gol ESPN | Resultado final en directo (al reabrir tras el gol) | **A** |
| 58 | El que «lleva el momentum» recibe 40 % más dinero y pierde | Fútbol directo | [Gambling on Momentum, arXiv](https://www.arxiv.org/pdf/2211.06052) | 2022 | Bundesliga, cuotas segundo a segundo: apostar al momentum aparente da pérdidas grandes | Probablemente vigente (público) | **parcial** | Polymarket + ESPN (tiros, córners por minuto) | Resultado final en directo | B |
| 59 | Mercados de goles no anticipan el gol | Fútbol directo | [Winkelmann y Deutscher, arXiv](https://arxiv.org/pdf/2505.21275) | 2025 | 256 partidos: ni casa ni apostantes anticipan | Eficiente | **parcial** | — | — | C |
| 60 | Llegada de goles en Betfair: precio se ajusta rápido y entero | Fútbol directo | [Croxson y Reade, Economic Journal](https://academic.oup.com/ej/article/124/575/245/5076975) | 2014 | Ajuste rápido y completo | Eficiente | **sí: no** (empate directo justo) | — | — | — |
| 61 | Sesgo favorito inverso en directo (Premier, Betfair) | Fútbol directo | [Angelini, De Angelis y Singleton, IJF](https://cris.unibo.it/retrieve/8c5e3d3d-d36f-4279-b566-da91767d1a5c/information_efficiency_angelini_de_angelis_singleton.pdf) | 2022 | 1.004 partidos: ineficiencia explicada por sesgo hacia el favorito | Posible | **parcial** | Polymarket directo | Resultado final en directo | B |
| 62 | Discrepancias tras gol o expulsión en marcador exacto | Fútbol directo | [Dobson y Goddard (cap.)](https://econpapers.repec.org/RePEc:elg:eechap:16946_4) · [Brown, Rambaccussing y Reade](https://ideas.repec.org/p/rdg/emxxdp/em-dp2019-20.html) | 2017-2019 | Discrepancias justo tras gol/roja | Posible | **parcial** (marcador exacto en «vigila») | Polymarket marcador exacto | Marcador exacto en directo | B |
| 63 | Tenis en directo muy eficiente | Tenis directo | [Easton y Uylangco, IJF](https://econpapers.repec.org/RePEc:eee:intfor:v:26:y::i:3:p:564-575) | 2010 | Alta eficiencia | Eficiente | **sí: no** (tenis) | — | — | — |
| 64 | No favorito previo que gana el 1.er set → comprar su ganador | Tenis directo | [rusmoody/polymarket-sports-edge (GitHub)](https://github.com/rusmoody/polymarket-sports-edge) | 2026 | ~7.400 partidos con ESPN; remontadas NBA/NHL pierden; tenis «superviviente» en papel; usa precio de compra real (VWAP de tomadores) | Sin confirmar | **no** | Polymarket operaciones reales + Sackmann (sets) | Ganador del partido en directo | **A** |
| 65 | Movimiento de la línea MLB dentro del día con autocorrelación negativa (sobrerreacción) | MLB ganador antes del partido | [Simon, Management Science](https://ideas.repec.org/a/inm/ormnsc/v70y2024i12p8583-8611.html) | 2024 | 3.681 partidos, 4 casas: los cambios se revierten; la línea al inicio de los diurnos de fin de semana es peor que 90 min antes | Reciente | **parcial** (apertura→cierre sí; dentro del día no) | Registro propio Kalshi/Polymarket cada 15 min (biblioteca-libro) y MLB registro 2027 | Ganador (Money line) | B |

## 7. Mercados de predicción y exchanges

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 66 | Kalshi: los que ponen la orden (makers) ganan más que los que la aceptan; FLB en ambos | Kalshi | [Bürgi, Deng y Whelan (UCD)](https://www.ucd.ie/economics/t4media/WP2025_19.pdf) · [CESifo 2026](https://www.ifo.de/en/cesifo/publications/2026/working-paper/makers-and-takers-economics-kalshi-prediction-market) | 2025-2026 | 300.000 contratos | Vigente | **sí: no** (Kalshi tomando el ask) | — | No aplica (Bet365 no admite órdenes límite) | C |
| 67 | Combinadas entre partidos de Kalshi caras frente al producto de las patas | Kalshi | [Moshrefi, arXiv](https://arxiv.org/abs/2607.14430) | 2026 | 23 M operaciones; sobreprecio crece con nº de patas | Vigente | **no aplica** | — | Lección: evitar combinadas y «Crear apuesta» | C |
| 68 | Calibración por dominio: deportes bien calibrados | Kalshi + Polymarket | [Le, arXiv](https://arxiv.org/pdf/2602.19520) · [766 M operaciones, arXiv](https://arxiv.org/pdf/2612.15568) · [FLB en Polymarket, arXiv](https://arxiv.org/pdf/2609.12878) | 2026 | 292 M y 766 M operaciones: sin sesgo en deportes salvo micro-mercados | — | **sí: no** | — | — | — |
| 69 | Arbitraje en Polymarket NBA: solo en directo y corregido rápido | Polymarket NBA | [arXiv 2605.00864](https://arxiv.org/html/2605.00864v1) | 2026 | Feb-mar 2026 | Corregido en segundos | **parcial** | — | — | C |
| 70 | Modelo frente a Polymarket en tenis: la «ventaja» suele ser mala calibración del modelo | Polymarket tenis | [arXiv 2612.08019](https://arxiv.org/pdf/2612.08019) | 2026 | Prueba prospectiva | — | **sí** (tenis Elo aprobado) | — | — | C (aviso de método) |

## 8. Repositorios, cuadernos y libros

| # | Idea | Deporte / mercado | Fuente | Año | Muestra y efecto publicado | ¿Vigente? | ¿Probado? | Datos gratis permitidos | Mercado Bet365 | Prio. |
|---|---|---|---|---|---|---|---|---|---|---|
| 71 | XGBoost de totales NFL (Elo, viento, descanso, viajes) con validación hacia delante | NFL total | [Nishant-Iyer/NFL-Gambling-Market-Analysis](https://github.com/Nishant-Iyer/NFL-Gambling-Market-Analysis) · [Medium 56,4 %](https://medium.com/@drewjosselyn/how-i-achieved-a-56-4-3b544e06d84b) · [Spreadspoke (proyecto UW)](https://pages.stat.wisc.edu/~jgillett/451/project/hide/presentations/26.pdf) | 2024-2026 | 5.460 partidos 2003-24: +4,9 % (1.317 apuestas), casi todo en «menos» (56,0 %, n 1.109); z ≈ 1,9; viento entre las variables clave | Coincide con nuestra regla | **sí** (la regla de viento ya lo recoge) | — | Total | — |
| 72 | Libros: teaser de Wong; Buchdahl; repos grandes (kyleskom NBA ML, georgedouzas/sports-betting, penaltyblog) | Varias | [kyleskom/NBA-Machine-Learning-Sports-Betting](https://github.com/kyleskom/NBA-Machine-Learning-Sports-Betting) · [georgedouzas/sports-betting](https://github.com/georgedouzas/sports-betting) · [martineastwood/penaltyblog](https://github.com/martineastwood/penaltyblog) | 2001-2026 | Wong: teaser +1,5/+2,5 cruzando 3 y 7; los repos no publican backtest a ciegas con precio real | — | **sí** (teaser papel; Dixon-Coles, Elo, ML: no) | — | — | — |

Otros repositorios vistos sin interés (sin backtest a ciegas o con datos prohibidos): OddsHarvester (scraping de OddsPortal:
prohibido), poly-kalshi-sports-bot (arbitraje), DRADIS (bot de latencia), sportsdata-agents, NHL_Game_Prediction,
Tennis-Betting-ML, trading_alpha_tennis (el autor admite una fuga de datos corregida), MLB-Total-Prediction-Model,
nhl-totals-model, basket_pace_lab.

## Resumen del cruce

- 72 entradas: **33 ya probadas** por el comité (1 en uso, 4 en papel o seguimiento, el resto «no»), **13 parciales**,
  **23 no probadas** y **3 que no aplican** a Bet365 (solo contexto o lecciones).
- La literatura confirma lo que ya vimos: los mercados de cierre de las grandes ligas descuentan casi todo (Levitt, Moskowitz,
  Le 2026, Dmochowski 2026). Las ventajas que sobreviven son **físicas y medibles con previsión** (viento NFL, olas de golf) o
  **en mercados pequeños fijados casi a mano** (2.ª mitad, deportes de invierno, directo justo tras un suceso).
- Lecciones de método que repiten las fuentes: precio de compra real y no medio (rusmoody encontró un +13 % falso con precio
  medio, igual que nosotros), la «ventaja» de un modelo suele ser mala calibración (arXiv 2612.08019), y las combinadas
  llevan sobreprecio (Moshrefi).

## Top 10 no probadas (por probabilidad de ser un filón real hoy)

Reglas comunes: reparto temporal **ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %** por fecha; aprobar solo si el ciego da ROI > 0 y
z > 1,65; contar variantes y comparar las aprobadas con las esperadas por azar; precio ejecutable (cierre de la casa a su cuota
real, o compra real al ask); nada que se sepa después del momento de apostar. Si algo aprueba: primero **papel** en el
registro, luego dinero.

### 1. Líneas de 2.ª mitad tras una 1.ª mitad extrema (NBA, NCAAB, NFL) — A
- Por qué: mercado pequeño, fijado deprisa al descanso, a partir de la línea previa y del marcador; Augenblick et al.
  predicen sobre-inferencia con señales débiles (una mitad es una señal débil). Evidencia secundaria: NBA +10,2 % al «menos»
  de la 2.ª mitad cuando la 1.ª se va ≥10 pts de su parte; NFL favoritos de 2.ª mitad cubren el 43,5 %.
- Datos: SBR (release `biblioteca-datos`, `sbr__html.zip` y xlsx): **paso 0, comprobar que traen la columna «2H»** (línea de
  2.ª mitad) y los parciales por cuartos para NBA 2007-23, NCAAB 2007-21, NFL 2007-21. Si no está en el HTML, los xlsx de SBR
  sí la traían.
- Precio: línea 2H de SBR a −110 (1,91), igual que el resto del comité para hándicap NBA/NCAAB.
- Variantes (≤ 24): señal = puntos de la 1.ª mitad − (total previo × 0,5) en umbrales 6/8/10/12 (NBA), 4/6/8 (NCAAB), 7/10/14
  (NFL); lado = contrario (menos tras 1.ª alta, más tras 1.ª baja) y a favor; mismo para el hándicap con el margen de la 1.ª
  mitad frente a la mitad del hándicap previo.
- Cortes: por fecha dentro de cada liga. Bet365: **«Total 2.ª mitad» y «Hándicap 2.ª mitad» en directo al descanso**.
  Implantación: aviso al descanso con ESPN (marcador) y la línea de 2.ª mitad (Kalshi/Polymarket si la hay; si no, la que
  anote el usuario).

### 2. Gol sorpresa del no favorito → volver al favorito al reabrir (fútbol directo) — A
- Por qué: Choi y Hui (2.017 partidos Betfair) y Ötting et al.: sobrerreacción a goles muy sorprendentes, corregida en minutos.
- Datos: Polymarket operaciones reales 2024-26 (ya en la biblioteca, 28.857 partidos) + minuto de gol ESPN/LiveScore.
- Precio: primera compra real (data-api `trades`, precio de la operación al lado comprador) entre +1 y +5 min tras el gol;
  nunca el último ni el medio.
- Variantes (≤ 18): sorpresa = probabilidad previa del que marca ≤ 0,25/0,30/0,35; minuto del gol 1-30/31-60/61-80; ventana
  de compra +1-3 / +3-6 min; lado = favorito «gana» o «doble oportunidad» si existe. Exigir volumen previo y precio vivo.
- Bet365: **Resultado final en directo** al reabrir el mercado tras el gol. Riesgo: Bet365 suspende ~1 min; la corrección puede
  llegar antes.

### 3. Biatlón: viento en el campo de tiro según la franja de salida — A
- Por qué: es el mismo mecanismo que las olas del golf (efecto físico que dio z 4 a ciegas), en un deporte con salidas cada
  30 s durante ~1 h en sprint e individual. La literatura dice que lo que penaliza son la racha máxima y los cambios de viento.
- Datos: API pública del datacenter de la IBU (biathlonresults.com: horas de salida, fallos por tanda, tiempos); Open-Meteo
  horario (ERA5 real y previsión archivada) en la sede. Temporadas 2015-2026.
- Paso físico (sin precio): fallos y puesto frente a la media del biatleta, según el viento previsto en su ventana de tiro
  frente al de la ventana media. ENTRENO/ELEGIR/CIEGO por temporada.
- Precio: no hay histórico gratis; si el efecto aprueba, **papel hacia delante** con la cuota de Bet365 que anote el usuario
  (cara a cara entre biatletas de franjas distintas, Top 6/10). Temporada en curso hasta marzo.

### 4. Saltos de esquí: compensación de viento insuficiente — A
- Por qué: Aldrin (JQAS 2015) estima que la compensación por viento de cara debería ser +48 % y la de cola +22 %; la mala
  compensación crece con viento variable. Si se conoce la previsión, se puede anticipar quién sale con viento a favor/en contra.
- Datos: resultados FIS públicos (distancia, puntos de viento y puerta por salto, orden de salida) 2010-2026; Open-Meteo.
- Paso físico: residuo de puntos del saltador frente a su nivel, según el viento medido; luego con la previsión por franja del
  orden de salida. Variantes ≤ 12.
- Precio: como en el biatlón, papel hacia delante con la cuota anotada de Bet365 (**cara a cara**, Top 3/10).

### 5. MLB: nubosidad y sol en partidos de día — A
- Por qué: Kent y Sheridan (35.000 partidos): con cielo despejado ~0,5 ponches más y menos bateo; el mercado mete viento y
  temperatura (lo vimos), pero no hay rastro de que meta nubes.
- Datos: StatsAPI 2010-2026 (ya en `mlb-fisico-datos`: día/noche, techo, estadio), Open-Meteo `cloudcover` horario real y
  previsión archivada (2022+).
- Precio: SBR cierre 2010-21 a cuota real; ESPN/Bet365 2022-26 donde esté; Kalshi ponches y totales (ask real) 2025-26.
- Variantes (≤ 16): solo partidos de día sin techo; nubes previstas ≤ 20 % vs ≥ 80 %; total → menos/más; ponches del
  lanzador → más (Kalshi). Bet365: **Total de carreras** y **Ponches del lanzador**.

### 6. MLB: jet lag hacia el este — A
- Por qué: Song et al. (PNAS, 46.535 partidos): local que vuelve al este −3,5 % de victorias; los lanzadores con jet lag
  conceden más jonrones. En NBA/NHL los husos no funcionaron, pero el efecto en MLB es concreto (lado este, local) y no se ha
  probado.
- Datos: StatsAPI calendario (último partido de cada equipo, huso de cada estadio), SBR 2010-21, ESPN 2022-26.
- Variantes (≤ 12): diferencia de husos ≥ 2/3 h hacia el este en las últimas 24/48 h; local vs visitante; ganador y total (más,
  por jonrones). Bet365: **Ganador** y **Total de carreras**.

### 7. MLB: crepúsculo y sombras — B+
- Por qué: blog con +17 % de fallos en crepúsculo civil (p<0,05); Baseball Prospectus no lo ve en ponches de eliminatorias.
- Datos: hora de inicio StatsAPI, posición del sol calculada (astral o fórmula propia), orientación de estadios ya deducida.
- Variantes (≤ 8): inicio entre −60 y +30 min de la puesta de sol, sin techo, cielo despejado; total → menos; ponches → más.
- Bet365: Total de carreras (o **Total de la 1.ª-5.ª entrada** si lo ofrece), Ponches.

### 8. NFL: frío extremo en casa contra visitante de clima cálido o domo — B+
- Por qué: Borghesi (2007): +1 a +4 pts no descontados. Barato de probar con lo que ya hay.
- Datos: nflverse 1999-2026 (temperatura, techo, equipos, cierre del hándicap a cuota real), Open-Meteo previsión archivada
  2022+; clima de referencia del visitante (temperatura media de su ciudad en esa semana, o «juega en domo»).
- Variantes (≤ 12): diferencia de temperatura ≥ 15/20/25 °F; visitante de domo o del sur; a partir de la semana 10; local →
  hándicap. Bet365: **Hándicap**.

### 9. Tenis: velocidad real de la pista por torneo y año → total de juegos y tie-break — B+
- Por qué: el mercado usa la superficie (tierra/dura/hierba) y el saque de los jugadores; la velocidad cambia mucho entre
  torneos del mismo tipo y entre años (Tennis Abstract).
- Datos: Sackmann (aces y tie-breaks por partido) → índice de velocidad del torneo calculado **solo con ediciones anteriores**
  y con las rondas ya jugadas de la edición actual; Polymarket total de juegos 2024-26 con operaciones reales.
- Variantes (≤ 12): percentil de velocidad ≥ 80/90 → más juegos y «sí» tie-break; ≤ 20/10 → menos. Bet365: **Total de
  juegos** y **Habrá tie-break**.

### 10. Tenis directo: no favorito que gana el 1.er set — B
- Por qué: el único «superviviente» de un repositorio que sí usa precio de compra real (rusmoody). Coherente con infra-reacción
  a una señal fuerte (Augenblick).
- Datos: Polymarket operaciones reales 2024-26 + marcadores por set (Sackmann/ESPN) para fechar el fin del 1.er set.
- Variantes (≤ 9): probabilidad previa ≤ 0,30/0,35/0,40; compra en los 4 min tras el set a precio real 0,30-0,85.
- Bet365: **Ganador del partido en directo**.

**Fuera del top 10 pero en cola (B):** contaminación y humo (#6-#7), meta-regla de cambio de reglamento (#33), NHL retirada
temprana del portero por entrenador (#35), golf forma de ronda a ronda (#54), WNBA (#45), victorias de temporada en Kalshi (#44),
esquí alpino dorsal + calor (#10), autocorrelación intradía MLB con el registro de 15 min (#65).

## Fuentes consultadas (resumen)

Académicas (con enlace en la tabla): Levitt 2004; Moskowitz 2021; Borghesi 2007 y 2008; Salaga y Howley 2024; Kent y Sheridan;
Archsmith et al. 2018; Lichter et al. 2017; Song et al. 2017; Smith et al. 1997/2013; Aldrin 2015; Pietschnig et al. 2020;
Virmavirta y Kivekäs 2022; Frontiers 2022 (alpino); Belasen et al. 2025; Pelechrinis 2022; Winkelmann et al. 2021;
Gandar et al. 1988; Humphreys et al. 2013; Cundith 2006; DiFilippo et al. 2014; J. Prediction Markets 2013 (NBA);
Shank 2018; tesis UNR 2026; Woodland y Woodland (2010, 2013, 2015); Traugutt 2018; JQAS 2016 (NHL); Paul y Weinbach 2014;
Stirling 2022 y corrección 2023; Hegarty y Whelan 2023-24; Kaunitz et al. 2017; Dmochowski 2026; Augenblick et al. 2021-24;
Choi y Hui 2014; Ötting et al. 2021-22; Winkelmann y Deutscher 2025; Croxson y Reade 2014; Angelini et al. 2022;
Dobson y Goddard 2017; Brown et al. 2019; Easton y Uylangco 2010; Simon 2024; Bürgi, Deng y Whelan 2025-26; Moshrefi 2026;
Le 2026; arXiv 2612.15568, 2609.12878, 2605.00864, 2612.08019; Beaudoin y Swartz 2010 (portero, contexto);
UNC Charlotte WP 2016.
Técnicas y prensa: Data Golf (3 artículos), Tennis Abstract, FiveThirtyEight (2), Baseball Prospectus, Swings and Takes,
realbiathlon, VSiN, PFF, Action Network (3), ESPN Chalk, Rotowire, Premier League/Opta, Daily Faceoff, Sharp Football
Analysis, BettingPros, MatterOfStats, Squiggle, CBC, Autosport, Scientific American.
Repositorios: 26 búsquedas en la API de GitHub (≈ 150 resultados revisados por título y descripción), 2 leídos a fondo.
