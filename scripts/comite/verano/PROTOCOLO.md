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
