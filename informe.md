# Laboratorio en papel hacia delante

Actualizado: 2026-12-22T12:26:41Z · Solo papel: no avisa ni apuesta. Precio real de Smarkets (mejor back) con su comisión del 2 %.
Regla de paso a dinero: n ≥ 60, ROI > 0 % y z > 1.65 (CLV positivo como apoyo). Cada hipótesis se evalúa solo con partidos posteriores a su registro. «Anticipada» = foto de 3-30 h antes (precio y previsión de esa foto); «cierre» = última foto (≤ 2,5 h). CLV = cuota anticipada / cuota de cierre − 1.

**Ninguna hipótesis pasa todavía la regla de paso a dinero.**

## Hipótesis

| id | control | señales | n | acierto | ROI | z | CLV | n cierre | ROI cierre | pendientes | sin apuesta | estado |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RU-LLUVIA-VIENTO |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| RU-LLUVIA-FUERTE |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| RU-LLUVIA-HANDICAP |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| RL-LLUVIA-VIENTO |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| RU-CONTROL-INVERSO | sí | 0 | 0 | — | — | — | — | 0 | — | 0 |  | control |
| RU-CONTROL-SECO | sí | 0 | 0 | — | — | — | — | 0 | — | 0 |  | control |
| FU-VIENTO-LLUVIA-U25 |  | 1 | 0 | — | — | — | — | 0 | — | 1 |  | en curso |
| FU-VIENTO-FUERTE-U25 |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| FU-VIENTO-EMPATE |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| FU-VIENTO-HANDICAP |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| FU-FRIO-U25 |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| FU-CALOR-U25 |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| FU-NIEVE-U25 |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| FU-LLUVIA-1P-U15 |  | 1 | 0 | — | — | — | — | 0 | — | 1 |  | en curso |
| FU-CONTROL-INVERSO | sí | 1 | 0 | — | — | — | — | 0 | — | 1 |  | control |
| FU-CONTROL-CALMA | sí | 10 | 0 | — | — | — | — | 0 | — | 10 |  | control |
| NCAAF-VIENTO10 |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| NCAAF-VIENTO15 |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| NFL-LLUVIA-NIEVE |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| NFL-FRIO |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| AF-CONTROL-INVERSO | sí | 0 | 0 | — | — | — | — | 0 | — | 0 |  | control |
| TE-VIENTO-MENOS-JUEGOS |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| TE-VIENTO-NO-FAVORITO |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| TE-CALOR-MAS-JUEGOS |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| TE-CONTROL-INVERSO | sí | 0 | 0 | — | — | — | — | 0 | — | 0 |  | control |
| BE-VIENTO-CALOR |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| BE-FRIO |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |
| HO-AIRE-LIBRE |  | 0 | 0 | — | — | — | — | 0 | — | 0 |  | en curso |

## Eventos registrados por día de inicio

| día | total | con precio | con previsión | por deporte |
|---|---|---|---|---|
| 2026-12-22 | 134 | 132 | 24 | basketball 73, football 30, ice_hockey 26, tennis 3, american_football 2 |
| 2026-12-23 | 142 | 135 | 17 | basketball 84, football 29, ice_hockey 26, american_football 3 |
| 2026-12-24 | 5 | 4 | 2 | football 2, american_football 2, basketball 1 |

Eventos con resultado liquidado: 0.

## Reglas registradas

