# Biblioteca de datos históricos (fuentes gratuitas y legales)

Esta carpeta reúne en parquet (zstd) los históricos de fútbol, tenis, NBA, NHL y cuotas de cierre que se pueden descargar gratis. Todo es reproducible con `descargar.py`. Los ficheros brutos (unos 750 MB) NO se versionan: van a la carpeta `--raw` (por defecto `$BIBLIO_RAW` o `./biblioteca_raw`). Aquí solo quedan resúmenes compactos: 32 parquet, unos 48 MB en total, y ninguno pasa de 11 MB.

```bash
# todo (descargas + resúmenes)
BIBLIO_RAW=/ruta/a/raw python3 -I biblioteca_datos/descargar.py
# solo una parte
python3 -I biblioteca_datos/descargar.py fd fd_new          # football-data
python3 -I biblioteca_datos/descargar.py hf git statsbomb   # HF, GitHub, StatsBomb
python3 -I biblioteca_datos/descargar.py build:fd build:nba # rehacer un resumen concreto
python3 -I biblioteca_datos/calidad.py                       # controles -> calidad.txt + cobertura.csv
```

Sobre la idempotencia: un fichero que ya está en raw no se vuelve a pedir. Las temporadas en curso (2025-26 y 2026-27) y los `new/*.csv` se refrescan si tienen más de un día. Los repos git hacen `pull --ff-only`. Para forzar la descarga de todo, usa `--force`. Solo hace falta la biblioteca estándar más pandas y pyarrow. La primera descarga completa tarda unos 15 minutos, y la mayor parte es StatsBomb (3.961 partidos de eventos, unos 10 GB que se resumen al vuelo y se descartan).

Antes de redistribuir o usar comercialmente, mira la licencia de cada fuente en su sección. Las licencias **NC** (Sackmann y Live Tennis API) solo permiten uso **no comercial**, es decir, investigación interna.

---

## 1. Fútbol

### 1.1 football-data.co.uk, ligas principales: `futbol/fd_europa_2005_2027.parquet`
- **Fuente**: `https://football-data.co.uk/mmz4281/<temporada>/<div>.csv` (www redirige al dominio sin www).
- **Licencia**: datos gratuitos para uso personal o de investigación. No tienen licencia abierta, así que no se pueden redistribuir y se cita la fuente.
- **Cobertura**: 22 divisiones (E0-E3, EC, SC0-SC3, D1, D2, I1, I2, SP1, SP2, F1, F2, N1, B1, P1, T1, G1) en 22 temporadas, de 2005-06 a 2026-27 (en curso, hasta el 30-11-2026). Son 164.945 partidos y 484 CSV.
- **Columnas** (209): `Div, Season, Date, Time, HomeTeam, AwayTeam, FTHG, FTAG, FTR, HTHG, HTAG, HTR`, estadísticas (`HS, AS, HST, AST, HC, AC, HF, AF, HY, AY, HR, AR`) y todas las cuotas que publica la web:
  - **1X2 "apertura"**, recogida el viernes por la tarde o el martes para jornadas entre semana. No es la primera cuota publicada. Columnas `B365H/D/A` (desde 2005), `PSH/D/A` (Pinnacle, desde 2012-13), `BW, IW, WH, VC, LB…`, `Max/Avg` y `BbMx/BbAv` (Betbrain, 2012-2019).
  - **1X2 de cierre**: `PSCH/PSCD/PSCA` (Pinnacle, desde 2012-13), `B365C*, BWC*, IWC*, WHC*, VCC*, MaxC*, AvgC*` (desde 2019-20), `BFEC*` (Betfair Exchange, desde 2024-25), `1XBC*`, `BMGMC*`, etc.
  - **Over/Under 2.5** y **hándicap asiático** (`AHh`, `AHCh`, `B365AHH`, `PCAHH`, …), tanto previos como de cierre (los de cierre desde 2019-20).
  - `HxG/AxG` (xG por partido), nuevo en 2026-27 (84 % de cobertura).
