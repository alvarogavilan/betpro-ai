# Arrastre del tiempo y tiempo raro en el universitario (30/12/2026, escrito antes de mirar resultados)
**Causa.** La casa pone el total mirando lo que han anotado los equipos últimamente. Si esos partidos se jugaron con viento, en contra o con frío, los marcadores salen bajos por el tiempo y no por los equipos. Cuando cambia el tiempo, la línea se quedaría corta (o larga). No se había probado en ningún deporte.
**Datos** (5): NFL 2007-21 (cierre), NCAAF 2006-26 (cierre, solo FBS), MLB 2010-26 (apertura; el cierre se informa), béisbol universitario 2024-26 (cierre), fútbol 2012-26 (Más/Menos 2,5 a cuota previa). Bajo techo cuenta como 21 °C y sin viento.
**Medidas.** V = viento (en MLB y béisbol universitario, viento EN CONTRA del bateador); T = temperatura. Pasado de un equipo = media de sus últimos 3 partidos en NFL y NCAAF (mínimo 2), 5 en fútbol (mínimo 3) y 10 en béisbol (mínimo 5), dentro de 120 días. pV, pT = media de los dos equipos. cV, cT = tiempo de hoy menos ese pasado.
**8 señales, con el lado fijado por la causa:** pV alto → Más · pV bajo → Menos · pT bajo → Más · pT alto → Menos · cV bajo (hoy mucho menos viento) → Más · cV alto → Menos · cT alto (hoy mucho más calor) → Más · cT bajo → Menos. Cortes del 5 % y del 10 % calculados en ENTRENO. 8 × 2 × 5 = 80 variantes.
**Tiempo raro en NCAAF** (igual que `tiempo_raro`): temperatura ±5 y ±8 °C, viento +10 y +15 km/h sobre lo normal, lluvia ≥ 2 mm donde es rara; Más y Menos: 14 variantes. Total 94.
**Fases.** NFL 2007-14 · 2015-18 · 2019-21. NCAAF 2006-15 · 2016-19 · 2020-26. MLB 2010-15 · 2016-21 · 2024-26. Béisbol universitario 2024 · 2025 · 2026. Fútbol hasta 6/2019 · hasta 2022 · 2023-26.
**Pasa:** ENTRENO n ≥ 100, ROI > 0 y z ≥ 1; ELEGIR ROI > 0. El CIEGO solo se abre para las que pasan. **Aprueba:** CIEGO n ≥ 100, ROI ≥ 3 % y z ≥ corte de Bonferroni a una cola con las que pasan (mínimo 1,65).
Después, obligatorio: sin los partidos que ya cubren las reglas activas (viento NFL, calor MLB), línea medio punto peor, corte vecino y, si usa el tiempo de hoy (cV, cT), con la previsión real del día antes. El pasado (pV, pT) se conoce de sobra al apostar.
Aviso: varios CIEGOS ya se usaron para otras reglas de tiempo; el corte de Bonferroni solo cubre este estudio.

## Primera parte (30/12/2026): aprueban 0 de 94, pasan 5
MLB cT (dos cortes): +7,2 / +4,3 / +6,3 %, pero es la regla de calor activa; fuera de ella, ciego −0,1 % (n 301). Fuera. NCAAF cV: ciego −1,8 %. Fuera.
Quedan dos sin decidir porque hay datos sin mirar. Un solo intento cada una, con la regla congelada:

