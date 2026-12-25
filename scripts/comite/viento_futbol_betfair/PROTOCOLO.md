# Viento fuerte en fútbol, a precio de Betfair (25/12/2026, escrito antes de mirar)
**Por qué:** el 22/12 el Menos 2,5 con viento ≥ 30 km/h salió +1,5-2 puntos de acierto en las tres fases, pero se comió el margen de Bet365. En Betfair el margen es menor. No se había mirado.
**Datos:** futbol_tiempo (75.000 partidos europeos 2012-26 con más/menos 2,5) y cuotas de Betfair Exchange de football-data (desde jul-2024).
**Fases:** ENTRENO < 07/2019, ELEGIR 07/2019-06/2022, CIEGO desde 07/2022.
**Precio:** justa = cierre sin margen (Pinnacle; antes de 2019, media de casas). Precio de Betfair simulado = justa con 1 % menos y comisión del 2 % o del 5 % sobre la ganancia. Desde jul-2024, además, el precio real de Betfair (BFEC).
**Variantes (12):** viento medio ≥ 25, 30, 35, 40, 50 km/h; racha ≥ 60, 70; viento 12 y 18 km/h por encima de lo normal en ese campo; ≥ 30 sin lluvia; ≥ 30 con línea baja (justa del Menos < 1,90) y alta (≥ 1,90).
**Modelo (1):** regresión logística con la justa, viento, exceso sobre lo normal del campo, racha, lluvia y temperatura, ajustada solo hasta 06/2022; apuesta si EV neto ≥ 1 %.
**Aprueba (comisión 5 %):** ROI > 0 en ENTRENO y ELEGIR con z > 1,65 juntas, y CIEGO > 0 con z > 1,65, y precio real de Betfair > 0.