- **Ojo**: **Pinnacle desaparece de football-data el 14-01-2026**. Hay `PSCH` en el 39 % de 2025-26 y en el 0 % de 2026-27. Desde entonces, la referencia "sharp" de cierre es `BFEC*` (Betfair Exchange, cubre el 94-100 %) y `AvgC/MaxC`. Las columnas con menos de 200 valores se eliminan. Las cuotas van en float32.

### 1.2 football-data.co.uk, ligas extra: `futbol/fd_ligas_extra.parquet`
- **Fuente**: `https://football-data.co.uk/new/<PAIS>.csv`, con la misma licencia que la 1.1.
- **Cobertura**: 16 ligas (ARG, AUT, BRA, CHN, DNK, FIN, IRL, JPN, MEX, NOR, POL, ROU, RUS, SWE, SWZ, USA), de 2012 a 2026-27. Son 64.265 partidos.
- **Columnas**: `Country, League, Season, Date, Time, Home, Away, HG, AG, Res`, y solo cuotas de **cierre**: `PSC*` (Pinnacle), `MaxC*`, `AvgC*`, `BFEC*` y `B365C*` (estas dos solo recientes), más `Code`. **No hay descanso, ni estadísticas, ni apertura.**

### 1.3 StatsBomb Open Data: `futbol/statsbomb_partidos.parquet` + `futbol/statsbomb_eventos_minuto.parquet`
- **Fuente**: `https://raw.githubusercontent.com/statsbomb/open-data/master/data/` (competitions, matches y events).
- **Licencia**: StatsBomb Public Data User Agreement. Es gratuita, exige citar a StatsBomb y poner su logo si se publica algo. No es para uso comercial de los datos crudos.
- **Cobertura**: **los 80 pares competición-temporada y 3.961 partidos completos** (no solo la primera parte):
  - Temporadas completas útiles: La Liga 2004/05-2020/21 (solo partidos del Barça), Premier League 2015/16 (380), Serie A 2015/16 (380), Ligue 1 2015/16, 2021/22 y 2022/23 (parciales, 435 en total), Bundesliga 2015/16 y 2023/24 (Leverkusen), **FA WSL** 2018/19-2023/24 (457), **NWSL** 2018 y 2023 (173), **Liga F** 2023/24 (240), **Frauen-Bundesliga** 2023/24 (132), **Serie A femenina** 2023/24 (130), **Indian Super League** 2021/22 (115).
  - Torneos: Mundiales masculinos (8) y femeninos (2), Euro 2020, Euro 2024 y Euro femenina 2022 y 2025, Copa América 2024 y AFCON 2023.
  - Con muy pocos partidos: MLS 2023 (6), finales de Champions League y otros históricos.
- **`statsbomb_partidos`**: una fila por partido con competición, género, temporada, fecha, equipos y marcador, y por equipo (`_h` local, `_a` visitante) los totales de `shot`, `shot_pen`, `sot` (a puerta), `goal`, `goal_og`, `corner`, `box_pass` (pases completados al área), `yellow`, `red`, `xg` y los goles al descanso (`ht_h/ht_a`).
- **`statsbomb_eventos_minuto`** (430.165 filas): columnas `match_id, period(1-4), minute, second, team(0 local/1 visitante), type, xg`. Los tipos son `shot, shot_pen, sot, goal, goal_og, corner, box_pass, foul, yellow, red, sub, period_end`. Para tener series por minuto: `E.groupby(['match_id','minute','team','type']).size()`.
- La tanda de penaltis (periodo 5) se excluye. Los goles de los eventos coinciden con el marcador en el 99,5 % de los partidos; las diferencias son partidos con prórroga o penaltis en el marcador oficial.

