# Biblioteca: qué datos hay para estudiar cada apuesta de Bet365

Actualizado el 15/12/2026. Solo fuentes gratis y sin registro (ver `scripts/comite/` y las reglas del comité). **Ninguna celda
usa cuotas sacadas de Bet365**: el histórico con cuotas de Bet365 solo existe en football-data.co.uk (fútbol 1X2, AH y
más/menos 2,5). Para el resto se estudia con el precio de un mercado de intercambio o de predicción (Smarkets,
Polymarket, Kalshi, Betfair en datos ya descargados) y se compara después con lo que paga Bet365.

**Cómo leer la tabla**
- *Histórico*: datos ya descargados con precio (o solo resultados, cuando se dice) y años que cubren.
- *Registro*: fotos que se toman solas hacia delante desde la fecha indicada (apertura, horas antes, cierre) y liquidación
  con el resultado oficial. Siglas de los registros:
  - **SMK-c** = Smarkets cierre (fotos a ≤ 80 min y ≤ 20 min, todos los mercados y deportes de partido) + liquidación —
    `registro-mercados.yml`, rama `mercados-registro`, desde el 9/12/2026.
  - **SMK-a** = Smarkets apertura y horas antes (fotos cada 3 h de 26 h a 80 min antes, mismos ids que SMK-c) —
    `smarkets-apertura.yml`, rama `smarkets-apertura-registro` + release `biblioteca-libro` (`smk_<día>`), desde el 11/12/2026.
  - **LIBRO** = libro real (bid/ask) de Polymarket y Kalshi en todos los mercados de deportes: partidos cada 15 min
    desde 30 h antes y en directo, futuros cada 6 h (cada hora en su última semana), liquidación oficial —
    `biblioteca-libro.yml`, rama `biblioteca-libro-registro` + release `biblioteca-libro` (`libro_<día>`), desde el 11/12/2026.
  - **ESPN** = biblioteca viva (3 fotos al día: resultado, parciales, goles por minuto y la línea de la casa de ESPN; desde
    el 11/12/2026 también la línea de apertura) — `biblioteca-viva.yml`, rama `biblioteca-viva`, desde oct-nov 2026.
  - Registros de un estudio concreto: `poly-empate-libro` (empate en directo, libro Polymarket), `smarkets-empate-vivo`,
    `laboratorio-directo`, `pago-anticipado-papel` (2UP), `viento-props` (props NFL con viento), `virtuales-vigia`.
- *Estado*: **uso** (se apuesta), **vigila** (en papel o vigilancia), **no** (estudiado y descartado), **registra** (sin
  histórico suficiente: se acumulan datos), **—** (aún sin estudiar).

## Tabla deporte × mercado

