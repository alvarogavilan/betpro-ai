# Rastreo mundial, segunda vuelta (29/12/2026)
Amplía `docs/registro_investigacion_mundial.md` (72 entradas); aquí solo va lo que no estaba allí o traía una causa distinta.

**Cómo leerlo.** 47 búsquedas web que devolvieron resultado (inglés, español, alemán, francés, italiano, portugués, chino, japonés y coreano), 27 en GitHub y 18 en Hugging Face. **Las cifras de «afirman» vienen del resumen del buscador, no de leer el artículo entero**: el contenedor no llega a RePEc, arXiv, Zenodo, OpenAlex ni Crossref, y no se ha rodeado ese corte. Ninguna cifra publicada se da por buena. «Propia» = idea nuestra, sin fuente que la respalde.
**Estado:** `hoy` = probada en este estudio (salidas en `salida/`) · `hecha` = ya estaba en RESULTADOS.md o en la app · `sin datos` = no hay cuota o dato gratis y permitido · `libre` = se podría probar.

## A. Personas que deciden (árbitros, anotadores, liga)
| # | Idea y causa | Mercado | Afirman | Estado | Datos |
|---|---|---|---|---|---|
| 1 | La atención del árbitro de home se gasta con las decisiones ([IZA DP 14440](https://docs.iza.org/dp14440.pdf)) | MLB total | Más errores tras muchas decisiones; se repone entre entradas | hoy (repite a ≤ 3 días, viene de ≥ 11 entradas): **no** | sí |
| 2 | Árbitro de home que cruza husos (propia, sobre la 1) | MLB total | — | hoy: **no** | sí |
| 3 | Árbitro de home con calor extremo ([phys.org, U. Monmouth](https://phys.org/news/2021-06-analysis-pitch-climate-baseball-umpiring.html)) | MLB total | ≈ 1 punto más de error | hecha (la temperatura ya está en la línea) | sí |
| 4 | Zona más pequeña con dos strikes y bajo presión ([Stanford](https://www.gsb.stanford.edu/insights/research-do-we-shy-away-pivotal-calls)) | MLB directo | 50 % → 30 % de strikes en el borde | hecha (zona del árbitro en directo) | sí |
| 5 | Trío universitario cuyos miembros no se conocen ([U. de Arkansas, en fútbol americano](https://walton.uark.edu/insights/posts/when-refs-make-bad-calls-decision-making-under-pressure.php)) | NCAAB total | La familiaridad cambia los castigos | hoy: **no** (Menos −6,4 / −11,9 %) | sí |
| 6 | Trío que no ha pitado nunca a esos equipos (propia) | NCAAB total | — | hoy: **no** | sí |
| 7 | Cada conferencia fija su listón y puede cambiarlo en la temporada ([ProQuest](https://www.proquest.com/docview/2478672821?sourcetype=Scholarly)) | NCAAB total | «Podría afectar al mercado» | hoy: **no** | sí |
| 8 | Se compensa: pitan más al que va ganando y al que lleva menos faltas ([U. Indiana](https://newsinfo.iu.edu/news-archive/12590.html)) | NCAAB directo | 365 partidos, patrón claro | libre: hace falta jugada a jugada con precio en vivo | a medias |
| 9 | El árbitro solo se aparta un par de faltas de la media ([KenPom](https://kenpom.com/blog/?p=157)) | NCAAB total | Pesan más los equipos | hecha (la regla en uso ya mezcla las dos cosas) | sí |
| 10 | Árbitros de la NHL cansados por el viaje ([Fatigue Science](https://fatiguescience.com/blog/fatigued-referees-might-be-hurting-your-favourite-team)) | NHL total | Más errores (texto de empresa) | hoy: **no** | sí |
| 11 | La próxima penalización compensa las anteriores ([U. Simon Fraser](https://www.sfu.ca/~tswartz/papers/penalty.pdf)) | NHL «próxima penalización» | Efecto claro | sin datos de precio | no |
| 12 | Anotador de pista generoso con asistencias y tapones ([arXiv 1602.08754](https://arxiv.org/abs/1602.08754v2)) | NBA props | Sesgos por pista | libre: Kalshi/Polymarket solo desde 2025; hechas sin este dato | a medias |
| 13 | Asistencias de regalo en casa en la NHL ([FiveThirtyEight](https://fivethirtyeight.com/features/some-nhl-stars-get-more-assists-at-home-than-they-deserve/)) | NHL puntos y asistencias | Crosby 150 segundas asistencias en casa y 112 fuera | libre, poca historia de precios | a medias |
| 14 | Anotador que cuenta más tiros, golpes y bloqueos (mismo enlace) | NHL tiros a puerta | Sesgo por pista conocido | hecha (tiros y bloqueos por jugador, sin separar la pista) | a medias |
| 15 | Más faltas contra el favorito ([U. de Miami en Ohio](https://miamioh.edu/news/top-stories/2017/01/referee-study.html)) | NCAAF hándicap | 39.000 faltas | hecha en parte (conferencia que nombra) | sí |
| 16 | Los árbitros castigan más a los jugadores altos ([FernUni Hagen](https://www.fernuni-hagen.de/universitaet/aktuelles/2026/06/fussball-wm-sonnabend.shtml)) | Fútbol, tarjeta de jugador | Más faltas y tarjetas | sin datos de cuota histórica | no |
| 17 | La grada del fondo propio en la 2.ª parte (sorteo de campo; mismo enlace) | Fútbol, goles 2.ª parte del local | Más goles hacia esa grada | libre en directo: el lado se ve al empezar; no hay dato público del lado | no |
| 18 | Árbitro mediado el esfuerzo decide mejor que fresco o agotado ([U. Oldenburg](https://uol.de/f/4/inst/sport/training/Schiedsrichterprojekt/SR_Projekt_Detaillierte_Studienbeschreibung.pdf)) | Balonmano directo | Sí en laboratorio | sin datos | no |
| 19 | Árbitro deshidratado se equivoca más ([HAL](https://hal-u-picardie.archives-ouvertes.fr/hal-03594558v1)) | Fútbol con calor | ≈ 2 % de peso perdido | hecha (calor en fútbol) | sí |
| 20 | Volumen raro en «menos de 2,5» con ciertos árbitros ([U. Appalachian](https://economics.appstate.edu/sites/default/files/match-fixing-sports.pdf)) | Fútbol | Señal de amaño | no aplicable: no se busca ventaja en amaños | — |
| 21 | Árbitros extranjeros en las finales chinas ([The Paper](https://www.thepaper.cn/newsDetail_forward_4899717)) | CBA total | 2,6 faltas menos por equipo, dato sin contrastar | sin datos de línea | no |
| 22 | Los informes de los 2 últimos minutos de la NBA están sesgados por selección ([arXiv 2611.39689](https://arxiv.org/pdf/2611.39689)) | NBA | Aviso de método | no aplicable | — |

## B. Cuerpo, calendario y husos
| # | Idea y causa | Mercado | Afirman | Estado | Datos |
|---|---|---|---|---|---|
| 23 | Visitante no favorito que pierde una hora, final de temporada ([Coleman, JSE 2017](https://ideas.repec.org/a/sae/jospec/v18y2017i4p388-425.html)) | NCAAF total y hándicap | Mercado ineficiente | hoy: **no** (las 4 apuestas pierden en ELEGIR) | sí |
| 24 | Bateadores sin día libre ([ScienceDaily, Vanderbilt](https://www.sciencedaily.com/releases/2013/05/130531105506.htm)) | MLB total | Peor ojo en 24 de 30 equipos; [discutido](https://deadspin.com/do-sleepy-hitters-really-lose-plate-discipline-during-t-559842344/) | hoy: **no** | sí |
| 25 | El bate va más rápido tras descansar ([FanGraphs](https://blogs.fangraphs.com/dear-hitters-its-okay-to-take-a-break)) | MLB, a favor del descansado | +1 mph, 276 casos | hoy: **no** (+0,0 / −1,3 %) | sí |
| 26 | Último partido de la serie, de día y con viaje (propia) | MLB total | — | hoy: **no** (Menos −0,3 / −3,0 %) | sí |
| 27 | Hora de salida y tiro ([De Gruyter 2025](https://www.degruyterbrill.com/document/doi/10.1515/bejeap-2025-0350/html), [JSA](https://content.iospress.com/articles/journal-of-sports-analytics/jsa200577)) | Baloncesto total | Peor triple por la tarde (eliminatorias NBA) | hoy en NCAAB: salida ≥ 21 h → Menos **falla a ciegas** (−1,2 %) | sí |
| 28 | Partido matinal con colegios (propia) | NCAAB total | — | hoy: muestra corta (42 y 52), sin señal | sí |
| 29 | Cambio de hora de marzo ([bolsa, U. Edimburgo](https://www.ed.ac.uk/news/2024/clocks-going-forward-can-catch-investors-napping)) | NCAAB total | Reacción lenta en bolsa | hoy: **no**; NBA hecha | sí |
| 30 | Husos hacia el este en la NBA ([Frontiers 2022](https://frontiersin.org/articles/10.3389/fphys.2022.892681/pdf)) | NBA | Menor diferencia del local, 11.481 partidos | hecha | sí |
| 31 | Exámenes finales y vuelta de Navidad ([Harvard](https://harvardsportsanalysis.org/2011/12/the-exams-and-christmas-letdown-myth/)) | NCAAB | **No hay efecto**, 35.000 líneas | hecha: no | sí |
| 32 | Piernas cansadas en torneos de conferencia ([Action Network](https://www.actionnetwork.com/ncaab/do-tired-legs-actually-lead-to-conference-tournament-unders)) | NCAAB total | Menos 51,8 % desde 2005; finales neutrales [58 %](https://www.actionnetwork.com/ncaab/college-basketball-conference-tournament-betting-system) | hecha; la pista neutral en uso recoge parte | sí |
| 33 | Viaje al torneo nacional ([tesis Allegheny](https://dspace.allegheny.edu/entities/publication/9c5c4a25-1ddf-448d-9aae-887f20e61155)) | NCAAB total | Sin efecto, 327 partidos | hecha | sí |
| 34 | Viaje del visitante en la NFL ([JSE](https://journals.sagepub.com/doi/10.1177/1527002512440580)) | NFL | Resultados mezclados | hecha | sí |
| 35 | Semana corta del jueves ([FanDuel](https://fanduel.com/research/thursday-night-football-nfl-betting-trends-historical-spread-over-under-analysis)) | NFL total | Solo 0,2 puntos menos | hecha | sí |
| 36 | Jugadores somnolientos duran menos en la liga ([Medical Xpress](https://medicalxpress.com/news/2013-05-link-fatigue-mlb-career-longevity.pdf)) | MLB | 80 jugadores | sin datos públicos | no |

## C. Aire, hielo, suelo y balón
| # | Idea y causa | Mercado | Afirman | Estado | Datos |
|---|---|---|---|---|---|
| 37 | Clima seco contra húmedo ([Inside Science](https://www.aip.org/inside-science/the-drier-edge-of-college-football)) | NCAAF hándicap | Sesgo a favor del local | hoy: **no** | sí |
| 38 | Hielo peor con calor y humedad fuera ([Sports Illustrated](https://www.si.com/media/2017/02/28/concerns-about-nhl-ice-conditions)); [un trabajo de fin de máster](https://scholarworks.bgsu.edu/hmsls_mastersprojects/80) dice que no influye | NHL total | Partido trabado | hoy: **no** (Menos −5,1 / −9,0 % con ≥ 16 °C) | 28 pistas |
| 39 | Densidad del aire ([IJSF 2014](https://ideas.repec.org/a/jsf/intjsf/v9y2014i3p249-260.html)) | MLB total | Ganancia en 2012 | hecha: ya está en la línea | sí |
| 40 | Pelota distinta a mitad de curso ([Action Network 2026](https://www.actionnetwork.com/mlb/mlb-ball-juiced-again-2026-data-mid-season-change), [panel de resistencia de la MLB](https://baseballsavant.mlb.com/drag-dashboard)) | MLB total | 0,01 menos de resistencia ≈ 5 pies | libre: el panel es público; la meta-regla de nivel goleador ya dio no | sí |
| 41 | Humidores nuevos en 9 campos ([Yahoo](https://sports.yahoo.com/these-9-mlb-ballparks-now-use-humidors-complicating-the-sports-pursuit-of-big-changes-162450868.html)) | MLB total | Efecto discutido | hecha (memoria del estadio en la temporada) | sí |
| 42 | Techo abierto o cerrado y aire acondicionado ([Doc's Sports](https://www.docsports.com/2009/mlb-stadiums-totals-betting-883.html)) | MLB total | Anécdotas de 2009 | hecha: no | sí |
| 43 | Balón coreano menos vivo en 2019 ([Khan](https://www.khan.co.kr/article/201902102051015)) | KBO total | Coeficiente 0,4134-0,4374 → 0,4034-0,4234 | sin líneas de 2019 | no |
| 44 | Zona automática en Corea ([arXiv 2407.15779](https://arxiv.org/abs/2407.15779)) | KBO total | Zona distinta en el borde | sin líneas de 2024 | no |
| 45 | Zona por reclamación en la MLB ([ESPN 2026](https://africa.espn.com/mlb/story/_/id/48807610/mlb-2026-abs-automated-balls-strikes-system-early-numbers-lessons-analytics)) | MLB total | Más bases por bolas, mismas carreras | hecha (descriptivo) | sí |
| 46 | Calor y jonrones en Japón, cúpula Belluna sin paredes ([Yahoo Japón](https://sports.yahoo.co.jp/column/detail/2026072200001-spnavi?p=2)) | NPB total | Más jonrones con calor | en papel (KBO/NPB con calor) | poco |
| 47 | Tamaño de los campos japoneses ([Gendai](https://gendai.media/articles/-/94095)) | NPB total | Diferencias grandes | sin líneas largas | no |
| 48 | Césped artificial en Holanda ([De Economist](https://link.springer.com/article/10.1007/s10645-019-09332-2)) | Fútbol hándicap | +0,31 goles para el local | hecha: no | sí |
| 49 | Riego justo antes del partido ([UEFA](https://www.uefa.com/news-media/news/025c-0f8e775cbd76-a467351b03e2-1000)) | Fútbol goles | El balón corre más | sin datos de riego | no |
| 50 | Balón de tenis más pesado o de otra marca (propia; la búsqueda no encontró nada) | Tenis total de juegos | — | hecha en parte (pista del torneo) | a medias |
| 51 | Humedad y temperatura en dardos ([PDC](https://pdc.tv/node/18116)) | Dardos 180s | Explica 1-3 % | sin datos | no |
| 52 | Contaminación, pasadores y errores ([PMC9819793](https://pmc.ncbi.nlm.nih.gov/articles/PMC9819793)) | NFL y MLB | Efecto significativo | hecha en MLB; en NFL, libre pero pocos partidos con humo | sí |
| 53 | Lluvia en rugby francés ([MediaPronos](https://mediapronos.com/paris-rugby-six-nations-champions-cup-handicaps-2027/)) | Rugby total | Web de pronósticos | en papel | no hay línea |
| 54 | Suelo del pabellón y luces LED (propia; la búsqueda no encontró nada) | NCAAB total | — | hecha: es lo que recoge la pista neutral en uso | sí |

## D. Reglas y forma del marcador
| # | Idea y causa | Mercado | Afirman | Estado | Datos |
|---|---|---|---|---|---|
| 55 | Reloj de 2023 en el universitario ([J. Prediction Markets](https://www.ubplj.org/index.php/jpm/article/view/2283)) | NCAAF total | La línea se corrige en semanas | hecha (descriptivo) | sí |
| 56 | Reloj de 2006 ([U. West Georgia](https://www.westga.edu/~bquest/2008/football08.pdf)) | NCAAF total | El Menos ganó un tiempo | una sola vez, no se puede examinar | sí |
| 57 | Saque y reloj, varios cambios ([MDPI 2014](https://www.mdpi.com/2227-7072/2/2/179)) | NCAAF total | — | igual que la 56 | sí |
| 58 | Continuación y reclamación del entrenador ([NCAA](https://www.ncaa.org/news/2025/6/10/media-center-panel-approves-changes-to-enhance-the-flow-of-the-game-in-mens-basketball.aspx)) | NCAAB total 2025-26 | — | libre, una sola temporada | sí |
| 59 | Faltas del final en partidos igualados ([Predictem](https://www.predictem.com/college-basketball/tips/late-fouling/), [theScore](https://thescore.com/ncaab/news/1255371)) | NCAAB total | «Sube los puntos» | hoy, 18 variantes: **no** | sí |
| 60 | Cuándo empezar a hacer faltas ([Wharton](https://wsb.wharton.upenn.edu/wp-content/uploads/2026/01/Anirudh-Sengupta-Markov-Chains-and-Stat.-Analysis-of-Intentional-Fouling-in-NCAA-D1-MBB-002.pdf)) | NCAAB directo, últimos minutos | Modelo, sin apuestas | hecha: no | sí |
| 61 | El público prefiere el Más ([Paul y Weinbach 2005](https://ideas.repec.org/a/spr/jecfin/v29y2005i3p409-415.html)); [corregido después](https://link.springer.com/10.1007/s12197-018-9437-y) | NCAAF y arena | «El Más está caro» | hecha: no | sí |
| 62 | Totales muy altos → Menos en la NFL ([JSE 2002](https://ideas.repec.org/a/sae/jospec/v3y2002i3p256-263.html)) | NFL total | Funcionó; desaparece en 2010-18 | hecha: no | sí |
| 63 | Totales altos en la NBA ([QREF 2021](https://ideas.repec.org/a/eee/quaeco/v82y2021icp26-29.html)) | NBA total | > 52,4 % solo en la cola | hecha: no | sí |
| 64 | Los 10 primeros del año anterior salen caros ([AEJ 2019](https://ideas.repec.org/a/kap/atlecj/v47y2019i1d10.1007_s11293-019-09611-y.html)) | NCAAF 1.ª jornada | Valorados de más | libre: unas 10 al año | sí |
| 65 | Rivales de división ([SEF](https://www.doi.org/10.1108/SEF-11-2018-0354)) | NFL hándicap | Estrategia rentable | hecha dentro de las 31 familias | sí |
| 66 | Mercados derivados calculados a ojo ([Predictem](https://www.predictem.com/betting/strategy/betting-derivatives/)) | Mitades y cuartos | «Van por detrás» | hecha: no | sí |
| 67 | Bajas de última hora en los bowls ([PFF](https://www.pff.com/news/bet-college-football-bowl-games-betting-market-update-2)) | NCAAF bowls | Saltos fuertes de la línea | sin lista de bajas con hora | no |
| 68 | Bowls con viento ([Action Network](https://www.actionnetwork.com/ncaaf/college-football-betting-trends-50-stats-notes-2022-bowl-season)) | NCAAF total | Más 61 % en 62 partidos (al revés de lo esperable) | hecha (viento en NCAAF): ruido | sí |
| 69 | Favorito caro y sorpresa barata en balonmano ([Feddersen 2017](https://ideas.repec.org/h/elg/eechap/16946_7.html)) | Balonmano ganador, 6 países | Sesgo claro | registro en papel | poco |
| 70 | El inicio de saque cambia el total de juegos ([arXiv 2605.04867](https://arxiv.org/html/2605.04867v1)) | Tenis total de juegos | Modelo | libre: el sorteo se sabe al empezar, sin historia de precios en ese minuto | no |
| 71 | Partidos sin público ([PMC8422080](https://pmc.ncbi.nlm.nih.gov/articles/PMC8422080)) | NBA hándicap | El local deja de tener ventaja | hecha y ya no se da | sí |
| 72 | Algoritmo con muchas ligas ([arXiv 1910.08858](https://arxiv.org/abs/1910.08858v1)) | NFL, NBA, NCAA, WNBA | «Gana al mercado» | hecha con otros modelos: no | sí |
| 73 | Aviso: al arreglar los datos desaparece casi toda la ganancia ([arXiv 2306.01740](https://arxiv.org/abs/2306.01740v4)) | Método | — | aviso que confirma nuestras normas | — |

## E. Datos nuevos encontrados
| Dónde | Qué trae | Sirve |
|---|---|---|
| [minmaxxxer en Hugging Face](https://huggingface.co/datasets/minmaxxxer/pinnacle-closing-odds-2024-25) (CC-BY-4.0) | Una temporada gratis, 38 ligas; muchas series sueltas | Ya se usa en parte para la NBA. Vende la serie completa; el origen de los precios de Pinnacle no se ha podido comprobar |
| [oliviersportsdata](https://huggingface.co/datasets/oliviersportsdata/Rugby-Union-Opening-Closing-Odds-Pinnacle-Bet365) | Muestras de 20-40 partidos, entre ellas rugby con Bet365 | No: licencia «other», muestra mínima, el resto es de pago |
| [Karmane](https://huggingface.co/datasets/Karmane/ncaa-basketball-betting-line-movement-2025-2027) | Muestras de 25-300 filas | No: el fichero entero es de pago |
| [SmartStake](https://huggingface.co/datasets/SmartStake/live-odds-ticks-2026) | Cuota en directo del 8 al 21/12/2026 | No: licencia «other» y dos semanas |
| [TimeSeventeen/Kalshi](https://huggingface.co/datasets/TimeSeventeen/Kalshi) | Operaciones diarias de Kalshi | No: licencia restringida a usuarios aprobados; Kalshi ya se baja de su API pública |
| [PuntersEdge](https://huggingface.co/datasets/PuntersEdge/au-racing-closing-lines) (CC-BY-4.0) | Muestra mensual de carreras australianas | Ya hay algo mejor |
| GitHub | 27 búsquedas: casi todo modelos sin datos | [cbb-betting-model](https://github.com/chrismcguirk07/cbb-betting-model) y [cfb-canes-analytics](https://github.com/DanielRegaladoUMiami/cfb-canes-analytics) son para mirar método; no se han abierto por dentro |

No ha salido **ningún** conjunto abierto con años de cuotas y árbitros que no tuviéramos.

## F. Lo que se ha aprendido
1. De las causas nuevas con datos, ninguna mueve el total más que el margen de la casa. Lo que sigue funcionando necesita algo que se sepa tarde (el trío) o un sitio raro (pista neutral).
2. Las fuentes en otros idiomas no aportan cuotas: hablan del efecto físico o del árbitro, no del precio.
3. Para probar cuando haya datos: 12-13 (asistencias por anotador de pista, con Kalshi 2025-27), 8 (compensación de faltas en directo) y 40 (resistencia de la pelota por semanas).

## G. Cómo se repite lo probado
`ncaaf_filon/lineas.py` y `ncaaf_filon/base.py` (sin tiempo ni sedes) → `cfb.pkl`; `caja_uni.py` → `caja.pkl`; después `ncaaf.py`, `mlb.py`, `nhl.py` y `uni.py`, con el uso en la primera línea de cada uno. `mlb_ctx.pkl` y `nhl.pkl` los crean `hockey_beisbol/mlb.py` y `hockey_beisbol/nhl.py`.
