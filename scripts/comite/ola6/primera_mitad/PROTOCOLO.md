# Gol en la 1.ª parte: por liga, por equipos y por remates en vivo (2/01/2027). Escrito ANTES de calcular ninguna ganancia
Idea del dueño del proyecto: hay ligas donde casi siempre cae un gol en la 1.ª parte y, si además hay muchos remates, se cumple casi siempre.
**Ya visto:** % de gol por liga y por minuto si sigue 0-0 (máximo 79 %); `vivo/` (remates, cuota simulada); `directo_ligas/` y `laboratorio_directo/` (goles sin remates a precio real);
`directo_sucesos/` (ocasiones al min 30 → 1.ª parte Más: −25 %, 82 apuestas en ELEGIR). Estos precios no son vírgenes: lo que apruebe necesita partidos nuevos (desde el 10/12/2026) o papel.
## Parte 1. Hechos, sin cuota (cuánto se acierta)
A. 208.494 partidos, 245 ligas: predicción hacia delante con liga + los dos equipos (solo partidos anteriores). ¿Qué % de gol en la 1.ª parte logran el 1, 2, 5 y 10 % de partidos con mejor pronóstico? Últimos 18 meses a ciegas.
B. ~27.000 partidos con cada remate: % de gol antes del descanso con 0-0 en los min 15, 20, 25, 30 y 35 según remates, remates a puerta, desde el área y de los últimos 10 min.
C. ¿Lo que tiene de especial una liga o un equipo se repite el año siguiente? (correlación entre temporadas).
## Parte 2. Con precio real (Polymarket, compras reales)
Hora real: la del saque y la de cada gol según ESPN (wallclock). Señal al cumplirse el minuto m; compra = primera operación real de ese lado entre 60 s y 6 min después; coste = p + 0,01 + 0,05·p(1−p), entre 0,15 y 0,90.
Si cae un gol entre señal y compra: «Más» se descarta (perdemos un acierto), «Menos» cuenta como perdida. Una apuesta por partido y variante.
Modelo con remates: árboles de decisión con minuto, marcador, liga, cuota previa y remates; se entrena SOLO con partidos anteriores al primer partido con precio. Umbrales de remates: percentiles 75 y 90 de esos mismos partidos.
Variantes (30):
1. Modelo − coste ≥ 3 y ≥ 6 puntos, primer momento de 15-20-25-30-35: todos los marcadores; solo 0-0; solo 1 gol; solo 2 goles → otro gol antes del descanso (8).
2. 0-0 en min 20, 25, 30 con remates totales ≥ p75 y ≥ p90; a puerta ≥ p75 y ≥ p90 → Más de 0,5 en la 1.ª parte (12).
3. 0-0 en min 20, 25, 30 con remates de los últimos 10 min ≥ p90 (3).
4. Un gol en min 20, 25, 30 con remates ≥ p90 → Más de 1,5 en la 1.ª parte (3).
5. 0-0 en liga goleadora (tercio alto) y remates ≥ p75 en min 20, 25, 30 (3).
6. Antes de empezar: última compra de la hora previa de «Más de 0,5» de la 1.ª parte en ligas del tercio alto de goles de 1.ª parte (1).
Fases por fecha 50/25/25. Pasa a CIEGO: n ≥ 60 y ≥ 30, ROI > 0 y z ≥ 1 en las dos primeras. Aprueba: CIEGO ROI ≥ 3 %, n ≥ 60, z ≥ 2 y Bonferroni sobre las que lleguen.
Informativo: ¿ya cuenta el precio los remates? (regresión del resultado sobre precio y modelo).
## Corrección (antes de abrir ningún CIEGO; toda la tabla se recalcula)
Descartar el «Más» cuando el gol llega entre la señal y la primera operación quitaba aciertos y salía demasiado negativo. Ahora: si hay gol antes de 60 s no hay apuesta para ningún lado;
si no hay operación posterior antes del gol, se usa el último precio de ese lado de los 5 min anteriores. Igual para «Más» y «Menos». Variantes y cortes, iguales.
## Añadido (escrito antes de calcularlo): ¿la línea de la 1.ª parte sabe que cada liga reparte distinto sus goles?
7. Antes de empezar: goles esperados del partido sacados de los precios de Más/Menos 1,5-2,5-3,5 (Poisson), multiplicados por la parte de goles que esa liga marca en la 1.ª mitad (partidos anteriores al 1/06/2026, encogida hacia la media con 300 partidos).
   Probabilidad de Más de 0,5 / 1,5 / 2,5 en la 1.ª parte − coste ≥ 3 puntos → Más; lo mismo para Menos (6 variantes). Precio: última compra real de la hora previa. Mismas fases y mismo listón.