**A. NCAAF, viento ≥ 10 km/h sobre lo normal del estadio → Menos** (+10,4 / +9,7 / ciego +9,9 %, n 225, z 1,59; pedía 2,33). Muestra nueva: partidos de FCS 2021-26 (~3.600 con total y tiempo de Open-Meteo), que no se han usado. Normal: media de los partidos de esa sede en OTROS años (también posteriores, es clima y no lleva resultados), ±20 días, mínimo 5, misma fuente. **Aprueba si** FCS n ≥ 100, ROI ≥ 3 % y z ≥ 1,65, y el ciego de FBS + FCS junto llega a z ≥ 2,33. Después, con el viento GFS de la víspera, ROI > 0 y z ≥ 1,65. Si FCS sale ≤ 0, se descarta también para FBS.
**B. Béisbol universitario, viento en contra ≥ 7,2 km/h mayor que en sus últimos 10 partidos → Menos** (+31,7 / +16,6 %; el ciego 2026 solo tiene 7 partidos con el sitio bueno). Se baja 2026 en la sede buena (`beisbol_uni2/tiempo26.py`). **Aprueba si** 2026 n ≥ 80, ROI ≥ 3 % y z ≥ 1,65, y con el viento de 1 día antes ROI > 0. La base de «Menos a todo» se da al lado. Con la misma descarga se cierra la prueba pendiente y congelada de ≤ 10 °C → Menos (`beisbol_uni2/PROTOCOLO.md`).

## C. Arrastre de árbitros y de pista (30/12/2026, escrito antes de mirar)
Causa: si los últimos partidos de un equipo los pitó gente que infla (o hunde) el marcador, o se jugaron en una pista que lo hace, la línea siguiente saldría alta (o baja). Ligas: NCAAB, NCAAW, NBA y WNBA (línea de cierre, cuota real si está entre 1,7 y 2,2; si no, 1,909).
Nota de cada árbitro y de cada pista = suma de (puntos − línea, recortado a ±40) / (n + 20) con días anteriores; la del trío es la suma. Arrastre de un equipo = media de la nota en sus últimos 5 partidos (mínimo 3, 60 días); el del partido, media de los dos. Alto → Menos; bajo → Más. Dos fuentes (árbitros, pista) × 2 lados × cortes 5 y 10 % de ENTRENO × 4 ligas = 32 variantes.
Fases por fecha, 50 / 25 / 25 % de los partidos de cada liga con línea (los árbitros empiezan cuando los hay). Mismo listón: pasa con ENTRENO n ≥ 100, ROI > 0, z ≥ 1 y ELEGIR > 0; aprueba con CIEGO n ≥ 100, ROI ≥ 3 % y z ≥ Bonferroni (mínimo 1,65).

## Resultado A: NO APROBADA, a papel (30/12/2026)
FCS 2021-26: **+4,5 % (n 243, z 0,73)**; pedía z ≥ 1,65. FBS 2022-26 con la misma fuente +6,3 % (n 212, z 0,97); junto +5,3 % (n 455, z 1,20). Medio punto peor +3,7 / +4,5 %. Tres de seis años en negativo en las dos divisiones. Es positiva en las cinco muestras miradas, pero demasiado floja para apostar; no se ha hecho la prueba con la víspera. Prima de `ráfagas ≥ 30 mph`, que ya está en papel.
## Resultado C: NADA
0 de 32 pasan. Arrastre de árbitros y de pista en NCAAB, NCAAW, NBA y WNBA: pierde lo mismo que la comisión o más. El CIEGO no se ha abierto.

## Resultado B (30/12/2026): NO APROBADA, a papel
2026 en la sede buena: **+0,2 % (n 70, z 0,01)**; pedía n ≥ 80, ROI ≥ 3 % y z ≥ 1,65. Con el viento de 1 día antes +13,5 % (n 79, z 1,33); corte vecino 5 mph −1,7 %, 9 mph +23,1 % (n 44). El primer vistazo (+30,4 y +16,3 %) incluía años en los que «Menos a todo» ganaba un 3-5 %. Nota: el corte es 7,2 **mph**, no km/h como dice arriba.
**Frío (≤ 10 °C → Menos), 2026 en la sede buena, con Open-Meteo:** a la hora del partido +27,6 % (n 33, z 1,83); con la previsión de 1 día antes +26,6 % (n 43, z 2,02). No es una prueba independiente: el 29/12 ya se miraron casi los mismos partidos con GFS (+12,5 %, n 39). Las dos previsiones van en la misma dirección, pero la decisión congelada pide n ≥ 100 con la previsión del día antes: **sigue en papel**. Cuenta oficial del ciego: la de GFS del 29/12 (n 39, +12,5 %) más lo que se apunte en papel desde febrero de 2027.
