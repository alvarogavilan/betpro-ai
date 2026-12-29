# Viento y calor en el béisbol universitario → total de carreras (26/12/2026; escrito antes de ver los datos)
Causa: como en la NFL, se juega al aire libre y la casa cuida poco estas líneas. Con viento hacia fuera la bola vuela más; hacia dentro, menos; con calor vuela más; con frío, menos.
Datos: ESPN (totales mayo 2023 - junio 2026), previsión archivada de Open-Meteo a la hora del partido (no el tiempo medido).
Orientación: los campos miran casi todos entre el norte y el este (regla: del plato al centro, hacia el ENE); sin plano de cada campo se usa 50° para todos. Componente hacia fuera = velocidad × cos(dirección hacia la que sopla − 50°).
**Apuestas** (total de cierre o el único que haya; cuota real entre 1,6 y 2,3, si no 1,87):
1. Viento hacia fuera ≥ 10 mph → Más. 2. Hacia dentro ≥ 10 → Menos. 3. Viento ≥ 15 en cualquier dirección → Más y 4. → Menos. 5. ≥ 29 °C → Más. 6. ≤ 10 °C → Menos. 7. Fuera ≥ 8 y ≥ 24 °C → Más. 8. Dentro ≥ 8 y ≤ 15 °C → Menos. 9. Memoria de la pista ≤ percentil 10 → Menos y 10. ≥ percentil 90 → Más (misma fórmula que ncaab_memoria).
**Fases**: ENTRENO 2023-24, ELEGIR 2025, CIEGO 2026. Pasa al ciego con z > 1 en entreno y ROI > 0 en elegir. Aprueba con ROI > 0 y z ≥ 2 en ciego y n ≥ 100. Si la muestra no llega, papel desde febrero de 2027.

## Congelado antes de abrir el ciego (26/12/2026)
Con 2023-25 pasan dos de las diez: **6 (≤ 10 °C → Menos)**: +18,8 % (n 145, z 2,49) y +16,7 % (n 166, z 2,38); **9 (pista baja → Menos)**: +10,8 % (n 192, z 1,66) y +20,3 % (n 202, z 3,24).
Comprobado sin tocar 2026 (`comprobar.py`): gana en cada casa, con línea de apertura, de cierre, más alta y más baja; con todas las cuotas reales (media 1,86); z por días 3,0 y 3,7. Los partidos cortados por paliza (7-8 entradas) van en contra y están contados.
Se abre 2026 **una sola vez** con las dos reglas y sus cortes sin cambiar (la memoria sigue acumulando día a día). Aprueba cada una por separado con ROI > 0, z ≥ 2 y n ≥ 100.
Informativo, visto en entreno y no previsto en el protocolo: «Menos» a todo +5,2 % en 3.900 partidos (la línea está en la media y no en la mediana). Se mira en el ciego, pero no aprueba por sí solo sin una segunda confirmación.

## Resultado del ciego (26/12/2026)
- **6 (≤ 10 °C → Menos): +18,1 % (n 85, acierta 63,1 %, z 1,85).** Los tres años juntos: **396 apuestas, 63,0 %, +17,8 %, z 3,92** (por días 3,49). No llega a z 2 ni a n 100 en el ciego: por la letra del protocolo **no aprueba aún**, pero es la señal más regular después del viento de la NFL.
- 9 (pista baja → Menos): −8,5 % (n 64). **Descartada.** «Menos» a todo: +0,6 % (n 1.383). Descartado.
- `robustez_frio.py`: cuanto más frío, mejor (≤ 4 °C +20,6 %, ≤ 10 °C +17,8 %, 10-15 °C +8,1 %, 15-25 °C +2 %); los cinco nombres de casa ganan; cuota 3 % peor +14,4 %; medio punto peor de línea acierta 61,0 % y un punto peor 57,1 %; sin los 5 mejores días +10,8 %; repartos al azar dentro del mismo mes igualan el 0,05 %.
- En contra: febrero tira mucho (+37 %, n 90) y marzo da +7,9 % (n 162); la temperatura es de previsión archivada a la hora del partido, no la del día antes; en 2026 ESPN solo trae líneas desde abril.

