# Viento raro universitario en los campos que faltaban (31/12/2026, escrito y subido ANTES de mirar)
Prueba a ciegas de dos reglas ya escritas en `../viento_uni/PROTOCOLO.md`, sin tocar causa, cálculo ni cortes, en campos que ninguna regla de viento ha mirado.
**Campos.** De los 66 sin orientación fiable, 33 entran (~795 partidos en `estadios.json`, neutrales y sin cuota incluidos). Plano de OpenStreetMap ya bajado; 14 no se habían encontrado por el nombre y se emparejan por nombre antiguo, operador o estadio contiguo (`lista.py`). El home se lee a ojo en el plano (esquina pequeña y redonda con dos lados rectos ≤ 90°, valla curva enfrente) y solo entra si coincide (≤ 20°) con una de las dos mejores orientaciones de la plantilla `orien.py` o con la etiqueta de la MLB (BayCare). Fuera por dudosos: Couch Ballpark (Wake Forest) y Cost Field (Pittsburgh).
**Calibración (sin partidos ni dinero).** Lectura a ciegas y barajada: 24 de 24 campos universitarios ya fiables (diferencia máxima 6°) y 13 de 17 de la MLB y primavera; los 4 fallos (JetBlue, Scottsdale, Sloan, Clover) son sedes cuya «verdad» está deducida del viento medido, no de un plano; en las 4 de la temporada regular acierta las 4 (≤ 12°).
**Reglas.** V4: viento previsto la víspera menos lo normal ≤ −10 mph → Menos. V1: índice (3 × viento + 0,33 × °F) ≥ +29,7 → Más. Línea de apertura, cuota 1,87. Mismos partidos 2024-26, GFS y normales que `viento_uni/examen.py`.
**Decisión, se mira una vez.**
- V4 se confirma si en los campos nuevos ROI > 0 con z por día ≥ 1,65. Con ROI > 0 y z menor: «no contradice, no confirma». Con ROI ≤ 0: falla, y se dice.
- V1 se aprueba si en los campos nuevos ROI > 0 y en el total (187 + nuevos) z por día ≥ 2,5 con ROI ≥ 5 %.
**Se informa siempre, no decide:** cuota real de apertura, por años, línea una carrera peor, orientación girada 90°, −90° y 180°, 1.000 repartos al azar de las orientaciones entre estos campos, sin los 3 mejores días, sin los 14 campos emparejados a mano, pendiente carreras/viento en estos campos.
Dos reglas, dos pruebas: por azar pasaría V4 un 5 % de las veces.

## Resultado (se miró una vez, `salida.txt`): V4 CONFIRMADA; V1 NO
33 campos, 1.005 partidos. **V4 viento ≤ −10 → Menos: +27,5 % (n 66, acierto 68,2 %, z por día 2,54)**; con cuota real de apertura +32,6 % (n 56, z 2,85); con los 71 de antes, +29,0 % (n 258, z 5,07). Por años: +31,6, +4,7 y +60,3 %. Girado 90° −4,7 %, −90° +4,5 %, 180° −21,7 %; barajando orientaciones, media +7,7 % e iguala o supera el 2,9 %. Sin los 3 mejores campos, +13,8 % (z 1,0).
**V1 índice ≥ +29,7 → Más: +5,2 % (n 80, z 0,47)**; total +11,8 % (n 267, z 2,14 < 2,5): no se aprueba. A la línea final, −4,2 %.
`beisbol-uni-viento-nuevos.json`: los 33 campos con el formato de `radar-betfair/src/beisbol-uni-viento.json` (ninguno repetido).
