# Verano: algo que apostar de junio a agosto (29/12/2026; escrito ANTES de mirar ningún resultado)
Solo se han mirado recuentos: qué ligas tienen línea (`sonda.py`). Hallazgo del sondeo: ESPN guarda total con cuota, apertura, ciudad y árbitros de MLS, NWSL, USL, Brasil A/B, Argentina, México, Japón, China, Noruega, Suecia y toda Sudamérica desde 2021-23. Los estudios anteriores solo tenían el ganador (football-data) en esas ligas.
**Ya hecho y no se repite:** WNBA cansancio, pistas y fórmula del trío universitario; MLB tiempo contra el CIERRE, memoria de estadio, abridor y árbitro; KBO/NPB calor (regla fija en papel; Kalshi 2026 +6,2 %, n 67); CFL y pretemporada NFL con viento; AFL/NRL sin línea de total (confirmado en el sondeo, tampoco MiLB, softball ni lacrosse). La memoria por sede, equipo y árbitro del fútbol la hace el agente «mapa».

## Listón común
Al ciego solo pasa lo que gane con ROI > 0 y z > 1 en ENTRENO y ELEGIR, con n ≥ 30 en cada una. **Aprueba:** ciego ROI > 0, z ≥ 2, n ≥ 100, mayoría de años positivos, y además cortes vecinos, cuota −3 %, línea medio punto (o cuarto de gol) peor, sin los 3 mejores días ni sedes, y ≥ 500 repartos al azar. Se cuentan todas las variantes.

## A. Fútbol: tiempo previsto, altitud y viaje, sobre el total y el hándicap
Datos: ESPN 2021-26 (`futbol_datos.py`), todas las fechas del año; se informa aparte de junio-agosto. Una casa por partido, previa y nunca «Live»: Bet365, si no DraftKings, ESPN BET o la primera con las dos cuotas y margen entre 0 y 12 %. Sede: ciudad y país de ESPN, situada y **revisada a mano si es dudosa**; se descarta la que no cuadre. Tiempo: previsión archivada de Open-Meteo, media de las 2 h desde el inicio.
Fases: ENTRENO hasta 30/06/2024 · ELEGIR 01/07/2024 a 31/07/2025 · CIEGO desde 01/08/2025.
Apuestas a la cuota de cierre (principal). Variantes (24 + 16 = 40):
1. Viento medio ≥ 20, ≥ 25 y ≥ 30 km/h → Menos (3).
2. Lluvia prevista ≥ 2, ≥ 4 y ≥ 8 mm en las 2 h → Más (3).
3. Calor ≥ 30 y ≥ 33 °C → Menos y Más (4). Sensación térmica ≥ 32 y ≥ 36 °C → Menos y Más (4).
4. Frío ≤ 5 °C → Menos y Más (2).
5. Punto de rocío ≥ 22 °C → Menos y Más (2).
6. Altitud de la sede ≥ 2.000 m y visitante de < 1.000 m → Más, Menos y local al hándicap (3). Lo mismo ≥ 1.500 m (3).
7. Viaje ≥ 2.000 y ≥ 3.000 km del visitante → Menos, Más y local al hándicap (6). Con ≤ 4 días de descanso del visitante y ≥ 1.500 km → local, Más (2).
8. Choque de clima: temperatura del partido 10 °C o más por encima de la media de los partidos en casa del visitante (días anteriores) → local, Más, Menos (3); 10 °C o más por debajo → local, Más, Menos (3).
9. Los dos equipos con ≤ 3 días de descanso → Más y Menos (2).
**A2. Apertura (desde 2024, ELEGIR partido en dos mitades de fecha como ENTRENO/ELEGIR):** las reglas 1, 2 y 3 a la línea de apertura; solo si la línea se mueve hacia el tiempo.