| Deporte | Mercado | Histórico (fuente, años) | Registro hacia delante | Estado |
|---|---|---|---|---|
| Fútbol | 1X2 | Sí: football-data (B365 y Pinnacle apertura/cierre, BFEC) 2005-2027, 22 ligas + 16 extra (cierre 2012+); Polymarket 2024-26 | SMK-a, SMK-c, LIBRO, ESPN | Empate **uso**; local/visitante vs Pinnacle **vigila**; 197 reglas **no** |
| Fútbol | Doble oportunidad / empate no válido | Derivable del 1X2 (football-data) | SMK-a, SMK-c | — (se estudia con el 1X2) |
| Fútbol | Hándicap asiático | Sí: football-data (B365/Pinnacle AH, cierre desde 2019-20) 2005-2027 | SMK-a, SMK-c, LIBRO (spreads) | **no** (436 variantes) |
| Fútbol | Más/menos goles 2,5 | Sí: football-data 2005-2027 | SMK-a, SMK-c, LIBRO, ESPN (total) | **no** |
| Fútbol | Más/menos otras líneas y por equipo | Parcial: Polymarket 2024-26 (último precio) | SMK-a, SMK-c, LIBRO | **registra** |
| Fútbol | Ambos marcan | Parcial: Polymarket 2024-26 (último precio) | SMK-a, SMK-c, LIBRO | **registra** |
| Fútbol | Córners (total, hándicap, 1.ª parte) | No con precio (solo estadística: football-data, StatsBomb, ESPN) | SMK-a, SMK-c | **registra** |
| Fútbol | Tarjetas | No con precio (estadística football-data) | SMK-a, SMK-c | **registra** |
| Fútbol | Goleador (cualquier momento, primero, último), tiros de jugador | No con precio (goles por minuto: ESPN, StatsBomb, martj42) | SMK-a, SMK-c | **registra** |
| Fútbol | Marcador exacto | Parcial: Polymarket 2024-26 | SMK-a, SMK-c, LIBRO | **vigila** («no» a +30 min, en papel) |
| Fútbol | Descanso/final | No con precio (resultados al descanso: football-data) | SMK-a, SMK-c | **registra** |
| Fútbol | 1.ª y 2.ª parte (resultado y goles) | Parcial: Polymarket 1.ª parte 2024-26; Football Charts 76.989 partidos (minutos de gol, sin precio) | SMK-a, SMK-c, LIBRO | Directo 1.ª parte **uso** |
| Fútbol | Directo (goles, empate, menos al final) | Sí: Polymarket 2024-26 (28.857 partidos), LiveScore, ESPN | poly-empate-libro, smarkets-empate-vivo, laboratorio-directo, LIBRO (todos los mercados en directo) | 2 goles min 22-26 **uso**; empate y menos al final **vigila** |
| Fútbol | Pago anticipado 2UP | Sí: football-data 2005-26 | pago-anticipado-papel | **vigila** |
| Baloncesto | NBA ganador, hándicap, total | Sí: SBR (archivo), minmaxxxer 2024-27 (cierre), edushinka 2021-26; ESPN 2007-27 con trío arbitral, TL/faltas y cuotas core 2017-27 (`nbaest__espn_nba_*`) | SMK-a, SMK-c, LIBRO, ESPN (línea apertura y cierre) | **vigila** (pausada); árbitros/calendario/altitud **no** |
| Baloncesto | NBA 1.ª parte y cuartos | No con precio (marcador por cuartos 1996-2025) | SMK-a, SMK-c, LIBRO | **registra** |
| Baloncesto | Props de jugadores (puntos, rebotes, asistencias) | No (solo estadísticas sportsdataverse) | SMK-a, SMK-c, LIBRO (Kalshi y Polymarket) | **registra** |
| Baloncesto | NCAAB, Euroliga y otras ligas | NCAAB: SBR 2007-21; ESPN 2007-27 con oficiales, TL/faltas y cierre core 2017-27 (`nbaest__espn_ncaab_*`); resto no | SMK-a, SMK-c, LIBRO, ESPN | NCAAB trío arbitral → menos **vigila** (papel propuesto); resto NCAAB **no**; otras ligas **registra** |
| Tenis | Ganador del partido | Sí: Sackmann 1968-2026 (resultados), minmaxxxer 2025-26 (apertura y cierre), Polymarket 2024-26 | SMK-a, SMK-c, LIBRO, ESPN (resultados) | ATP Elo **uso** (con la clave); WTA **no** |
| Tenis | Sets (resultado exacto, ganador del set, algún set a cero) | No con precio (marcadores por set: Sackmann) | SMK-a, SMK-c | **registra** |
| Tenis | Juegos (más/menos, por jugador) | Parcial: Polymarket 2024-26 | SMK-a, SMK-c, LIBRO | **registra** |
| Tenis | Hándicap de juegos y de sets | No | SMK-a, SMK-c | **registra** |
| Tenis de mesa | Ganador, sets, puntos | No con precio (Elo y resultados) | SMK-c (miles de partidos al día) | **registra** |
| Fútbol americano | NFL hándicap y total | Sí: nflverse 1999-2026 (cierre) | SMK-a, SMK-c, LIBRO, ESPN | Viento ≥10 mph → menos **uso**; teaser **vigila**; resto **no** |
| Fútbol americano | NFL/NCAAF props y parciales | Sí: Kalshi y Polymarket 2024-26 (precio real de compra, 5.228 apuestas) | viento-props (con viento), LIBRO (todos los partidos), SMK | **no** (Kalshi lo descuenta) / **registra** |
| Fútbol americano | NCAAF hándicap y total | ESPN 2014-2026 (resultados), viento previsto | SMK, LIBRO, ESPN | **no** |
| Béisbol | MLB ganador y run line | Sí: SBR 2010-21, minmaxxxer 2025, Retrosheet (resultados) | SMK-a, SMK-c, LIBRO, ESPN (en temporada, desde marzo) | **no** |
| Béisbol | MLB F5, totales, props | No con precio | SMK, LIBRO (en temporada) | **registra** |
| Hockey | NHL ganador y total | Sí: minmaxxxer 2025-27, jjerlee (DraftKings) 2024-25, SBR | SMK-a, SMK-c, LIBRO, ESPN | **no** |
| Hockey | Puck line, periodos, goleador, props | No con precio (goles por minuto: jjerlee) | SMK-a, SMK-c, LIBRO | **registra** |
| Esports | CS2, Dota 2, LoL, Valorant ganador | Sí: Polymarket 2024-26 + serie de precios de la biblioteca viva desde mar-2026; OpenDota, Oracle's Elixir | ESPN* (biblioteca viva: Polymarket esports), SMK (CS2, Dota 2), LIBRO | **no** (pausa) |
| Esports | Mapas, rondas, hándicaps, totales | Sí: Polymarket (29.840 partidos) | SMK (CS2, Dota 2), LIBRO | **no** |
| Golf | Ganador del torneo, top N, cara a cara | Parcial: Polymarket 2024-26 (~500 mercados, último precio) | LIBRO (futuros cada 6 h, cada hora la última semana) | **registra** |
| F1 | Ganador de carrera, podio, campeón | Resultados 1999-2026 sin precio | LIBRO (en temporada, desde marzo; ahora futuros) | **registra** |
| Dardos | Ganador, 180s, primero en hacer 180 | No | SMK-a, SMK-c | **registra** |
| Snooker | Ganador | No | SMK-a, SMK-c | **registra** |
| Balonmano | Ganador (tiempo reglamentario) | No | SMK-a, SMK-c | **registra** |
| Voleibol | Ganador, más/menos puntos, hándicap | No | SMK-a, SMK-c | **registra** |
| Rugby | Union y League: ganador, hándicap, total | Resultados ESPN 2015-26; NRL/AFL cierre edushinka 2022-26; Betfair AU | SMK-a, SMK-c, LIBRO | AFL/NRL **no**; resto **registra** |
| Críquet | Ganador, mejor bateador, carreras | Sí: cricsheet (bola a bola), edushinka 2023-26, Polymarket 2024-26 | SMK-a, SMK-c, LIBRO | **no** (rocío) |
| Boxeo / MMA | Ganador, método, asaltos | UFC: 6.580 combates 2013-26 con cuotas (Kaggle), Polymarket 2024-26 | SMK-a, SMK-c (boxeo; MMA si lo ofrece), LIBRO (UFC en Polymarket y Kalshi) | UFC **vigila**; resto **registra** |
| Carreras | Caballos, trotones y galgos: ganador y colocado | Sí: Betfair ANZ 2020-2026 (BSP, precio previo y a la salida; release `carreras_anz__*`), PMU Francia 2010-2026 (cajón, orejeras, cuota de la mañana, dividendos), tiempo por sede (`carreras_tiempo_*`); BSP RU/IRL 403 | SMK-c (cierre y liquidación; no apertura), `carreras-papel` (galgos lay, mensual) | **no** (109 variantes, 1 marginal en papel: lay galgos, solo exchange) |
| Especiales | Campeones, MVP, máximo goleador, Balón de Oro, futuros | Parcial: Kalshi (3,97 M mercados con precio real), Polymarket (sin serie de precios) | LIBRO (cada 6 h, cada hora la última semana) | Kalshi **no**; Polymarket **registra** |
| Virtuales | Esoccer y fútbol virtual | Registro propio | virtuales-vigia | **vigila** |