### 1.4 Football Charts, minutos de gol en 92 ligas: `futbol/footballcharts_goles_minuto.parquet`
- **Fuente**: HF `Damir81/football-charts-results-goal-timing` (DOI 10.5281/zenodo.22295583). **Licencia CC BY 4.0.**
- **Cobertura**: 76.989 partidos de 92 ligas en 42 países, de 2023 a 2026. Incluye segundas y terceras divisiones (Serie C, 3. Liga, 1ª RFEF, National League), ligas nórdicas y bálticas, A-League, K League, J-League, Saudi y ligas femeninas.
- **Columnas**: `league, league_name, country, season, match_date, kickoff_utc, home_team, away_team, ht_result, ft_result, home_goals, away_goals, result, first_goal_time, all_goal_times`. Los minutos de descuento siguen contando, así que 45+2 aparece como 47. **No incluye cuotas.**

### 1.5 openfootball: `futbol/openfootball_resultados.parquet`
- **Fuente**: `git clone https://github.com/openfootball/football.json`. **Licencia CC0** (dominio público).
- **Cobertura**: 89.706 partidos de 44 ligas entre 2010 y 2026. Incluye **A-League (au.1)**, Liga MX, Brasileirão A y B, Argentina, Colombia, Copa Libertadores, MLS 2025, China, Japón, Marruecos, Egipto, Argelia y las europeas. El descanso aparece cuando la fuente lo trae.
- **Columnas**: `league, league_name, season, date, time, round, home, away, fthg, ftag, hthg, htag`.

### 1.6 Selecciones: `futbol/internacional_resultados.parquet`, `internacional_goles_minuto.parquet`, `internacional_penaltis.parquet`
- **Fuente**: `git clone https://github.com/martj42/international_results`. **Licencia CC0.**
- **Cobertura**: 50.093 partidos internacionales (1872 a nov-2026), 47.914 goles con minuto, goleador, penalti y gol en propia, y 734 tandas de penaltis.

### 1.7 World Football Database: `futbol/wfd_resultados_historicos.parquet`
- **Fuente**: HF `mattcrawford/world-football-match-results`. **Licencia CC BY 4.0.**
- **Cobertura**: 114.654 resultados de 57 competiciones (EFL histórica 1888-1992, National League 2005-26, Austria, Eredivisie, Mundiales, Euros y UEFA desde 2011). El descanso es parcial.

### 1.8 Cuotas de cierre de ligas top en 2025-26 (minmaxxxer, CC BY 4.0)
Ficheros `futbol/minmaxxxer_premier_league_2025_26_closing_odds.parquet` (380 partidos) y `futbol/minmaxxxer_laliga_serie_a_bundesliga_2025_26_closing_odds.parquet` (1.066).

### Ya existente fuera de esta carpeta (no se duplica)
`radar-betfair/analizador/fc.json`: 207.000 partidos de 245 ligas con minutos de gol.

---

## 2. Tenis

### 2.1 Jeff Sackmann (espejo en HF): `tenis/sackmann_*.parquet`
- **Fuente**: HF `Aneeshers/tennis-sackmann-archive`, un espejo de `JeffSackmann/tennis_atp`, `tennis_wta` y `tennis_slam_pointbypoint`. **Los repos originales de GitHub ya no son accesibles** (se clonan pidiendo credenciales). **Licencia CC BY-NC-SA 4.0**: no comercial, con atribución y compartir igual.
- **Ficheros**:
  - `sackmann_atp_principal_1991_2026.parquet`: 112.768 partidos. El 90 % tiene estadísticas de saque (`w_ace, w_df, w_svpt, w_1stIn, w_1stWon, w_2ndWon, w_SvGms, w_bpSaved, w_bpFaced` y sus equivalentes `l_*`), además de ranking, edad, superficie, ronda, `score` y `minutes`.
  - `sackmann_atp_qual_challenger_2000_2026.parquet`: 191.363 partidos (70 % con estadísticas).
  - `sackmann_wta_principal_1991_2026.parquet`: 97.614 partidos (49 % con estadísticas).
  - `sackmann_wta_qual_itf_2010_2026.parquet`: 361.814 partidos (15 % con estadísticas).
  - `sackmann_jugadores.parquet`: jugadores ATP y WTA (mano, fecha de nacimiento, país, altura).
  - `sackmann_slam_pbp_indice_partidos.parquet`: índice de 10.513 partidos de Grand Slam 2011-2024 con datos punto a punto. Los puntos (unos 330 MB) se pueden descargar añadiendo `-points.csv` al regex de `HF_SETS`; aún no están resumidos.
