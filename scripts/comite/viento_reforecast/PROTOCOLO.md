# Viento en fútbol americano con las previsiones reales de 2006-19 (30/12/2026, escrito ANTES de calcular ninguna ganancia)
**Fuente nueva:** GEFSv12 reforecast de NOAA (S3 público, pasada de las 00 UTC de cada día, 0,25°, cada 3 h, miembro de control). Es la previsión que da un modelo de hoy con solo lo que se sabía aquel día. Hasta ahora la previsión real solo existía desde 2022; en 2006-19 se usaba viento MEDIDO.
**Previsión a k días** = pasada de las 00 UTC del día del partido (hora del este) menos k; paso de 3 h más cercano al saque; viento a 10 m en mph, interpolado al estadio. k = 1 son unas 42 h antes y k = 6 unas 160 h: más lejos que en Open-Meteo, a favor de la prudencia.
**Líneas:** NFL, cierre de nflverse; apertura y cierre de SBR 2007-19. Universitario (FBS), apertura y cierre de SBR 2007-19. Solo estadios al aire libre.

## A. Regla activa (dinero, 100 €): previsión ≥ 10 mph a −2 y a −1 días → Menos al CIERRE, cuota 1,87. NFL 2006-19
Confirma: ROI > 0 y z ≥ 1,65. Si ROI ≤ 0: se le dice al usuario y la apuesta baja de 100 a 50 € hasta nueva prueba.
## B. Regla en papel desde el 22/12: previsión ≥ 12 mph a −6 días → Menos a la APERTURA, −110. NFL 2007-19
Aprueba: ROI ≥ 3 %, z ≥ 1,65, n ≥ 100; positiva en 2007-13 y en 2014-19; y ROI > 0 a la línea media entre apertura y cierre (por si el lunes ya se ha movido).
## C. Universitario, las dos reglas tal cual: −6 días ≥ 12 a la apertura; −2 y −1 ≥ 10 al cierre
Aprueba: ROI ≥ 3 %, z ≥ 2,4, n ≥ 100, positiva en las dos mitades. Al cierre ya se probó con viento medido y no pasó.
## Robustez (no decide sola)
Umbral de igual frecuencia: el corte de GEFS que marca la misma proporción de partidos que Open-Meteo (B: 95 de 509, 18,7 %; A: la de 2023-26). Umbrales vecinos. Por temporada. Un punto peor. El Más como control.
Se mira una vez. Con lo que salga no se cambian los cortes.

# D. Calor de la MLB con previsión real 2011-19 (escrito tras A-C y antes de calcular D)
Regla activa (50 €, desde abril de 2027): temperatura prevista − normal del campo y mes ≥ 14,1 °F → Más a la APERTURA. En 2011-21 se midió con temperatura real; con previsión solo hay 2021-26.
Previsión: GEFSv12, pasada 00 UTC del día anterior (~42 h antes), 2 m, sesgo por campo corregido con los OTROS años (igual que `verano/mlb_revision.py`). Informativo: pasada 00 UTC del mismo día. Techo móvil cerrado fuera. Apertura de SBR a cuota real.
- **Confirma** si ROI > 0 y z ≥ 1,65 (n ≥ 100). ROI > 0 sin llegar a z: se queda en 50 € y se baja lo esperado. ROI ≤ 0: vuelve a papel.

# Resultados (30/12/2026)
- **A. Viento NFL activo: no llega a confirmar.** Cierre a 1,87: **+2,1 %** (n 747, z 0,62); 2006-12 −3,3 %, 2013-19 +8,0 % (z 1,64); 8 de 14 años en verde. ROI > 0, así que no se baja el importe. Sin señal el Menos pierde un 8,8 %: el efecto del viento es real (unos 11 puntos de rendimiento), pero el margen se come casi todo.
  Línea segura (+5 a 1,48): +2,3 % al cierre (acierta el 69,2 %; el aviso promete 70) y +4,8 % a la línea media entre apertura y cierre; 2013-19 +8,4 % (z 2,43). La cuenta prudente (+3 % sobre 40 apuestas de 100 €) se queda igual.
- **B. Menos a la apertura con ≥ 12 mph a 6 días: DESCARTADA.** +0,8 % (n 526, z 0,20); a la línea media −2,9 %. El +32,9 % de 2024-26 (n 95) era racha. A 6 días la previsión casi no acierta (correlación 0,36 con el viento real; 0,66 el día antes).
- **C. Universitario: NO.** Cierre −2,0 % (n 1.798), apertura a 6 días −1,9 % (n 1.283).
- **D. Calor MLB: no llega a confirmar, sigue en 50 €.** +4,0 % a la apertura con la previsión de la víspera (n 458, z 0,92); con la de la madrugada del mismo día +7,5 % (z 1,71); con temperatura medida salía +11,7 %. Dos carreras de margen a 1,43: +6,5 % (z 2,29). Al cierre −0,4 %: hay que jugarla pronto. La cuenta prudente ya usaba un 4,9 %, por debajo del +6 % que sale al juntar 2011-19 y 2021-26: no cambia.
- El corte de 16 mph a 6 días sale +14,5 % (n ~166), pero es el mejor de siete mirados y los de al lado dan −1 y +2 %: no se persigue.
- **Herramienta nueva:** `baja.py` da la previsión real de viento o temperatura de cualquier partido de 2000 a 2019. Toda regla de tiempo con historia anterior a 2021 se examina con ella.
