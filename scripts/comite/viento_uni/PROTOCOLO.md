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
