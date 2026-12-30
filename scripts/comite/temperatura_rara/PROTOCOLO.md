# Temperatura rara en el béisbol universitario y en la primavera de la MLB (30/12/2026, escrito ANTES de calcular ninguna ganancia)
**Causa:** la regla activa de la MLB gana solo cuando el calor es anormal para ese campo y esas fechas; el calor normal ya está en la línea. En el universitario solo se probó la temperatura absoluta (≤ 10 °C, calor a secas). En febrero-abril los saltos son mayores y la casa afina menos.
**Previsión real:** GFS 0,25° de NOAA, pasada 12 UTC de la víspera, 2 m y viento a 10 m, en la sede buena (`beisbol_uni2/base.py`).
**Normal:** clima 2000-19 del reforecast GEFSv12 en ese campo: media de las fechas a ±12 días a la misma hora (paso de 3 h). A la rareza se le resta su media general por hora (sesgo entre modelos), sin mirar resultados.
**Reglas (4), corte copiado de la MLB (14,1 °F = 7,8 °C), sin ajustar:**
1. Universitario, ≥ +7,8 °C → Más. 2. Universitario, ≤ −7,8 °C → Menos. 3. y 4. Lo mismo en la primavera de la MLB 2021-25.
**Línea:** la última previa con su cuota real (principal en primavera, donde no hay apertura) y la de apertura en el universitario (principal, como en la MLB). Partidos de menos de 9 entradas: se cuentan aparte.
**Aprueba:** ROI ≥ 3 %, n ≥ 100, z ≥ 2,24 (cuatro hipótesis), positiva en las dos mitades de años, y 5 puntos mejor que apostar lo mismo a todos los partidos. ROI > 0 sin llegar: papel. Informativo: cortes 5, 6, 9 y 10 °C; por año; media carrera peor.
Se mira una vez.

# Resultado (30/12/2026)
Regla 2 (universitario, ≥ 7,8 °C más frío de lo normal → Menos a la apertura): **+20,2 % (n 168, z 2,92)**; 2024 +22,1, 2025 +19,8, 2026 +18,4 %; a todos los partidos +2,0 %. **Cumple los cinco requisitos.** Las otras tres, no: calor −8,9 % (n 191); primavera, muestras de 16 y 31.

# Anexo 1: intentos de tumbarla (escrito antes de calcularlos)
Dudas: (a) el frío absoluto (≤ 10 °C) ya se había visto ganar en 2023-25 con casi los mismos partidos, así que no es una idea del todo nueva; (b) muchos partidos comparten día y frente frío, y el z por partido exagera; (c) se usó 1,87 fijo en la apertura.
**Se activa (50 €, desde febrero de 2027) solo si se cumple TODO:**
1. Cuota real de apertura de la casa: ROI ≥ 3 %.
2. z agrupando por día ≥ 1,96.
3. Partidos que la regla vieja NO marcaba (previsión > 10 °C): ROI > 0 con n ≥ 40.
4. Sin los 5 mejores días: ROI > 0. Sin la mejor conferencia/estado local: ROI > 0.
5. Azar: repartir la rareza entre los partidos del mismo mes y año, 2.000 veces: se supera el ROI real en ≤ 2,5 %.
6. Una carrera peor en la línea: ROI > −3 %.
Informativo: segunda previsión (GFS de la madrugada del mismo día); línea segura (+1, +2, +3); por mes; viento; noche; juntando las dos reglas.

# Resultado del anexo 1: pasa los seis
1. Cuota real de apertura (84 % con cuota de la casa, media 1,89): **+20,9 %**, n 168, z 2,97. 2. Por día: z 2,62 (66 días). 3. Con más de 10 °C previstos (la regla vieja no los marcaba): +12,3 %, n 84 (z 1,21).
4. Sin los 5 mejores días +8,4 % (z 1,01); sin la mejor zona +15,6 %. 5. Azar del mismo mes: lo supera el 1,4 %. 6. Una carrera peor: +11,1 %.
Lo que hay que saber: 2026 solo tiene de abril a junio (30 apuestas); mayo da +5,5 % y abril +9,4 %, lo grande está en febrero y marzo (50 apuestas); sin los 5 mejores días queda en +8 %; un día juntó 18.
Línea segura (+2 a 1,47): 77,4 % de acierto, 44 de 66 días en verde.

# Anexo 2: la previsión en directo (escrito antes de ver el resultado)
El aviso usa Open-Meteo `gfs_global` `previous_day1`; el examen, el GFS de S3. Se acepta si, en los 254 partidos de `muestra2026.json`, la diferencia tiene desviación ≤ 1,5 °C y coincide al menos el 75 % de los marcados. Si no, el aviso queda en papel hasta leer el GFS original.

# Resultado del anexo 2: el atajo NO vale; el aviso lee el GFS original
Open-Meteo: desviación 1,34 °C (pasa) pero coincide en 22 de los 30 marcados, 73 % (no llega al 75 %). Por eso `radar-betfair/src/gfs_campos.py` baja el GFS de la víspera de S3, igual que `previsto.py`.
Comprobado en 7 días de 2024-26 (181 partidos) sin tocar la regla: diferencia máxima 0,07 °C, 12 avisos en el examen y los mismos 12 en directo.
**Decisión: ACTIVA con 50 € desde febrero de 2027** (BEISBOL_RARO). Revisión el 06/05/2027: se para si n ≥ 40 y el rendimiento a la cuota mínima es peor que −10 %.
