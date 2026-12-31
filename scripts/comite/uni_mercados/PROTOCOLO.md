# Béisbol universitario: ganador, hándicap y otras rarezas (31/12/2026, escrito ANTES de calcular ninguna ganancia)
**No se toca lo activo:** V4 (viento raro ≤ −10 mph → Menos) y frío raro (≤ −7,8 °C → Menos). Aquí solo entra lo no probado (`beisbol_uni2`, `beisbol_universitario`, `viento_uni`, `temperatura_rara`, `tiempo_arrastre`).
**Datos nuevos:** ESPN, todos los partidos 2023-26 con caja (jonrones, lanzamientos) y cuotas reales de apertura de ganador, hándicap y total (`beisbol_uni2/completo.py`, solo descarga). GFS 12 UTC de la víspera: humedad, presión, racha, lluvia y viento a t+3 h (`gfs_extra.py`). Lo normal: GFS 2021-26, ±12 días, mismo campo, sin el año del partido.
**Local y visitante:** la cuota suelta de ESPN viene cambiada; la de `homeTeamOdds.open` parece bien. Se comprueba con el acierto del favorito antes de nada.
**Precio:** cuota REAL de apertura de una casa por este orden: ESPN BET, DraftKings, MGM, Betfair Sportsbook, Caesars, resto (nunca «Live»). Total sin cuota: 1,87. Hándicap y ganador sin cuota: fuera. Se informa de la última.
**Fases.** Reserva: 2026 entero + un tercio de los campos (equipos locales, `random.Random(20261231).sample` sobre los id ordenados) en todos los años. Con el resto: ENTRENO 2023-24, ELEGIR 2025. Pasa al CIEGO lo que tenga z por día > 1 en las dos. Se abre una vez.
**Aprueba** con n ≥ 100, ROI > 0, z por día ≥ 2, y (total) 3 puntos mejor que el mismo lado en todos los partidos del ciego; años en verde, cortes vecinos, 3 % peor de cuota, sin 3 mejores días/campos, media carrera peor, azar, y placebo de orientación (barajar campos) en las de viento. n < 100 con ROI ≥ 8 %: papel.
**Reglas** (dv = viento raro hacia fuera; x = temperatura rara). Causa → apuesta:
- Menos carreras = más azar en el resultado: 1. dv ≤ −10 → no favorito, ganador. 2. dv ≤ −10 → no favorito con carreras. 3. dv ≤ −10 o x ≤ −7,8 → no favorito con carreras. 4. dv ≥ +10 → favorito dando carreras.
- Jonrones (por partido, solo partidos anteriores de la temporada, ≥ 8): 5. dv ≤ −10 y un equipo pega ≥ 0,4 jonrones más → contra él, ganador. 6. dv ≥ +10 → a favor del que más pega. 7. dv entre −10 y −5 y suma de los dos en el tercio alto → Menos.
- Aire: 8. humedad rara ≥ +25 puntos sin frío raro → Menos (bola húmeda bota menos). 9. presión rara ≥ +8 hPa → Menos. 10. ≤ −8 → Más. 11. viento cruzado raro (|cruzado| ≥ +10 sobre lo normal) y |dv| < 5 → Menos. 12. lluvia prevista ≥ 0,3 mm/h (media de t y t+3) → Menos. 13. racha rara ≥ +12 mph en cualquier campo, sin V4 ni frío raro → Menos.
- Cambio durante el partido (componente hacia fuera en t+3 menos en t): 14. ≤ −6 mph → Menos, sin V4. 15. ≥ +6 → Más. 16. media de las dos horas con rareza ≤ −10 y la de la hora de inicio > −10 → Menos.
- Viaje: lo normal en la casa del visitante es ≥ 10 °C más cálido que lo previsto hoy: 17. local, ganador. 18. local, hándicap. 19. Menos, sin frío raro.
- Cansancio (calendario completo): 20. los dos con ≥ 3 partidos en los 3 días anteriores → Más. 21. lanzamientos de los dos equipos en los 3 días anteriores en el 10 % más alto (corte del entreno) → Más. 22. un equipo con ≥ 150 lanzamientos más que el otro en 3 días → contra él, ganador. 23. un equipo jugó ayer ≥ 11 entradas y el otro no → contra él, ganador.
- Doble jornada: 24. segundo partido del día → Más. 25. primero (o único a 7 entradas) → Menos.
Son 25: por azar pasarían el primer filtro 25 × 0,16² ≈ 0,6.
**Además, sin elegir nada:** cuánto cambia el margen y la varianza de carreras con dv (mecanismo), y cuántos partidos nuevos añade cada una a V4 y frío raro.

## Primera pasada (entreno y elegir; la reserva sigue cerrada)
Pasa 1 de 25: **9, presión ≥ +8 hPa sobre lo normal → Menos** (+19,3 % n 60; +17,2 % n 71). Efecto físico pequeño (0,8 % de densidad): sospechosa de ser frío o viento norte tras un frente, o suerte. Sin muestra (< 20): 5, 6, 7, 11, 16, 20, 23, 24, 25 en alguna fase. ESPN no trae todo el calendario de 2023-25, así que el cansancio se mide a medias.
Corrección técnica antes de mirar: la lluvia vieja de Open-Meteo tenía el mismo nombre que la nueva; se quitó.
## Segunda vuelta, escrita ANTES de calcularla y con la reserva cerrada
La idea 1 salió al revés: con el viento en contra el no favorito pierde MUCHO (−43 y −28 %). Causa posible: sin jonrones de suerte manda el mejor lanzamiento. Como la idea nace de los datos, solo vale lo que diga la reserva. Dos reglas más (total 27): **26. dv ≤ −10 → favorito, ganador. 27. dv ≤ −10 → favorito dando carreras.** Mismo filtro (z > 1 en las dos) y mismos requisitos.
En el ciego de la 9 se da además sin V4 ni frío raro: si lo que añade no gana, no sirve de nada.
26 (+13,4 / −0,1 %) y 27 (+9,1 / −18,3 %) no pasan. **Congelado: al ciego va solo la 9** (presión rara ≥ +8 hPa → Menos), una vez, con `robustez.py`.