## Prueba con precio real de Kalshi (escrito antes de tener los datos)
Serie KXNCAABBTOTAL. Se compra «No» (Menos) en la línea con precio medio más cercano a 0,50 en la última vela antes de la hora oficial de inicio, a 1 − bid + comisión 0,07·p·(1−p), horquilla ≤ 6 céntimos. Regla sin tocar: temperatura prevista ≤ 10 °C.
Es la **segunda confirmación**: cuenta si n ≥ 60 y ROI > 0. Los partidos que también están en ESPN no son independientes en el resultado (solo en el precio); se dará por separado lo que sea nuevo.
**Kalshi (26/12):** solo tiene 75 mercados, todos de junio de 2026, sin frío. No sirve; la prueba queda sin hacer.

## Prueba con la previsión del día antes (escrita antes de tener los datos)
Misma regla y mismo corte (≤ 10 °C) con la temperatura que se preveía 24 h y 48 h antes (previous-runs). Es la que se tendría al apostar. Se mantiene solo si con la del día antes el conjunto 2024-26 sigue en ROI > 0 y z ≥ 2 y los tres años ganan. Informativo: las dos previsiones ≤ 10 °C y solo una.
### Resultado con la previsión del día antes (26/12, `examen_previo.py`): SE MANTIENE
Día antes ≤ 10 °C: **+15,3 % (n 490, 61,8 %, z 3,73; por días 3,41)**; 2024 +13,7 %, 2025 +15,2 %, 2026 +18,7 % (n 90, z 1,98). Dos días antes: +17,3 % (n 479, z 4,22). El error de la previsión es de 1,8 °C. Al revés que en la NFL, aquí la previsión apenas quita ventaja.
**Decisión:** el ciego se queda a las puertas del listón (n 90 de 100, z 1,98 de 2), y todo lo demás se cumple. Se activa con 50 € con el permiso general del usuario del 26/12. Revisión tras los primeros 60 avisos: si van por debajo de −5 %, a papel.
Sin comprobar: que Bet365 España ofrezca estos partidos y cómo liquida los que acaban por paliza (aquí cuentan, y van en contra).

## Error de sedes en el ciego y prueba repetida (escrito el 29/12/2026 ANTES de calcular ninguna ganancia con el sitio correcto)
En 2026 ESPN no da el estado y la sede se buscó por el nombre del equipo: 562 partidos con el tiempo de otra ciudad y solo 9 fríos bien situados. **El +18,1 % y el +18,7 % de 2026 no valen.**
Repetición (`ciego_sitio_correcto.py`): regla congelada, ≤ 10 °C previstos el día antes → Menos, mismas cuotas. Sitio: casa del equipo local en 2024-25 (la sede con estado más usada, ≥ 3 partidos); fuera los de campo neutral sin estado.
Temperatura: GFS 0,25° de la NOAA, pasada de las 12 UTC del día anterior al inicio, campo de 3 h más cercano a inicio + 1,5 h. Control: contra la previsión de Open-Meteo en los partidos de 2026 que sí estaban bien situados.
Decisión: vuelve a dinero solo con ROI > 0, z ≥ 2 y n ≥ 100; ROI > 0 con menos casos: sigue en papel; ROI ≤ 0: en papel y se da por no confirmada. El umbral no se toca; 8 y 12 °C se dan como información.
### Resultado con el sitio correcto (29/12, `ciego_sitio_correcto.py`): SIGUE EN PAPEL
≤ 10 °C → Menos: **+12,5 % (n 39, acierta 60,5 %, z 0,86)**. Va en la buena dirección (≤ 8 °C +27,2 % n 16; ≤ 12 °C +17,1 % n 81; resto de partidos −2,4 %), pero no llega ni a n 100 ni a z 2. Control de temperatura: 356 partidos, error medio 2,25 °C, GFS 1,1 °C más frío que Open-Meteo.
Papel desde febrero de 2027 con el estadio real de cada equipo.
