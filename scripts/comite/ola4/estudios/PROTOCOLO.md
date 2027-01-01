# Protocolo «estudiador del mercado mundial» (1/01/2027)
**Escrito antes de calcular ninguna ganancia.** Hasta aquí solo se han mirado columnas, fechas y número de filas.

## Por qué estas ideas
Salen de la búsqueda mundial (`CATALOGO.md`) y de llevar a un deporte lo que funciona en otro. He comprobado en `mapa_probado.json`, `RESULTADOS.md` y los protocolos que **ninguna está hecha** (búsquedas: expansión, recién llegado a la división, cambio de conferencia, proveedor de balón, estadio nuevo en fútbol, atardecer, última jornada de grupo, pretemporada corta, líneas que se contradicen en béisbol).

## Listón (el de `REGLAS.md`)
Tres épocas por fecha. Al CIEGO pasa solo lo que gane en ENTRENO y ELEGIR con z ≥ 1 (por día) en las dos. Se abre una vez. Aprueba: ROI ≥ 3 %, n ≥ 100 y z por día ≥ 2 (2,4 si pasan 3 o más). Cuota real si existe; si no, 1,909 y se marca «estimada». Empate con la línea = devuelto (cuenta 0 €).

## Las 9 familias y sus 21 variantes
| Nº | Causa | Señal (se sabe antes) | Apuesta | ENTRENO / ELEGIR / CIEGO |
|---|---|---|---|---|
| 1 | Equipo que llega a la primera división universitaria de baloncesto: nadie tiene datos suyos ([Three Man Weave](https://www.three-man-weave.com/3mw/first-year-di-programs)) | Primera temporada del equipo en la base con ≥ 10 partidos, sin aparecer en 2007 ni 2008. Rival que no sea también nuevo | 1a a favor al hándicap · 1b en contra · 1c a favor solo hasta el 31/12 · 1d en contra solo hasta el 31/12 | 2009-15 / 2016-20 / 2021-26 (temporadas) |
| 2 | Lo mismo en fútbol americano: primer año en la FBS | Conferencia FBS este año y no el anterior | 2a a favor · 2b en contra | 2007-14 / 2015-19 / 2020-26 |
| 3 | Cambio de conferencia: viajes, rivales y árbitros nuevos | FBS los dos años, distinta conferencia (Big East→AAC y divisiones de la misma no cuentan). Partido de conferencia contra uno que no es nuevo | 3a contra el nuevo · 3b a favor | 2007-12 / 2013-22 / 2023-26 |
| 4 | Balón de otra marca: cambia el vuelo y el agarre ([ESPN](https://global.espn.com/football/story/_/id/48541371/premier-league-ball-nike-puma-science-analysis-goals-ryan-ohanlon)) | Primeros 60 días de liga con el balón nuevo. Lista cerrada: D1, D2 2018-19; F1, F2 2017-18 y 2022-23; SP1, SP2 2019-20; P1 2019-20; E1, E2, E3 2021-22; I1 2022-23; B1 2023-24; E0 2025-26; D1, D2 2026-27 | 4a Más 2,5 · 4b Menos 2,5 (cierre de Bet365; antes de jul-2019, media de casas) | hasta 2018 / 2019-21 / 2022-26 |
| 5 | Estadio nuevo en fútbol: se pierde cerca del 24 % de la ventaja de campo ([Pollard 2002](https://pubmed.ncbi.nlm.nih.gov/12477006/)) | Primeros 10 partidos de liga en casa en un campo B, si los ≥ 15 anteriores en casa fueron casi todos (≥ 90 %) en A y B no salía | 5a visitante al hándicap · 5b gana el visitante | hasta 2022 / 2023-24 / 2025-26 |
| 6 | Atardecer: la bola se ve peor entre dos luces ([Swings and Takes](https://swingsandtakes.substack.com/p/t-mobile-park-after-dark?r=1d5107)) | El sol se pone entre 15 y 90 minutos después del inicio, campo sin techo | 6a MLB Menos · 6b béisbol universitario Menos | MLB 2011-16 / 2017-20 / 2021-26; universitario 2023-24 / 2025 / 2026 |
| 7 | Última jornada de la fase de grupos o de liga: todos a la vez y con cuentas de goles | Fechas de calendario de Champions, Europa League, Conference, Libertadores y Sudamericana | 7a Más · 7b Menos (línea principal) | 2017-21 / 2022-23 / 2024-26 |
| 8 | Pretemporada recortada (cierre patronal o pandemia): la puntería y el bateo van atrasados; la defensa coordinada, también | Primeros 21 días de: NFL 2011 y 2020; NBA 2011-12 y 2020-21; NHL 2013, 2021 y 2026-27; MLB 2020 y 2022 | 8a Menos en NBA y MLB, Más en NFL y NHL · 8b justo al revés | 2011-13 / 2020-21 / 2022-26 |
| 9 | Las dos líneas se contradicen (lo aprobado en la NCAAF), llevado al béisbol: nadie anota menos de 0 | Carreras que las cuotas dejan al débil (total y cuota de ganador, Pitágoras 1,83) en el 10 % más bajo de ENTRENO | 9a MLB Más · 9b universitario Más | como la 6 |

**Aviso de honradez.** De la 8 ya se sabía por la prensa que la NFL de 2020 empezó con muchos puntos y la MLB de 2022 con pocas carreras: sus épocas no son del todo ciegas. De la 1, el artículo daba 50,3 % hasta 2021.
Por azar llegarían al ciego 21 × 0,16² ≈ 0,5 variantes.

**Si algo aprueba:** media línea peor, cuota 3 % peor, sin los 5 mejores días ni los 3 mejores equipos, azar barajado 1.000 veces en el mismo mes, cada año.

## Corrección de la familia 5 (escrita tras ver la LISTA de casos, antes de calcular la nueva)
La señal por número de estadio de ESPN no vale: ESPN duplicó los números de muchos campos en 2025-26 (River, Lanús, toda la segunda argentina…) y salían 542 «estadios nuevos» falsos. Se sustituye por una lista cerrada de inauguraciones de verdad desde 2012 (`progs/estadios.py`, hecha de memoria con mes aproximado; el primer partido se fija con el calendario). Señal: los 10 primeros partidos de liga en casa desde esa fecha. Apuesta **5c gana el visitante** (cierre medio de casas, football-data) y **5d empate o visitante = contra el local** (las dos repartidas a la inversa de la cuota). ENTRENO 2012-15, ELEGIR 2016-18, CIEGO 2019-26.
## Familia 10, añadida el mismo día ANTES de calcularla: las casas ajustan tarde cuando cambia el reglamento
Primeros 30 días de liga regular tras un cambio pensado para subir o bajar el tanteo. Lado = lo que la liga anunció que buscaba o lo que la norma causa por lógica. Lista cerrada:
- ENTRENO: NFL 2011 (saque inicial desde la 35: Menos) · NCAAF 2012 (igual: Menos) · NCAAB 2013-14 (menos contacto: Más) · NCAAB 2015-16 (posesión de 30 s: Más).
- ELEGIR: NBA 2018-19 (14 s tras rebote: Más) · NFL 2018 (protección al lanzador: Más) · NCAAB 2019-20 (triple más lejos: Menos) · MLB 2021 (bola menos viva: Menos) · NBA 2021-22 (fin de las faltas provocadas: Menos).
- CIEGO: MLB 2023 (adiós a la defensa acumulada, bases grandes: Más) · NCAAF 2023 (reloj sin parar: Menos) · NCAAB 2023-24 (carga en ataque: Más) · NFL 2024 (saque nuevo: Más) · NFL 2025 (devolución hasta la 35: Más).
- Fuera: MLB 2022 (bateador designado, choca con la familia 8), NFL y NBA 2026 (sentido dudoso), AFL y NRL (entradas 2025-26 reservadas por `estudios_mundo`).
10a lado del cambio · 10b lado contrario. Mismo listón. **No del todo ciega:** de NBA 2021 ya había leído que ganó el Menos. Total: 23 variantes.

# RESULTADOS (1/01/2027)
**0 de 22 variantes aprueban. Solo una llegó a abrir el ciego (8a) y se quedó corta.**

| Variante | ENTRENO | ELEGIR | CIEGO | Veredicto |
|---|---|---|---|---|
| 1a / 1b NCAAB nuevo en la división: a favor / en contra | −25,6 % / +16,8 % (n 27) | +6,4 % / −15,3 % (n 150) | cerrado (n 290) | Cerrada: cambia de signo |
| 1c / 1d lo mismo hasta el 31/12 | −36,4 % / +27,3 % (n 12) | +10,5 % / −19,2 % (n 45) | cerrado | Cerrada |
| 2a / 2b NCAAF primer año en FBS: a favor / en contra | +2,1 % / −11,1 % (n 72) | −21,9 % / +13,9 % (n 32) | cerrado (n 84) | Cerrada |
| 3a / 3b NCAAF conferencia nueva: en contra / a favor | −2,2 % / −6,7 % (n 84) | −4,5 % / −4,5 % (n 209) | cerrado (n 223) | Cerrada |
| 4a / 4b balón nuevo: Más / Menos 2,5 | −4,5 % / −8,1 % (n 313) | −7,2 % / −4,3 % (n 644) | cerrado (n 517) | Cerrada: la frecuencia de Más coincide con la cuota (−0,2 puntos) |
| 5a / 5b estadio nuevo por número de ESPN | no se calculó | | | Señal defectuosa, sustituida |
| 5c / 5d estadio nuevo: visitante / empate o visitante | −21,5 % / −16,2 % (n 163) | −22,6 % / −12,8 % (n 225) | cerrado (n 171) | Cerrada: el local gana 3 puntos MÁS de lo esperado, al revés que el estudio |
| 6a MLB atardecer, Menos | −4,2 % (n 4.028) | −3,1 % (n 2.675) | cerrado (n 4.153) | Cerrada con muestra enorme |
| 6b béisbol universitario atardecer, Menos | +12,7 % z 2,74 (n 394) | +1,2 % z 0,20 (n 313) | cerrado (n 176) | No pasa; no se guarda en papel |
| 7a / 7b última jornada de grupo: Más / Menos | −23,1 % / +18,7 % (n 115) | +3,6 % / −8,9 % (n 136) | cerrado (n 216) | Cerrada |
| **8a pretemporada corta: Menos NBA/MLB, Más NFL/NHL** | **+13,0 % z 2,06 (n 228)** | **+3,8 % z 1,12 (n 605)** | **+7,6 % z 1,52 (n 414)** | **No aprueba: pedía z 2** |
| 8b al revés | −21,3 % | −12,7 % | cerrado | Cerrada |
| 9a / 9b béisbol, las dos líneas se contradicen → Más (MLB / universitario) | +1,1 % (n 562) / −9,5 % (n 188) | −4,4 % (n 794) / −29,3 % (n 226) | cerrado | Cerrada: lo de la NCAAF no se traslada |
| 10a / 10b cambio de reglamento: lado del cambio / contrario | −11,7 % / +2,9 % (n 1.818) | +1,6 % / −10,4 % (n 2.198) | cerrado (n 2.358) | Cerrada: de media las casas NO ajustan tarde |

## La 8a, por dentro (mirado después de abrir; no cambia el veredicto)
- En contra: con media línea peor se queda en −0,9 %; el ciego sin sus 5 mejores días, en −0,9 %; el hockey pierde las dos veces. Su ciego es una sola temporada buena (MLB 2022, +15,0 %) y una mala (NHL 2026, −6,9 %), y la de 2022 ya se conocía por la prensa.
- A favor: las mismas tres semanas de temporadas normales pierden −4,5 % (n 5.245) y las de pretemporada corta ganan +6,8 % (n 1.247). MLB 2020 y 2022 salen positivas las dos.

## Regla congelada en PAPEL: «MLB tras el cierre patronal»
- **Se activa solo si** el primer partido de pretemporada de la MLB de 2027 empieza al menos 10 días después de lo previsto por el cierre patronal, o si se retrasa la jornada inaugural del 24/03/2027.
- **Apuesta en papel:** Menos en el total principal de todos los partidos de liga regular de los 21 primeros días, con la última cuota previa, si es ≥ 1,87. Una unidad por partido.
- **Examen:** el día 22 (14/04/2027 si abre en fecha). Aprueba con n ≥ 100, ROI ≥ 3 % y z por día ≥ 2.
- **Aviso:** con unos 270 partidos hace falta cerca de +12 % para llegar a z 2, así que lo probable es que no llegue aunque el efecto sea real. Si queda entre 0 y 2, espera al siguiente caso; no se baja el listón.
- Hockey fuera de la regla: decidido después de ver los datos, y por eso solo vale lo que pase en 2027.

## Fallos y desvíos
1. La 9a no podía usar las épocas de la 6 (cuota de ganador solo desde 2017): 2017-19 / 2020-22 / 2023-26, escrito en el programa antes de ver el resultado.
2. La 5 se rehízo: ESPN cambió los números de estadio en 2025-26 y daba 542 estadios falsos.
3. La 10 se calculó primero sin los totales universitarios de 2012, 2013 y 2015 (no estaban en esa base); se completó con la misma regla y cuota supuesta 1,909. Tampoco pasaba la primera vez.
4. La 10 se parece a una idea ya cerrada el 22/12 («la línea va por detrás tras cambios de reglas», 90 variantes, 0 aprueban). La vi después de escribirla; confirma lo mismo por otro camino.
5. En la 6a faltan 5 campos con techo móvil (no tenían coordenadas) y Arlington y Miami entran como descubiertos. No cambia nada: pierde con 6.700 partidos.
6. La comprobación física del tenis (bolas nuevas y viejas) no se hizo: el archivo público punto a punto de Sackmann ya no responde (404).
7. La lista de estadios nuevos es de memoria, con fechas aproximadas.

Salidas: `salida_1_2_3.txt`, `salida_4_5.txt` (solo vale la parte 4), `salida_5.txt`, `salida_6_7_9.txt`, `salida_8.txt`, `salida_8_diagnostico.txt`, `salida_10.txt`.

8. Recuento: la tabla inicial decía 21 variantes, pero sumaba 20. Con las 2 de la familia 10 son 22 calculadas (la 5c/5d sustituye a la 5a/5b, que no se calculó).
9. En la 2, la lista de «ascendidos» de 2022 incluía 6 equipos de la WAC que no eran FBS. Solo tocaba al ciego, que no se abrió.