## B. MLB: apostar a la APERTURA cuando la previsión empuja la línea
Causa: la apertura sale la víspera; si el cierre se mueve hacia el tiempo, la apertura no lo tenía. Datos: SBR 2010-21 (apertura y cierre) y ESPN 2024-26 (apertura) con previsión archivada.
- Primero, sin resultados: regresión de (cierre − apertura) sobre viento hacia fuera, temperatura menos la normal del estadio y mes, y densidad, en 2010-15.
- Regla: movimiento previsto ≥ +x → Más a la apertura; ≤ −x → Menos. x = percentil 90 y 95 del movimiento previsto en ENTRENO (4 variantes). Además, sin modelo: viento hacia fuera ≥ 10 / hacia dentro ≥ 10 mph; temperatura ≥ 8 °F por encima / por debajo de lo normal (4 variantes).
- Fases: ENTRENO 2010-15, ELEGIR 2016-21, CIEGO 2024-26. En 2010-21 el tiempo es el medido (cota optimista); el ciego usa solo la previsión. Se informa de junio-agosto.
## C. WNBA: el árbitro con memoria propia
Línea de ESPN 2017-26 (cierre y, donde haya, apertura). Residuo = puntos − línea, recortado a ±45. Memoria de cada árbitra/o con días anteriores, S/(n+K); el trío es la suma de las tres.
Fases: ENTRENO ≤ 2021 · ELEGIR 2022-23 · CIEGO 2024-26.
Variantes: K 20 y 60; vida media sin olvido y 730 días; 10 % más bajo → Menos y 10 % más alto → Más (8). Lo mismo con tiros libres y faltas por encima de lo que suelen provocar los dos equipos (4, K 20). Hoja nueva: trío al que le faltan ≥ 2 con < 20 partidos → Más y Menos (2). Las que pasen, también a la apertura.
## D. Pretemporada de la NFL: la costumbre del entrenador
Causa: hay entrenadores que se toman agosto en serio y otros que no. ESPN 2014-26. Memoria del entrenador jefe en pretemporadas ANTERIORES: margen + hándicap y puntos − total, S/(n+K), K 4 y 10. Diferencia entre los dos en el 20 % más alto → ese equipo al hándicap (2); suma en el 20 % bajo / alto → Menos / Más (4). Entrenador en su primer año en el club contra uno que no → a favor (1). Primera semana y última semana → Menos y Más (4).
Fases: ENTRENO ≤ 2019 · ELEGIR 2021-23 · CIEGO 2024-26.

## Resultado B (29/12/2026) y anexo B2 (escrito antes de bajar la previsión de la víspera y los precios de Kalshi)
La línea se mueve hacia el tiempo (t 25 en cada fase). De 8 variantes pasa una y su ciego, abierto una vez, da **+15,6 % (n 265, z 2,74)**: «movimiento previsto ≥ percentil 95 (+0,152 carreras) → Más a la apertura»; en la práctica, unos 17 °F (9-10 °C) más de lo normal en ese estadio y mes. Entreno +14,4 % (391), elegir +6,7 % (416).
Dudas que hay que despejar, sin tocar la regla (coeficientes, corte y normales quedan congelados en `mlb_apertura.py`):
- **B2a. Previsión de la VÍSPERA** (Open-Meteo previous-runs, valor pronosticado 1 día antes; y 2 días antes, informativo): el ciego 2024-26 repetido con ella. Se mantiene si ROI > 0 y z ≥ 2 con n ≥ 100.
- **B2b. Precio real de Kalshi 2025-26** (KXMLBTOTAL), partidos con señal según la previsión de la víspera: a 12 horas del inicio (principal), línea con precio medio más cercano a 0,50, compra del Más al ask + comisión 0,07·p·(1−p), horquilla ≤ 6 céntimos. Informativo a 24, 18, 6, 3 y 1 h. Control: el Más en partidos sin señal. Confirma si ROI > 0 y mejora al control en ≥ 5 puntos.
- **B2c. Misma idea, hacia fuera de la MLB** solo si B2a y B2b aguantan.

## Resultado B2 (29/12/2026)
- **B2a: se mantiene.** Con la previsión de la víspera: +14,3 % (n 342, z 2,84; 2024 +0,6, 2025 +23,9, 2026 +18,0 %). Dos días antes: +11,5 % (n 294, z 2,12).
- **B2b: confirma.** Kalshi 2026, compra real a 12 h con comisión: +15,9 % (n 133, z 1,93); a 24, 18, 6, 3 y 1 h entre +15 y +17 %. El Más sin señal pierde un 15,4 %. (Son en parte los mismos partidos que el ciego: prueba el PRECIO, no suma suerte nueva.)
## Anexo B3: dos muestras que no se han tocado (escrito antes de calcular)
- **2022 y 2023**, sin apertura: la misma regla (previsión archivada) contra el CIERRE de ESPN, con Bet365 si está. La prueba es dura, porque la regla es de apertura.
- **Campos de techo móvil con el techo abierto**, 2011-26, misma regla y apertura (y cierre en 2022-23). Orientación de `orientacion_estadios.json`.
Cada una se mira una vez. Refuerzan si el ROI es > 0; si las dos salen negativas, la regla baja a papel.