\* La biblioteca viva guarda la serie de precios de Polymarket esports (varias fotos al día) junto a ESPN.

## Registros vivos (comprobado el 11/12/2026)

| Registro | Workflow | Rama de datos | Último commit | Estado |
|---|---|---|---|---|
| Smarkets cierre + liquidación | registro-mercados.yml | mercados-registro | 11/12 07:26 UTC | vivo (bucle de 10 min; 2.723 eventos liquidados) |
| Smarkets apertura | smarkets-apertura.yml | smarkets-apertura-registro | 15/12 06:00 UTC | vivo desde el 11/12 (se relanza solo; ~240 eventos y ~8.000 mercados por foto; días 11-14/12 ya en la release) |
| Libro Polymarket + Kalshi | biblioteca-libro.yml | biblioteca-libro-registro | 15/12 07:21 UTC | vivo desde el 11/12 (barrido cada 15 min, se relanza solo; ~100-115 MB por día en la release; liquidación en marcha) |
| Biblioteca viva (ESPN, Polymarket esports, football-data) | biblioteca-viva.yml | biblioteca-viva | 11/12 06:50 UTC | vivo (cron) |
| Empate en directo (Polymarket) | poly-empate-libro.yml | poly-empate-libro-registro | 11/12 07:26 UTC | vivo |
| Empate en directo (Smarkets) | smarkets-empate-vivo.yml | smarkets-empate-vivo-registro | 11/12 07:07 UTC | vivo |
| Pago anticipado 2UP (papel) | pago-anticipado-papel.yml | pago-anticipado-registro | 11/12 06:15 UTC | vivo |
| Props NFL con viento | viento-props.yml | viento-props-datos | 11/12 04:24 UTC | vivo (guarda solo cuando hay partido) |
| Virtuales | virtuales-vigia.yml | virtuales-registro | 11/12 07:24 UTC | vivo |
| Galgos lay (papel) | carreras-papel.yml | carreras-papel | — | nuevo (15/12; liquida cada mes publicado por Betfair Data Scientists) |
| Picks enviados (CLV) | picks-gratis.yml y otros | registro-picks | 11/12 07:30 UTC | vivo |
| Polymarket operaciones con cartera (todas, deportes 2024-26) | poly-ganadores.yml | release `poly-operaciones` | 17/12 | descarga histórica encadenada (~560 M filas estimadas) + diario 09:17 UTC (eventos cerrados en los últimos 4 días) |

