# ¿El viento también regala el hándicap? (NFL, 25/12/2026, escrito antes de mirar)
**Idea:** con viento hay menos puntos, así que los puntos de ventaja del no favorito valen más; el mercado mueve el total pero quizá no el hándicap.
**Datos:** nflverse 2009-26, estadio al aire libre, viento de modelo (ERA5) ≥ 10 mph a la hora del partido (la misma muestra que la regla del Menos). Cuota real de nflverse; si falta, 1,91.
**Fases:** ENTRENO 2009-15, ELEGIR 2016-20, CIEGO 2021-26 (las del viento).
**Variantes (14):** no favorito con hándicap: todos, +0,5 a +3, +3,5 a +6,5, +7 o más; en casa; fuera; con viento ≥ 15; no favorito ganador: todos, hasta +3, +3,5 o más; equipo de cúpula de visita: en contra (hándicap); favorito de cúpula en contra; total ≤ 42 con no favorito; total > 42 con no favorito.
**Aprueba:** ROI > 0 en ENTRENO y ELEGIR con z > 1,65 juntas, y CIEGO ROI > 0 con z > 1,65. Con 14 variantes, por azar se espera menos de 0,1 aprobadas. **Control:** las mismas sin viento (< 10 mph).