## Parte 3 (escrita antes de calcular ninguna ganancia): ligas pequeñas a precio real de Smarkets
~1.970 partidos de 173 competiciones, del 9/12/2026 al 2/01/2027; última foto antes de empezar (≤ 80 min). Se compra a la mejor cuota disponible, menos el 2 % de la ganancia. Selección sin resultado dentro de un partido con resultado = perdida. Cuota entre 1,05 y 10.
Historia de la liga: `fc.json` (partidos hasta el 8/12/2026), nombre de la competición emparejado a mano por parecido; sin emparejar = media mundial.
Variantes (14): 
- V1-6. Goles del partido según los precios (punto medio) × parte de 1.ª mitad de esa liga (encogida con 300 partidos) → Más/Menos 0,5 / 1,5 / 2,5 de la 1.ª parte con ≥ 3 puntos de ventaja.
- V7. Más de 0,5 en ligas con ≥ 74 % de partidos con gol en la 1.ª parte. V8. Más de 1,5 en el tercio de ligas con más goles de 1.ª parte. V9. Menos de 0,5 y V10 Menos de 1,5 en el tercio con menos.
- V11-14. Ligas menores (todas salvo las 5 grandes, sus copas, las competiciones UEFA e inglesas 2.ª-4.ª): siempre Más 0,5 · Más 1,5 · Menos 0,5 · Menos 1,5.
Fases 50/25/25 por fecha; mismo listón (n ≥ 60 y ≥ 30, ROI > 0, z ≥ 1; CIEGO ROI ≥ 3 %, z ≥ 2, Bonferroni). Informativo: acierto frente a precio por tipo de liga.
# Resultado (2/01/2027): 50 variantes con precio real, 0 pasan. Ningún CIEGO abierto
- **Liga y equipos**: media 70 % de partidos con gol en la 1.ª parte; el 1 % mejor pronosticado a ciegas, 80 % (cuota justa 1,25). Las 20 ligas mejores de antes: 76,2 % → 74,6 % después.
- **Remates** (26.088 partidos): 0-0 al min 20, 50 % con 0-1 remates y 57 % con 8-9; 0-0 al min 30 con ≥ 9 remates, ≥ 4 a puerta y ≥ 4 en 10 min: 44 % (media 39 %). Nunca «casi siempre».
- **Precio real en directo** (Polymarket, ligas grandes y medias): comprar siempre «Más» a 0-0, −12 %; con muchos remates, entre −26 y +3 % sin repetirse. El precio ya cuenta los remates (coef. de lo que añaden, z 0,6).
- **Precio real antes de empezar, 173 competiciones** (Smarkets, 1.971 partidos): ligas ≥ 74 %, precio 78,7 % y real 80,3 %; −3,3 % y +2,2 %. Ligas menores, «Más de 0,5»: −3,2 y −7,8 %.
- Sin probar por falta de datos: ligas pequeñas EN DIRECTO con remates y precio. Camboya: sin historia en ninguna fuente gratuita que tenga.
## Examen del registro nuevo (`primera_mitad/registro.mjs`, rama primera-mitad-vivo), congelado el 2/01/2027. Se hace el 12/04/2027
Cuota de Smarkets menos el 2 %, con ≥ 10 € disponibles, primera foto que cumpla; una por partido; gol de la 1.ª parte = marcador al descanso (fila «d»; si falta, el final de LiveScore con Trh1/Trh2).
PM1: 0-0 entre los min 15 y 30 con remates ≥ 6 (min 15-19), ≥ 7 (20-24), ≥ 9 (25-30) → Más de 0,5. PM2: lo mismo solo en ligas menores (definición de la Parte 3). PM3: 0-0 entre 15 y 25 en liga con ≥ 74 % (fc.json) → Más de 0,5.
PM4: un gol antes del 25 y remates ≥ 9 → Más de 1,5. PM5: 0-0 entre 15 y 30 con ≤ 2 remates → Menos de 0,5. Aprueba: n ≥ 300, ROI ≥ 3 % y z por día ≥ 2,33. Se informa también con cuota un 5 % peor.
Nota: en `fc.json` un 12 % de los partidos con minutos tiene algún gol sin minuto y se cae de la curva del 0-0; como casi todos tienen gol, esa curva puede quedar hasta 1,5 puntos baja. El % de la liga usa todos los partidos.