## Formato de los registros nuevos

- **LIBRO** (`scripts/comite/biblioteca_libro/libro_prediccion.py`): ficheros `fotos/<día>/<HHMMSS>.jsonl.gz`; una línea
  de cabecera por barrido (`{"tipo":"barrido","t":…,"fuente":"poly"|"kalshi",…}`), el catálogo de cada mercado la
  primera vez que aparece (`{"tipo":"m",…}`: pregunta, tipo de mercado, línea, lados, inicio, fin, deporte), y las fotos
  **solo cuando el precio cambia**: `["P", id, bid0, tamaño, ask0, tamaño]` (Polymarket, lado 0; el lado 1 es el espejo)
  y `["K", ticker, yes_bid, yes_ask, último, volumen]` (Kalshi). Liquidación: `["R", fuente, id, resultado]`. El precio
  de un mercado a la hora t es la última foto guardada antes de t (la primera foto de cada relevo, cada ~5,5 h, va completa).
- **SMK-a** (`scripts/comite/biblioteca_libro/smarkets_apertura.mjs`): mismo formato de fila que `mercados-registro`
  (`{t, ev, dep, nombre, inicio, faltan, comp, merc:[{id, n, c:[{id, n, back, lay, vb}]}]}`) con una cabecera por
  barrido y solo los contratos cuyo precio cambió. Los resultados están en `mercados-registro/resultados.jsonl.gz`.