- **RU-LLUVIA-VIENTO** (2026-12-22; rugby_union_match; aire libre): si {"alguna": [["lluvia_mm", ">=", 1], ["viento_mph", ">=", 20]]} → total_principal / menos. 8.090 partidos 2010-26: lluvia ≥1 mm −6,2 pts y viento ≥20 mph −5,3 pts; balón mojado = más errores de manos y más juego cerrado. Sin líneas históricas: se prueba hacia delante.
- **RU-LLUVIA-FUERTE** (2026-12-22; rugby_union_match; aire libre): si {"todas": [["lluvia_mm", ">=", 4]]} → total_principal / menos. Versión dura de la anterior (lluvia fuerte en las 3 horas).
- **RU-LLUVIA-HANDICAP** (2026-12-22; rugby_union_match; aire libre): si {"alguna": [["lluvia_mm", ">=", 1], ["viento_mph", ">=", 20]]} → handicap_principal / no_favorito. Con menos puntos el margen se comprime: el no favorito con su hándicap cubre más.
- **RL-LLUVIA-VIENTO** (2026-12-22; rugby_league_match; aire libre): si {"alguna": [["lluvia_mm", ">=", 1], ["viento_mph", ">=", 20]]} → total_principal / menos. La misma física que en union (balón mojado, más errores).
- **RU-CONTROL-INVERSO** (2026-12-22; rugby_union_match, rugby_league_match; aire libre): si {"alguna": [["lluvia_mm", ">=", 1], ["viento_mph", ">=", 20]]} → total_principal / mas. CONTROL: misma regla, lado contrario. Debe perder si la señal es real.
- **RU-CONTROL-SECO** (2026-12-22; rugby_union_match, rugby_league_match; aire libre): si {"todas": [["lluvia_mm", "<", 0.1], ["viento_mph", "<", 10]]} → total_principal / menos. CONTROL placebo: «Menos» con tiempo seco y tranquilo. Debe quedarse en el margen (≈ −2 a −4 %).
- **FU-VIENTO-LLUVIA-U25** (2026-12-22; football_match; aire libre): si {"alguna": [["viento_kmh", ">=", 28], ["lluvia_mm", ">=", 4]]} → total:2.5 / menos. Viento ≥28 km/h o lluvia fuerte: peor control del balón y menos ocasiones claras.
- **FU-VIENTO-FUERTE-U25** (2026-12-22; football_match; aire libre): si {"todas": [["racha_kmh", ">=", 55]]} → total:2.5 / menos. Temporal (rachas ≥55 km/h).
- **FU-VIENTO-EMPATE** (2026-12-22; football_match; aire libre): si {"todas": [["viento_kmh", ">=", 28]]} → ganador:empate / empate. Menos goles → más empates; el empate es el mercado que menos se ajusta al tiempo.
- **FU-VIENTO-HANDICAP** (2026-12-22; football_match; aire libre): si {"todas": [["viento_kmh", ">=", 28]]} → handicap_principal / no_favorito. El viento iguala: el no favorito con su hándicap asiático cubre más.
- **FU-FRIO-U25** (2026-12-22; football_match; aire libre): si {"todas": [["temp_c", "<=", -5]]} → total:2.5 / menos. Frío intenso (≤ −5 °C): campo duro, balón vivo, menos ritmo.
- **FU-CALOR-U25** (2026-12-22; football_match; aire libre): si {"todas": [["temp_c", ">=", 30]]} → total:2.5 / menos. Calor ≥30 °C: menos intensidad y menos goles en la 2.ª parte.
- **FU-NIEVE-U25** (2026-12-22; football_match; aire libre): si {"todas": [["nieve_cm", ">=", 0.5]]} → total:2.5 / menos. Nieve en el campo.
- **FU-LLUVIA-1P-U15** (2026-12-22; football_match; aire libre): si {"alguna": [["viento_kmh", ">=", 28], ["lluvia_mm", ">=", 4]]} → total1p:1.5 / menos. Mismo efecto en la 1.ª parte (si Smarkets da el mercado).
- **FU-CONTROL-INVERSO** (2026-12-22; football_match; aire libre): si {"alguna": [["viento_kmh", ">=", 28], ["lluvia_mm", ">=", 4]]} → total:2.5 / mas. CONTROL: misma regla, lado contrario.
- **FU-CONTROL-CALMA** (2026-12-22; football_match; aire libre): si {"todas": [["viento_kmh", "<", 10], ["lluvia_mm", "<", 0.1], ["temp_c", ">", 5], ["temp_c", "<", 25]]} → total:2.5 / menos. CONTROL placebo: «Menos 2,5» con tiempo bueno. Debe quedarse en el margen.
- **NCAAF-VIENTO10** (2026-12-22; american_football_match; ncaa; aire libre): si {"todas": [["viento_mph", ">=", 10]]} → total_principal / menos. La regla NFL tal cual en universitario (en el histórico falló a ciegas: −1,9 %); se vuelve a medir con precio real de exchange.
- **NCAAF-VIENTO15** (2026-12-22; american_football_match; ncaa; aire libre): si {"todas": [["viento_mph", ">=", 15]]} → total_principal / menos. Versión fuerte.
- **NFL-LLUVIA-NIEVE** (2026-12-22; american_football_match; nfl; aire libre): si {"alguna": [["lluvia_mm", ">=", 3], ["nieve_cm", ">=", 1]]} → total_principal / menos. Precipitación sin viento (la regla de viento ya está en uso y no se repite aquí).
- **NFL-FRIO** (2026-12-22; american_football_match; nfl; aire libre): si {"todas": [["temp_c", "<=", -7], ["viento_mph", "<", 10]]} → total_principal / menos. Frío extremo sin viento (≤ −7 °C ≈ 20 °F): balón duro, peor pateo y recepción.
- **AF-CONTROL-INVERSO** (2026-12-22; american_football_match; aire libre): si {"todas": [["viento_mph", ">=", 10]]} → total_principal / mas. CONTROL: el viento al revés (NFL y NCAAF).
- **TE-VIENTO-MENOS-JUEGOS** (2026-12-22; tennis_match; aire libre): si {"todas": [["viento_kmh", ">=", 25]]} → total_principal / menos. Viento fuerte: el saque pierde dominio → más roturas → sets más cortos.
- **TE-VIENTO-NO-FAVORITO** (2026-12-22; tennis_match; aire libre): si {"todas": [["viento_kmh", ">=", 25]]} → ganador:no_favorito / no_favorito. El viento añade azar: el no favorito gana más de lo que dice el precio.
- **TE-CALOR-MAS-JUEGOS** (2026-12-22; tennis_match; aire libre): si {"todas": [["temp_c", ">=", 32]]} → total_principal / mas. Calor: bola y pista más rápidas → saque dominante → más juegos y desempates.
- **TE-CONTROL-INVERSO** (2026-12-22; tennis_match; aire libre): si {"todas": [["viento_kmh", ">=", 25]]} → total_principal / mas. CONTROL: el viento al revés.
- **BE-VIENTO-CALOR** (2026-12-22; baseball_match; aire libre): si {"todas": [["temp_c", ">=", 30]]} → total_principal / mas. Calor ≥30 °C: la bola vuela más (+0,05 carreras/°C en KBO/NPB). Temporada desde marzo.
- **BE-FRIO** (2026-12-22; baseball_match; aire libre): si {"todas": [["temp_c", "<", 10]]} → total_principal / menos. Frío <10 °C: bola muerta, −0,8 a −1,5 carreras en KBO/NPB.
- **HO-AIRE-LIBRE** (2026-12-22; ice_hockey_match; aire libre): si {"todas": [["temp_c", "<", 40]]} → total_principal / menos. Partidos de hockey al aire libre (Winter Classic, Stadium Series): hielo peor y viento → menos goles. n muy pequeño.