- Los datos llegan hasta finales de mayo o principios de junio de 2026.

### 2.2 Cuotas de apertura y cierre 2025-26: `tenis/cuotas_atp_wta_2025_2026.parquet`
- **Fuente**: HF `minmaxxxer/atp-wta-matches-with-odds`. **Licencia CC BY 4.0.**
- **Aviso (26/12/2026)**: quien lo subió no dice de qué web salen las cuotas, y los identificadores de torneo y jugador recuerdan a los de Flashscore/OddsPortal. Sin aclararlo, no usarlo en estudios nuevos. Ningún aviso activo depende de él.
- **Cobertura**: 11.455 partidos ATP y WTA de 2025-2026, con el esquema de Sackmann más `winner_open_prob, winner_close_prob, *_close_fair_odds, *_best_close_odds, bookmakers`.

### 2.3 Live Tennis API, índice de partidos: `tenis/livetennis_partidos_2023_2026.parquet`
- **Fuente**: HF `livetennisapi/tennis-point-by-point`. **Licencia CC BY-NC 4.0.**
- **Cobertura**: 214.040 partidos de ATP, WTA, Challenger e ITF (2023 a nov-2026), con torneo, nivel, superficie, ronda y hora. El punto a punto público es solo una muestra de octubre de 2026 y no se ha incluido.

### Ya existente
`/tmp/claude-0/hf/tenis` (ATP/WTA 2025-26 con probabilidades de apertura y cierre) es la misma fuente que la 2.2, que ahora queda versionada aquí.

**tennis-data.co.uk está bloqueado** por el proxy (403). Sus cuotas históricas de Bet365 y Pinnacle desde 2001 **no se han podido descargar**.

---

## 3. Baloncesto (NBA)

### 3.1 Marcador por cuartos: `nba/nba_cuartos_1996_2025.parquet`
- **Fuente**: HF `cdechoch/nba-data-archive`, en concreto `per_season/nbastats/*.parquet` (jugada a jugada de stats.nba.com, unos 400 MB en raw). **Licencia Apache-2.0.** Las fechas y el Elo se cruzan con `git clone https://github.com/Neil-Paine-1/NBA-elo` (**MIT**).
- **Cobertura**: 36.668 partidos de temporada regular y playoffs, de 1996-97 a 2024-25 (`season` = año de inicio).
- **Columnas**: `game_id, season, season_type(rg/po), home, away, home_pts, away_pts, n_periods, h_q1..h_q4, a_q1..a_q4, h_ot, a_ot, date, elo1_pre, elo2_pre, elo_prob1`.
- **Calidad**: la suma de los cuartos coincide con el marcador final en el 100 % de los casos. Hay fecha en el 99,2 %; el 0,8 % restante no cruzó por diferencias de abreviatura.

### 3.2 `nba/nba_elo_partidos_1947_2025.parquet`
Contiene 75.685 partidos (1946-47 a 2024-25) con fecha, equipos, marcador, Elo antes y después y probabilidad Elo. Licencia MIT.