## Anexo A0: sedes del fútbol (escrito antes de mirar resultados por tiempo)
La ciudad que da ESPN está mal en bastantes estadios (Barcelona y Emelec en «Quito», Sucre en «Cochabamba», Unión de Santa Fe en «Rosario», Aldosivi en «Buenos Aires»…). `sedes.py` sitúa las ciudades con geonamescache, `sedes_fijas.json` corrige a mano las dudosas y `sedes_clave.py` corrige por estadio. Los estadios con techo no llevan tiempo. Las sedes que no salen se descartan.

## Resultado B3 y ficha (29/12/2026)
- 2022-23 contra el CIERRE de Bet365: −2,8 % (n 201; apostar siempre a Más −6,1 %). Techo móvil abierto, a la apertura: +25,2 % (n 60, z 2,12). No salen negativas las dos, así que la regla no baja a papel, pero **hay que jugar pronto: contra el cierre de 2022-23 pierde**.
- Ficha con todo junto: +11,6 % (n 1.149, z 4,24), 11 de 13 años en verde; junio-agosto +12,6 % (n 342, z 2,50). Incluye las fases de entreno, no es una prueba nueva.
- El exceso de carreras visto (~1,5) triplica lo que explica la física (~0,5): lo esperable es bastante menos.

## Resultado C (WNBA, árbitro) y D (pretemporada NFL)
- C: 14 variantes, ninguna gana con z > 1 en las dos primeras fases; no se abre el ciego. Descartado.
- D: ya la hizo `nfl_memoria/pretemporada.py` (−0,3 a −3,9 %). No se repite. Descartado.
- MiLB, AFL, NRL, sóftbol y lacrosse: sin línea de total en ESPN ni en Kalshi. CFL: muestra insuficiente. KBO/NPB: lo lleva otro agente, en papel.

## Resultado A (29/12/2026): NO; el ciego no se abre
33.985 partidos con total, 31.279 con tiempo. 40 variantes al cierre y 10 a la apertura: **0 pasan** (por azar se esperaba ~1). Salida en `salida/fut_analisis_12.txt`.
- El tiempo sí mueve los goles respecto a la línea, pero poco: viento −0,005 goles por km/h (t −3,1); temperatura frente a la de casa del visitante +0,0065 por grado (t +3,8). El margen de estas ligas (6-7 %) se lo come.
- Lo más cercano: viento ≥ 20 km/h → Menos, −0,9 % y −1,9 % (apostar siempre a Menos: −5,7 y −7,1). Recorta la pérdida, no gana. Solo junio-agosto da +5,8 % (n 461, z 1,32), pero es un corte mirado después: no cuenta.
- Altitud, viaje, lluvia, calor, frío, rocío y descanso: nada.

# Revisión independiente de la regla MLB (29/12/2026, escrita antes de calcular)
Previsión distinta y de verdad de la víspera: **GFS**, pasada de las 12 UTC del día anterior (archivo público de NOAA), temperatura a 2 m en el campo a la hora del partido. Sesgo de cada campo frente al termómetro oficial corregido con los OTROS años. Regla sin viento: (GFS corregida − normal) ≥ 14,1 °F → Más.
- **Confirma** si en 2024-26, a la apertura, ROI > 0 con z ≥ 1,65 y n ≥ 100. Si no, a papel.
- **2021, a la apertura, y 2022-23, al cierre:** informativo (2021 estaba en ELEGIR; en 2022-23 no hay apertura).
- Además: partidos de menos de 9 entradas (se devuelven), una línea por año al cierre, sedes, y aciertos con 1, 2 y 3 carreras menos en 2011-26 para la escalera. Las cuotas mínimas de la escalera salen de una ventaja recortada a un tercio, no de la vista.

## Resultado de la revisión (29/12/2026): CONFIRMA
GFS de la víspera, 2024-26 a la apertura: **+16,2 % (n 202, z 2,53)**; cuota −3 % +12,9 %; media carrera peor +4,4 % (z 0,68). 2022-23 al cierre +5,7 % (n 177). 2021 a la apertura −14,1 % (n 58).
Las dos previsiones de acuerdo +16,8 % (n 153). Un solo partido de 1.149 tuvo menos de 9 entradas. Las 22 sedes, bien situadas. Contra el cierre, todos los años: +5,8 % (n 1.149, z 2,14); apostar siempre a Más pierde un 5,4 %.
**Activada con 50 €** para la temporada 2027 (permiso del usuario del 26/12). Aviso entre 3 y 22 h antes con `previous_day1`, línea contada desde la apertura.
Escalera con un tercio de la ventaja vista: −2 carreras a 1,43 (72 %), −1 a 1,63 (63 %), normal a 1,90 (54 %). Vistos 76, 69 y 60 %.
**Se revisa el 01/07/2027:** se para si con n ≥ 60 el ROI a la cuota mínima es < −10 %.
