# Minero: búsqueda automática de cualquier patrón (escrito el 29/12/2026 ANTES de mirar resultados)
**Idea.** Sin hipótesis previa. Un modelo recibe unas 50 pistas conocidas antes del partido y aprende solo dónde se equivoca la línea, con cualquier combinación entre ellas.
**Datos.** Tabla común de ESPN del estudio «mapa»: 129.240 partidos 2006-26 (NCAAB masculino y femenino, NCAAF, NFL, NBA, WNBA, béisbol universitario). Línea previa, cuota real; si falta o está fuera de 1,7-2,3, 1,87.
**Pistas** (`rasgos.py`; todo de días anteriores): error reciente y largo de la línea por equipo, pabellón (y neutral), árbitro, pareja de equipos y liga; ataque y defensa frente a lo que pedía la línea; descanso, partidos en 7 días, prórroga y resultado anterior, rachas, veces que se han visto; mes, día, hora; línea, hándicap, movimiento desde la apertura, sesgo de la cuota, desacuerdo entre ganador y hándicap.
**Objetivos.** Total y hándicap al cierre, y total contra la línea de APERTURA (solo donde la hay).
**Modelos (3).** Lineal con encogimiento, árboles por liga, árboles con todo el deporte junto. Cada temporada se predice con un modelo entrenado SOLO con las anteriores.
**Fases por temporada.** ELEGIR = predicciones hasta la temporada 2022-23 incluida; CIEGO = desde la 2023-24 (béisbol universitario y apertura: ELEGIR = primera mitad de lo predicho). Cortes: el 10, 5 y 2 % más extremo de la predicción, fijado en ELEGIR.
**Pasa a ciego** si en ELEGIR ROI > 0, z ≥ 1,5 y n ≥ 80. **Aprueba** si en CIEGO ROI > 0, z ≥ 2,5 y n ≥ 100, sigue > 0 con medio punto peor y sin los 3 mejores días, y gana en la mayoría de temporadas. El CIEGO se abre una vez.
**Aviso.** Las reglas activas de NCAAB (árbitros y pista neutral) saldrán solas: lo que cuenta es lo que quede al quitarlas.

## Resultado del bloque 1, antes del partido (29/12): 0 aprueban
126 combinaciones, 6 pasan a ciego y ninguna aguanta (la mejor, apertura NCAAB lineal 2 %: +10,6 %, n 71, z 0,97). El modelo acierta algo más que la línea en casi todas las ligas (correlación +0,02 a +0,08), pero menos que el margen de la casa.

## Bloque 2: el descanso (escrito ANTES de mirar)
**Datos.** Líneas de 2.ª parte de SBR: NCAAB 2009-20 (33.891) y NBA 2007-22 (19.193). Pistas: solo lo que se ve al descanso (tiros, rebotes, pérdidas, faltas, ritmo, marcador, línea previa y de 2.ª parte), trío de árbitros y pista, y la memoria del bloque 1 donde existe. Fuera toda columna con datos del final (las que acaban en T, `real`, `rfin`, `val`).
**Objetivos.** Total y hándicap de la 2.ª parte, a 1,909. Modelos lineal y árboles, temporada a temporada, solo con las anteriores.
**Fases.** NCAAB: ELEGIR 2012-2017, CIEGO 2018-2020. NBA: ELEGIR 2012-2017, CIEGO 2018-2022. Cortes 10, 5 y 2 %. Pasa con ROI > 0, z ≥ 1,5, n ≥ 80. Aprueba con ciego z ≥ 2,5, n ≥ 100, medio punto peor > 0 y mayoría de temporadas; y además precio real de Kalshi > 0 con z ≥ 1,5. En NCAAB total se mide aparte lo que NO manda ya la regla activa (trío ≥ 1,79 y modelo ≥ 1,54): eso es lo que decide.
**Aviso.** El tramo 2018-20 de los totales ya se había mirado con otras reglas (A2, C1).

### Resultado del bloque 2 en SBR y prueba a precio real (escrita ANTES de hacerla)
Pasa solo NCAAB total con árboles. Ciego 2018-20: +4,2 % (n 909), +9,3 % (n 409, z 1,99), +12,4 % (n 147, z 1,60). Lo NUEVO (sin lo que ya manda la regla activa): +1,1 / +2,7 / +10,0 % (n 112, z 1,12). No llega al listón.
**Kalshi 2025-27, un intento:** árboles con las pistas comunes a las dos tablas, entrenados con todo SBR; los cortes 10, 5 y 2 % salen de predicciones por temporada dejada fuera en SBR. Compra real a los 60 s, Más o Menos según el signo. **Decide la parte nueva al corte 5 %:** ROI > 0, z ≥ 1,5 y las dos temporadas en positivo → se activa como ampliación con importe bajo; si no, papel.

### Resultado a precio real (29/12): NO llega; papel
Kalshi 2025-27, corte 5 %: todas +13,1 % (n 191, z 1,94); **nuevas +10,1 % (n 138, z 1,27; +6,5 % y +14,5 %)**: positivo en las dos temporadas, pero z < 1,5. Corte 10 %: nuevas +5,6 % (n 332, z 1,09). Corte 2 %: nuevas −2,0 % (n 40).
**Examen (9/03/2027), congelado en `descanso_congelado.joblib`:** partidos desde el 15/12/2026 a precio real de Kalshi, corte 5 % (0,169), solo lo que no manda la regla activa. Se activa si ROI > 0 en lo nuevo de ese tramo con n ≥ 40 y el conjunto con las 138 de antes da z ≥ 1,65. Nada de cambiar cortes.