### 3.3 Cuotas (minmaxxxer, CC BY 4.0)
- `nba/minmaxxxer_nba_2024_25_closing_lines_ats.parquet` y `..._2025_26_...`: líneas de cierre de spread, total y moneyline con resultado ATS.
- `nba/minmaxxxer_nba_2026_27_odds.parquet`: temporada en curso.
- `multi/minmaxxxer_pinnacle_closing_lines_nba_nhl_2026_10.parquet`: cierres de Pinnacle en NBA y NHL, octubre de 2026.
- `multi/cierre_vs_resultado_14_ligas.parquet` (ver la sección 5) incluye NBA 2021-2026 con probabilidad de cierre sin margen.

---

## 4. Hockey (NHL)

### 4.1 `nhl/nhl_partidos_periodos_2013_2026.parquet`
- **Fuente**: HF `jjerlee/nhl-analytics` (`games` y `playbyplay`, 5,6 millones de eventos). **Licencia MIT.**
- **Cobertura**: 17.593 partidos, del 01-10-2013 al 01-12-2026.
- **Columnas**: las de `games` (fecha, equipos, marcador, `period_ending` REG/OT/SO, xG, HDCF, GSAx), más goles por periodo (`h_p1..h_p3, h_ot, a_*`), tiros a puerta por periodo (`sog_h_p1..`) y `goles_min` (por ejemplo `h12.5;a33.1`, minuto de partido de cada gol sin contar la tanda).
- **Calidad**: la suma de los periodos coincide con el final en el 100 % de los partidos decididos en tiempo reglamentario.

### 4.2 Cuotas
- `nhl/nhl_cuotas_jjerlee.parquet`: 23.204 filas, con cuotas previas de DraftKings y otras casas para unos 3.200 partidos.
- `nhl/minmaxxxer_nhl_2025_26_closing_odds.parquet` (cierres de 2025-26) y `nhl/minmaxxxer_nhl_2026_27_odds.parquet` (CC BY 4.0).

---

## 5. Multideporte y MLB
- `multi/cierre_vs_resultado_14_ligas.parquet`: HF `edushinka/closing-odds-vs-results-14-leagues`, **CC BY 4.0**. Son 16.937 partidos de NFL, NBA 2021-26, NHL, MLB, NCAAF, NCAAB, WNBA, ATP, WTA, UFC, NRL, AFL, fútbol y cricket, con la probabilidad de cierre sin margen (media de 3 o más casas) junto al resultado.
- `mlb/minmaxxxer_mlb_2025_closing_odds.parquet`: 2.477 partidos de MLB 2025 con cierre (CC BY 4.0).

---

## 5 bis. Esports (CS2, LoL, Dota 2, Valorant)
- **Ratings Elo del comité**: `scripts/comite/esports/ratings_final_*.csv` (EsportsBench, resultados hasta sep-2026, 81.000 equipos) y el resumen que usan los avisos, `radar-betfair/src/datos/esports_elo.json` (equipos con 5+ partidos y activos desde 2025, 8.900 equipos). Test ciego 2025-07..2026-09: 8.222 partidos, acierto 63,9 %, bien calibrado.
- **Precios y resultados al día**: API pública de Polymarket (`gamma-api.polymarket.com`, sin clave; desde GitHub Actions). Los avisos actualizan el Elo con cada resultado nuevo y guardan la forma (últimos 5) de cada equipo.
- **Regla**: Elo ≥ 5 puntos por encima del precio → el precio se movió hacia el Elo el 62 % de las veces (+5,6 puntos, 236 partidos, estable en 3 tercios). ROI a ciegas con margen 7 %: +6,8 % (aún no significativo).

## 5 ter. Fichas de análisis de los avisos
- `radar-betfair/src/datos/directo_1t_ligas.json` (`scripts/comite/ficha/directo_ligas.py`): por liga y minuto (17-26), cuántos partidos con 2 goles acabaron la 1ª parte con 3 o más (Football Charts, 76.820 partidos).
- Empates: forma, casa/fuera, cara a cara y % de empates de la liga, calculados al momento con los CSV de football-data.
- NBA: rasgos del modelo (ratings de mercado y de puntos, últimos 10, descanso, viajes).