- Los días cerrados se empaquetan en la release `biblioteca-libro` (un fichero por día y fuente) y la rama se queda solo
  con el día en curso (`scripts/comite/biblioteca_libro/empaquetar.sh`).

- **POLY-OPS** (`scripts/comite/poly_ganadores/`, release `poly-operaciones`): TODAS las operaciones de mercados de deportes
  de Polymarket (fútbol, NFL, NBA, NHL, MLB, NCAA, tenis, UFC, esports, golf, F1, críquet, futuros…) desde 2024 con la data-api v2
  (`/v2/trades?event_id=…&taker_only=false`, paginada con cursor; la v1 `/trades` responde 410 desde nov-2026).
  `catalogo.jsonl.gz`: una línea por evento cerrado (`ev, t, slug, dep, serie, ini, fin, partido, m:[{id, cid, q, mt, l, lados,
  res, v, fee, neg, gi}]`): `res` = precios finales oficiales (liquidación; [0,5, 0,5] = nulo), `fee` = [rate, exponente] de la
  comisión de tomador (`sports_fees_v2`: fee = acciones·p·rate·(p(1−p))^exp; los creadores no pagan). 355.658 eventos y 4,49 M
  mercados (57 mil M$ de volumen) a 17/12/2026. Operaciones: `ops_<AAAA-MM>_r<run>.tsv.gz` (mes de inicio del evento; un fichero
  por mes y run, se leen todos juntos con `zcat ops_<mes>_r*`), TSV `t mercado lado op precio acciones cartera rol`: `op` B/S,
  `lado` 0/1, `rol` T tomador / M creador (en cada transacción la API da primero al tomador). `cartera` es un seudónimo
  (`w` + 12 hex de sha256): nunca se guarda la dirección ni nombres. `hechos.txt` = eventos ya descargados. El diario añade
  los eventos cerrados en los últimos 4 días (ya con liquidación). Análisis: `analisis.sh` (posiciones → ganadores → copiar →
  cruce), resultados en scripts/comite/exploracion_8dic/RESULTADOS.md.

## Lo que sigue sin cubrir y por qué

- **Cuotas de Bet365 fuera del fútbol 1X2/AH/2,5**: no hay ninguna fuente gratis y legal; está prohibido sacarlas de la
  web. Se estudia con el precio de Smarkets/Polymarket/Kalshi y se compara con Bet365 a mano en el momento de apostar.
- **Histórico con precio de córners, tarjetas, goleadores, descanso/final, sets y juegos de tenis, cuartos de NBA, F5
  de MLB, puck line, dardos, snooker, balonmano y voleibol**: no existe gratis (solo muestras de pago o Betfair BASIC, que
  requiere cuenta). Queda el registro hacia delante: con ~1 partido por mercado y día harán falta meses para tener n
  suficiente en el CIEGO.
- **Apertura de carreras y tenis de mesa**: miles de eventos al día; solo se fotografía el cierre (SMK-c).
- **Golf y F1 en Smarkets**: Smarkets los ofrece como mercados a largo plazo, que su registro excluye; quedan cubiertos
  por LIBRO (Polymarket y Kalshi).
- **tennis-data.co.uk** (cuotas de Bet365 en tenis desde 2001): responde 403 desde el contenedor y no figura entre lo
  conseguido por `biblioteca-huecos.yml`; el tenis se estudia con minmaxxxer 2025-26 y con el registro hacia delante.
