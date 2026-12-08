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