## 5 quater. Biblioteca viva (crece sola cada día)
- **Workflow** `.github/workflows/biblioteca-viva.yml` (06:17, 14:47 y 21:27 de España) con `radar-betfair/src/recolector.mjs`. Gratis y sin clave.
- **Dónde**: rama `biblioteca-viva`, carpeta `datos/<fuente>/<AAAA-MM>.jsonl` (una línea por partido; si vuelve con más datos se actualiza, no se duplica).
- **Qué guarda**:
  - `espn_futbol`: ~50 ligas, minuto de cada gol (penalti, en propia), marcador al descanso, rojas, estadísticas del partido y cuotas previas (1X2, total). Sustituye a Football Charts, que se queda en jul-2026.
  - `espn_nba`, `espn_wnba`, `espn_nhl`, `espn_mlb`, `espn_nfl`: resultado, parciales por periodo y línea/total previos.
  - `espn_tenis_atp`, `espn_tenis_wta`: torneo, ronda, jugadores, sets y ganador.
  - `polymarket_esports`: CS2, LoL, Dota 2 y Valorant con la **serie de precios** (varias fotos al día: apertura, movimiento y cierre) y el ganador. Es la pieza que faltaba para validar los esports con más de un mes de datos.
  - `football_data` (lunes): temporada en curso de las 22 ligas europeas y las 16 extra, con estadísticas y cuotas de apertura y cierre.

## 6. Controles de calidad (`calidad.py` → `calidad.txt`)
- **football-data principales**: 0 duplicados (Div, Fecha, Local, Visitante), 0 fechas nulas y 0 casos de descanso mayor que el final. La mediana del overround es 1,065 en B365, 1,030 en PS y 1,028 en PSC. No hay ningún overround fuera de [0,98; 1,25].
- **football-data extra**: 0 duplicados. Overround mediano de PSC: 1,030.
- **StatsBomb**: los goles de los eventos coinciden con el marcador en el 99,5 %.
- **Football Charts**: 0 duplicados. Minutos de gol completos en el 99,8 %.
- **NBA**: los cuartos suman el final en el 100 %. Fecha en el 99,2 %.
- **NHL**: los periodos suman el final en el 100 % (REG).
- **Tenis**: probabilidades de apertura y cierre dentro de (0,1) en el 100 %. Las estadísticas de saque cubren el 90 % en ATP principal, el 49 % en WTA y el 15 % en ITF.

## 7. Cobertura (`cobertura.csv`, 182 filas)
Columnas: deporte, fuente, liga, temporadas, partidos, cuota_apertura, cuota_cierre, descanso_periodos, eventos_minuto. Resumen:

