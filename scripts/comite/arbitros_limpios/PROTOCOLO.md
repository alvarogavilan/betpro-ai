# NCAAB: árbitros «limpios» (30/12/2026, escrito ANTES de calcular)
**Defecto de la regla activa:** la tendencia de cada árbitro es tiros libres y faltas del partido menos la media de la LIGA. No descuenta a los equipos: quien pita siempre a equipos de pocas faltas parece blando sin serlo (y al revés).
**Arreglo:** residuo del árbitro = partido − media de la liga − lo que venían provocando los dos equipos. Lo del equipo sale de sus partidos ANTERIORES de la temporada, encogido (suma/(n+6), como en `afinado.py`), sumando los dos equipos.
**Causa del arreglo:** solo física de tiros libres y faltas; no usa puntos ni línea.
Todo lo demás igual que `ncaab_arbitros/afinado.py`: k 20, olvido 0,98, los tres con ≥ 15 partidos, mismas 10 variables, misma regularización (200), mismo mínimo.
**Modelos (3):** A = regla activa. B = cambia las 4 tendencias por las limpias. C = B con un árbitro limpio también del efecto de los otros dos del trío (cada uno se lleva el residuo menos la tendencia limpia de sus compañeros).
**Primero, sin dinero:** ¿la tendencia limpia predice mejor los tiros libres y las faltas del partido siguiente (R² sobre el residuo limpio)? Si no, se para aquí.
**Elección (partidos antes del 16/12/2018, validación cruzada por temporadas, 10 % más bajo → Menos):** B o C sustituye a A solo si gana más beneficio total y su ROI no es peor.
**Confirmación (16/12/2018 a 14/12/2026):** ese periodo ya se miró con A, así que NO es ciego para A, sí para el cambio. El elegido reemplaza a la regla activa si:
1. ROI > 0 con z ≥ 2,8 y los dos tramos (2018-21 y 2021-26) positivos;
2. ROI ≥ el de A con al menos el 80 % de sus apuestas;
3. las apuestas que AÑADE (están en el nuevo y no en A) ganan más que las que QUITA, con ventaja ≥ 3 puntos de ROI.
Si falla algo, la regla activa se queda como está. Con la escalera real (+4, precio de Kalshi) se informa, no se decide.

## Resultado (30/12/2026): LA REGLA ACTIVA SE QUEDA COMO ESTÁ
- **El arreglo mide mejor al árbitro:** correlación con los tiros libres del partido 0,12 → 0,17 y con las faltas 0,16 → 0,23 (después de dic-2018).
- **No da más dinero.** En la elección (antes de dic-2018): A +5,4 % (n 2.791), B +4,2 %, C +5,3 %. Ninguna supera a A, así que el cambio se descarta ahí.
- Después (informativo): A +6,4 % (n 3.093, z 3,79), B +4,2 % (n 5.491), C +3,9 % (n 5.322). Las apuestas que añaden rinden +2,2 y +2,4 %; las que quitan, +5,4 y +8,3 %.
- La tabla de líneas se rehízo desde cero (`tabla.py`) y la regla activa repite sus números (+6,3 % en su día, +6,4 % ahora). Mismos partidos: confirma el cálculo, no añade prueba nueva.
- Temporada 2026-27 hasta el 14/12: +7 % en 316 partidos a la línea de cierre. No son los avisos enviados.
