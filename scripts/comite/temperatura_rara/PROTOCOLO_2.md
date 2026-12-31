# Segunda ronda del frío raro (31/12/2026, escrita antes de calcular)
**A. Universitario, frío raro moderado: entre 5 y 7,8 °C por debajo de lo normal → Menos a la apertura.** Aviso: el corte ≥ 5 completo (+12,7 %, n 562) ya se vio como informativo, y de ahí sale que este tramo ronda el +9 %; no es una idea ciega. Por eso se le exige TODO:
ROI ≥ 3 % a la cuota real de apertura; n ≥ 100; z por día ≥ 1,96; 2024, 2025 y 2026 > 0; sin los 5 mejores días > 0; sin la mejor zona > 0; una carrera peor > −3 %; el azar del mismo mes y año lo supera ≤ 2,5 %; y en los partidos con más de 10 °C previstos > 0. Si falla una: papel.
**B. MLB en temporada, 14,1 °F o más por DEBAJO de lo normal en ese campo y mes → Menos a la apertura.** Espejo del calor. Previsión real de la víspera: GEFS 2011-19 y GFS 2021 y 2024-26. Aprueba si n ≥ 100, ROI ≥ 3 % y z ≥ 1,96 en total, y ROI > 0 en los dos periodos.
**C. Fútbol americano (NFL y universitario) 2007-19, previsión real de la víspera, clima 2000-19: ≥ 7,8 °C más frío → Menos; ≥ 7,8 °C más calor → Más.** A la apertura (1,909). 4 reglas. Aprueba si n ≥ 100, ROI ≥ 3 %, z ≥ 2,5, positivo hasta 2013 y después, y 5 puntos mejor que todos los partidos.
**D. Universitario con frío raro (≤ −7,8 °C) → gana el NO favorito.** Con menos carreras el favorito tiene menos margen. Cuota real; aprueba con n ≥ 100, ROI ≥ 3 %, z ≥ 2,24 y los años > 0.
Umbrales copiados, no se tocan. Se mira una vez.

# Resultado A-D (31/12/2026): ninguna aprueba
- **A:** +9,3 % (n 394, z por día 2,13; los tres años > 0; una carrera peor −2,9 %), pero el azar del mismo mes lo supera el 7 % de las veces (se pedía ≤ 2,5 %). **Papel.** La regla con dinero se queda en 7,8 °C.
- **B:** 2011-19 −1,9 % (n 453); 2021 y 2024-26 −4,0 % (n 178). No: en la MLB el frío ya está en la línea.
- **C:** NCAAF frío +4,1 % (n 266, z 0,71; después de 2013 −0,9 %); calor −6,7 %. NFL frío −3,6 %, calor −6,4 %. No.
- **D:** −7,7 % (n 178). No.

# Tercera ronda: viento raro en la MLB (escrita antes de descargar)
Previsión real de la víspera (GEFS 00 UTC 2011-19; GFS 12 UTC 2021 y 2024-26). Componente hacia fuera con la orientación del campo, solo campos abiertos. Lo normal: media de esa componente prevista en ese campo y mes en los OTROS años del mismo modelo (≥ 15 partidos).
**E1.** ≥ 10 mph más hacia fuera de lo normal → Más a la apertura. **E2.** ≥ 10 mph más hacia dentro → Menos.
**F1/F2.** Índice de vuelo (física conocida: unos 3 pies por mph y 0,33 pies por °F) = 3 × viento raro + 0,33 × temperatura rara: 5 % más alto → Más; 5 % más bajo → Menos (cortes sacados de 2011-19).
Aprueba si n ≥ 150, ROI ≥ 3 %, z ≥ 2,5 en total (4 reglas) y ROI > 0 en los dos periodos. Se mira una vez.

## Aviso sobre E y F (31/12/2026)
La primera pasada usó por error solo un tercio de los partidos de 2011-19 (`mlb1.csv` era un trozo). Vistos así: E1 +4,8 % (z 1,19), E2 −2,0 %, F1 +5,2 % (z 1,39), F2 +7,3 % (z 1,91). Los dos tercios que faltan no se han mirado: se informa aparte de ese trozo nuevo, que es la prueba limpia. Reglas, cortes (5 % de 2011-19) y listón, sin cambios.

# Resultado E y F, completo (31/12/2026)
| Regla | Total | 2011-19 | 2021 y 24-26 | Trozo nuevo no visto |
|---|---|---|---|---|
| E1 viento fuera → Más | +6,3 % (n 986, z 2,11) | +7,1 | +4,6 | +8,3 (z 1,93) |
| E2 viento dentro → Menos | +2,9 % (n 851, z 0,92) | +3,0 | +2,8 | +6,8 |
| **F1 índice alto → Más** | **+7,6 % (n 1.115, z 2,73)** | +9,0 | +4,7 | **+11,5 (n 527, z 2,88)** |
| F2 índice bajo → Menos | +5,7 % (n 1.089, z 2,02) | +4,2 | +9,0 | +6,3 |
**F1 cumple el listón; las otras tres, no** (F2 y E1 se quedan en papel por z).

# Anexo F1 (escrito antes de calcular): se activa solo si cumple TODO
1. Solo partidos con cuota de apertura real: ROI ≥ 3 %. 2. z por día ≥ 1,96. 3. Quitando los que ya marca el calor activo (temperatura rara ≥ 14,1 °F): ROI > 0 y n ≥ 300. 4. Media carrera peor: > −3 %. 5. Sin los 5 mejores días y sin el mejor campo: > 0. 6. Azar en el mismo campo y mes, 2.000 veces: supera ≤ 2,5 %. 7. Lo normal calculado solo con años ANTERIORES (como en directo): ROI > 0.
Informativo: escalera, por época, precio de cierre.

# Resultado del anexo F1: pasa los siete → ACTIVA (50 €, desde abril de 2027, BEISBOL_VUELO)
1. Cuota de apertura real +7,3 % (n 1.099, media 1,92). 2. z por día 2,73 (747 días). 3. Sin los del calor activo +6,4 % (n 990, z 2,16). 4. Media carrera peor −1,8 %. 5. Sin los 5 mejores días +6,2 %; sin Citi Field +6,4 %. 6. Azar: lo supera el 0,0 %. 7. Normal con años anteriores: +7,3 % (2011-19) y +11,1 % (2021-26, n 187).
**Lo flojo:** 2021-26 solo +4,7 % (z 0,95); solo viento, sin nada de calor, +4,9 % (z 1,21); con media carrera peor ya pierde, así que hay que jugar pronto; julio −6,6 %. Días verdes 369, rojos 340.
Aviso: GFS original (`gfs_campos.py`), 64 partidos comprobados: temperatura a 0,06 °F y viento a 0,01 mph del examen. Revisión el 01/07/2027: se para si n ≥ 40 y el rendimiento a la cuota mínima es peor que −10 %.