| Deporte | Fuente | Ligas | Temporadas | Partidos | Apertura | Cierre | Descanso/periodos | Eventos por minuto |
|---|---|---|---|---|---|---|---|---|
| Fútbol | football-data principales | 22 europeas | 2005-06..2026-27 | 164.945 | B365 (2005+), PS (2012-13 a ene-2026), Avg/Max | PSC 2012-13 a ene-2026; B365C/AvgC/MaxC 2019+; BFEC 2024+ | descanso | no (tiros, corners y tarjetas totales; xG solo en 2026-27) |
| Fútbol | football-data new | 16 (América, Asia, Nórdicas, Este) | 2012..2026-27 | 64.265 | no | PSC/AvgC/MaxC | no | no |
| Fútbol | StatsBomb | 24 competiciones (7 femeninas) | 1958..2025 | 3.961 | no | no | descanso | **sí** (tiros+xG, corners, tarjetas, faltas, cambios) |
| Fútbol | Football Charts | 92 ligas / 42 países | 2023..2026 | 76.989 | no | no | descanso | minutos de gol |
| Fútbol | fc.json (ya existente) | 245 ligas | — | 207.000 | no | no | — | minutos de gol |
| Fútbol | openfootball | 44 ligas (incl. A-League, MX, BR, AR, COL, MLS) | 2010..2026 | 89.706 | no | no | descanso parcial | no |
| Fútbol | Internacional martj42 | selecciones | 1872..2026 | 50.093 | no | no | no | minuto de gol |
| Fútbol | WFD | 57 competiciones | 1888..2026 | 114.654 | no | no | parcial | no |
| Fútbol | minmaxxxer | EPL, SP1, I1, D1 | 2025-26 | 1.446 | no | sí | no | no |
| Tenis | Sackmann | ATP, WTA, Challenger, ITF | 1991..2026 | 763.559 | no | no | sets | no (estadísticas de saque) |
| Tenis | minmaxxxer | ATP+WTA | 2025..2026 | 11.455 | **sí (prob)** | **sí** | sets | no |
| Tenis | Live Tennis API | todos los niveles (índice) | 2023..2026 | 214.040 | no | no | no | no |
| NBA | nbastats PBP + NBA-elo | NBA | 1996-97..2024-25 | 36.668 | no | no | **cuartos+OT** | PBP crudo en raw |
| NBA | minmaxxxer + edushinka | NBA | 2021..2027 | ~9.000 | parcial | sí | no | no |
| NHL | jjerlee | NHL | 2013-14..2026-27 | 17.593 | parcial (DK pregame) | no | **periodos + tiros a puerta por periodo** | minuto de gol |
| NHL | minmaxxxer | NHL | 2025-27 | 1.823 | sí (2026-27) | sí | no | no |
| MLB y otros | minmaxxxer / edushinka | MLB, NFL, NCAA, UFC, NRL, AFL, cricket | 2021..2026 | ~9.900 | no | sí (no-vig) | no | no |

## 8. Qué NO se ha podido conseguir gratis (o está bloqueado)
- **tennis-data.co.uk** (cuotas de tenis 2001-2026 de B365 y Pinnacle): el proxy responde 403.
- **Repos originales de Jeff Sackmann en GitHub**: no accesibles. Se usa el espejo de HF.
- **api.github.com y codeload** están bloqueados. Solo funcionan `git clone` (github.com) y raw.githubusercontent.com.
- **Cuotas de apertura reales** (primera cuota publicada) y **series temporales de cuotas** en fútbol o NBA: solo hay muestras de pago, como `oliviersportsdata/*` en HF (licencia "other", solo SAMPLE) o Football Charts Odds Archive (29-199 €). football-data da cuotas "pre-cierre" (viernes o martes) y de cierre.
- **Pinnacle en football-data a partir del 14-01-2026**: ya no existe. Hay que usar Betfair Exchange (`BFEC*`).
- **Eventos por minuto de ligas menores** (tiros, corners y xG por minuto fuera de StatsBomb): no hay fuente libre. Solo hay minutos de gol (Football Charts, fc.json y martj42).
- **Cuotas de ligas de Oceanía y Latinoamérica antes de 2012** y cuotas de A-League (Australia) y Nueva Zelanda: no las hay gratis. A-League solo tiene resultados (openfootball y Football Charts).
- **NBA**: las cuotas históricas gratuitas anteriores a 2021 (sportsbookreviewsonline) no son alcanzables desde el proxy. Las cuotas por cuartos no existen en ninguna fuente gratuita.
- **NHL**: las cuotas de cierre anteriores a 2025 no se encuentran gratis (solo hay muestras de pago).
- **Tenis punto a punto con cuotas en vivo**: no existe gratis.

## 9. Brutos (no versionados)
En `$BIBLIO_RAW`: `fd/` (484 CSV), `fd_new/` (16), `statsbomb/` (competitions, matches y `resumen/<match_id>.json` por partido), `hf/<owner>__<repo>/…` (Sackmann completo 1991+, NBA nbastats 1996-2024 de unos 400 MB, NHL playbyplay de 61 MB…) y `git/` (openfootball, international_results, NBA-elo).
