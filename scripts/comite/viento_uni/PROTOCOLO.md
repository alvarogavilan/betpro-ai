# Viento raro en el béisbol universitario (31/12/2026, escrito antes de calcular)
Causa: la misma de la MLB (activa, +7,6 %): viento hacia fuera muy por encima de lo normal en ESE campo → la bola vuela más; hacia dentro → menos. En el universitario la casa vigila menos. Nunca se probó con la orientación real del campo ni con lo raro frente a lo normal.
**Datos.** Partidos con cuota de apertura 2024-26 (`uni_x.pkl`), solo en el campo habitual del local (neutrales fuera). Coordenadas: Wikipedia. Orientación: polígono de OpenStreetMap (método `primavera_campos/orienta.py`), encaje ≥ 0,75. Previsión real de la víspera: GFS 12 UTC (ya bajada). Lo normal: GFS de la víspera de 2021-26, una fecha de cada 5, mismo campo, ±12 días, 19 y 23 UTC (la más cercana), quitando el año del partido.
**Reglas (4), a la línea de apertura, cuota 1,87 si no hay; cortes copiados de la MLB, no se tocan.** Índice = 3 × viento raro hacia fuera (mph) + 0,33 × temperatura rara (°F).
V1 índice ≥ +29,7 → Más. V2 índice ≤ −29,7 → Menos. V3 solo viento ≥ +10 mph → Más. V4 solo viento ≤ −10 mph → Menos.
**Aprueba** con n ≥ 100, ROI ≥ 3 %, z por día ≥ 2,5, 2024 y 2025 > 0, 5 puntos mejor que todos los partidos en el mismo lado, y en V2/V4 también > 0 sin los que ya marca el frío raro (≤ −7,8 °C). Se mira una vez. n ≥ 40 con ROI ≥ 8 %: papel.

## Primera pasada (31/12/2026): solo 17 de 137 campos con orientación
474 partidos. V1 −0,5 % (n 48) · V2 +21,8 % (n 43, z 1,70) · V3 +3,9 % (n 45) · V4 +23,2 % (n 44, z 1,85). No llega a los 100 casos: V2 y V4 a papel según lo escrito.
La mayoría de los planos existía, pero la plantilla (abanico de radio fijo) no distinguía un giro de 90°.

## Segunda pasada, escrita ANTES de mirarla
`orien.py`: plantilla con medidas reales (líneas 97-104 m, centro 116-125 m, fondo del home). Calibrada solo con campos de la MLB de orientación conocida (`calib.py`), sin partidos ni dinero: con encaje ≥ 0,92 y margen ≥ 0,03 acierta 11 de 13 (≤ 20°). Con esos dos cortes se aceptan los planos universitarios.
**Examen: los partidos de los campos que no entraron en la primera pasada**, con V1-V4 y sus cortes sin tocar. Aprueba lo que cumpla en el total (primera + segunda) todo lo pedido arriba y además gane en los campos nuevos con n ≥ 60. Si no, se queda como esté. No hay tercera pasada con otros cortes.

## Resultado de la segunda pasada: 71 de 137 campos, 2.257 partidos
V4 viento ≤ −10 mph → Menos: +29,5 % (n 192, z por día 4,49); campos nuevos +31,4 % (n 148, z 4,35). V2 índice → Menos: +27,8 % (n 199, z 4,38); nuevos +29,5 % (n 156). V1 índice → Más: +14,6 % (n 187, z 2,25); nuevos +19,8 % (n 139, z 2,89): por debajo del z 2,5 pedido en el total. V3 +12,5 % (z 1,71): no.
**V2 y V4 cumplen los requisitos. V1 no.**

## Anexo: intentos de tumbar V4 y V2 (escrito antes de calcularlos)
1. Cuota real de apertura de la casa: ROI ≥ 5 %. 2. z por día y región ≥ 2,5. 3. **Orientaciones falsas**: girar todos los campos 90°, −90° y 180°, y barajar las orientaciones entre campos (500 veces): la verdadera tiene que superar al 99 %. 4. Sin los 5 mejores días y sin los 3 mejores campos: ROI ≥ 5 %. 5. Azar dentro del mismo mes y año: lo supera ≤ 0,5 %. 6. Una carrera peor: ROI > 0; línea final: se informa. 7. Sin los partidos que ya avisa la regla de frío raro: ROI ≥ 5 %. 8. Cortes vecinos (−7, −8, −12, −14) en positivo.
Si pasa todo, se activa con 50 € desde febrero de 2027, con lo que sea más sencillo de las dos (V4 si no hay diferencia). Si falla 1, 3 o 7, a papel.

## Resultado del anexo (31/12/2026): V4 pasa los ocho. ACTIVA con 50 € desde febrero de 2027 (BEISBOL_CONTRA)
1. Cuota real de apertura +30,1 % (n 171, z 4,28; media 1,887). 2. Por día y región z 4,83. 3. Girado 90° −5,4 %, −90° +6,0 %, 180° −25,3 %; barajando orientaciones, media +2,8 % y 0 de 500 la igualan. 4. Sin los 5 mejores días +25,1 %; sin los 3 mejores campos +21,7 %. 5. Azar del mismo mes 0 de 3.000. 6. Media carrera peor +25,6 %, una +18,6 %, línea final +30,8 %. 7. Sin los del frío raro +26,8 % (n 171, z 3,76). 8. Cortes de −6 a −14, todos entre +19,5 y +35,4 %.
V2 también pasa, pero no añade nada: se activa V4 por sencilla. V1 (viento a favor → Más), papel.
Escalera vista: 81 % (+2), 75 % (+1), 69 % (0). En el aviso, la de un partido cualquiera más un tercio de la ventaja: 71, 65 y 59.
Motor comprobado con el GFS original de 8 días: 141 partidos, viento ±0,01 mph, 35 avisos comunes de 36 y 36 (la diferencia es que el examen deja fuera el año en curso al calcular lo normal).
**Dudas:** tres temporadas, sin líneas de febrero y marzo de 2026; 70 campos de 137 (Utah, fuera: ESPN ya no da la sede); no se ha comprobado que Bet365 ofrezca estos partidos. Parada: n ≥ 40 y rendimiento a la cuota mínima por debajo del −10 %.
