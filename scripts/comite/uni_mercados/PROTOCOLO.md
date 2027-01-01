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

## Resultado del ciego (se abrió una vez, `salida_3_ciego.txt`)
9, presión ≥ +8 hPa → Menos: **+22,8 % (n 168, acierta 64,7 %, z por día 3,25)**; 2026 +10,0 % (n 97, z 1,10), campos reservados 2024-25 +40,3 % (n 71). «Menos» a todo −0,5 %. Cumple los números, pero la cuenta física no cuadra: 8 hPa son un 0,8 % de aire más denso. Antes de creerla:
## Anexo: intentos de tumbarla (escrito ANTES de calcularlos, 1/1/2027)
1. **Partidos distintos de verdad:** sin V4 (con los 33 campos nuevos de `campos67`) ni frío raro, en el ciego: ROI ≥ 5 % y z por día ≥ 1,65.
2. **Placebo de lugar:** la presión rara de otro campo a más de 1.500 km, mismo día y hora (500 sorteos): la verdadera supera al 99 %. Informativo: de otro campo a 300-800 km (mismo anticiclón).
3. **Partidos sin cuota** (ESPN trae miles; nunca mirados): carreras de menos frente a lo esperable por equipos y campo con presión ≥ +8. Tiene que salir negativo; z ≥ 1,65 para decir que confirma. De control, lo mismo con viento raro y frío raro.
4. **¿Es otra cosa?** Regresión de carreras menos línea con presión, temperatura, viento en contra, velocidad, humedad raras, mes y hora: la presión conserva signo y z ≥ 1,65.
5. Sin los 3 mejores campos y agrupando por día y zona (500 km): ROI > 0 y z ≥ 1,96.
**Si falla 1, 2 o 3 no se propone para dinero: papel.** El corte no se cambia aunque 10 o 12 hPa hayan salido mejor.

## Resultado del anexo (1/1/2027): pasa la letra, pero NO SE PROPONE PARA DINERO. Papel
1. Sin V4 (con los 33 campos nuevos) ni frío raro, ciego +17,7 % (n 128, z 2,25). 2. Placebo de campo lejano: media +6,8 %, p99 +17,9 %, 0 de 500 igualan +20,7 %; con un campo a 300-800 km sale igual (+21,0 %): es el anticiclón, no el sitio. 3. Partidos sin cuota: −0,53 carreras (n 254, z −1,54): buen signo, no confirma; 2026 al revés (+1,0). El control con viento y frío en esos partidos NO se hizo. 4. Regresión: −0,067 carreras por hPa (z −4,2) con lo demás dentro; es unas 4 veces lo que da la física. 5. Sin 3 mejores campos +16,2 %; por día y zona z 3,31.
**Fallo del diseño, hallado DESPUÉS de abrir (`independencia.py`, no estaba en el protocolo):** los campos reservados de 2024-25 no eran un ciego de verdad. 66 de sus 71 apuestas caen el mismo día que una del entreno: mismo anticiclón, mismos días buenos. Sin ellos quedan 2026 y 3 partidos: **+8,5 % (n 100, z 0,94)**, y lo que añade a lo activo **+0,6 % (n 80, z 0,06)**. 2026 solo, lo nuevo: +3,2 % (n 78), y media carrera peor −1,3 %.
**Decisión: papel desde febrero de 2027, regla congelada** (presión GFS de la víspera ≥ +8 hPa sobre lo normal del campo → Menos a la apertura, sin lo que ya avisan V4 y frío raro). Examen con ≥ 80 apuestas nuevas.
**Para otros estudios:** reservar campos no basta cuando la señal es un frente o un anticiclón; hay que reservar DÍAS.
