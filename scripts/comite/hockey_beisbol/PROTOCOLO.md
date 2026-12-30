# Hockey y béisbol: ¿qué más no cuenta la línea? (escrito el 26/12/2026 ANTES de calcular ningún rendimiento)
Solo se han mirado recuentos (partidos por año, sede y casa), ningún resultado.

**Datos.** MLB 2010-26: StatsAPI + cierre SBR (≤ 2021) y ESPN (≥ 2019), cuota real de más/menos y de ganador. NHL 2007-26: NHL API (árbitros, jueces de línea, porteros) + cierre SBR y ESPN. Entrenamiento de primavera MLB 2020-26 y pretemporada NHL 2022-26: última línea previa de ESPN (Bet365 si está; nunca las casas «Live»). Hockey europeo/AHL: operaciones reales de Kalshi y Polymarket 2025-26 (ya bajadas).

**Fases por fecha.** MLB: ENTRENO 2010-15, ELEGIR 2016-19, CIEGO 2020-26. NHL (temporada de inicio): ≤ 2013, 2014-18, ≥ 2019. Primavera MLB: 2020-22, 2023, 2024-26. Pretemporada NHL: 2022-23, 2024, 2025-26.
**Al ciego** solo pasa lo que dé z > 1 y ROI > 0 en las dos primeras. **Aprueba** con ROI > 0 y z ≥ 2,4 en ciego, n ≥ 100, mayoría de temporadas positivas y además: umbrales vecinos, sin las 3 mejores categorías, línea medio gol / media carrera peor o cuota −3 %, y ≥ 500 repartos al azar.

## A. Memoria (misma fórmula que `ncaab_memoria`, z = goles o carreras − línea de cierre, recortado; días anteriores)
Vida media 365 días, 730 o sin olvido; K 10 o 40; Menos en el 10 % más bajo y Más en el 10 % más alto de la fase anterior.
- MLB: estadio; estadio en la temporada (humidor, vallas, mudanzas); estadio + techo abierto/cerrado; estadio + mes; estadio + día/noche; estadio con < 82 partidos en la base (sedes nuevas, provisionales y neutrales); abridor local; abridor visitante; suma de los dos abridores; árbitro de home; local en la temporada; visitante en la temporada; día y hora local.
- NHL: pista; pista en la temporada; pista + mes (hielo); portero local; portero visitante; suma de porteros; juez de línea (media de los dos); local y visitante en la temporada; día de la semana.
## B. Reglas fijas (dirección anotada; se prueban los dos lados)
MLB: abridor debutante (0 aperturas previas en la base, desde 2012) y con ≤ 3 → rival / Más; «opener» (lanzó ≤ 35 envíos en su última aparición) → Menos; árbitro de home debutante (< 10 y < 30 partidos previos); techo retráctil abierto / cerrado; eliminatorias → Menos; primeros 41 partidos en un estadio nuevo; resaca de Coors (primer partido fuera tras jugar en Denver: Colorado y su rival) → Menos y rival; estadio provisional o neutral.
NHL: portero debutante (0, ≤ 3 y ≤ 10 titularidades previas, desde 2009) → rival / Más; tercer portero (< 10 % de las 40 titularidades previas del equipo) → rival / Más; árbitro principal debutante (< 20 partidos) → Más/Menos; aire libre y sedes neutrales (lista a mano) → Menos/Más.
Primavera MLB: Más/Menos en conjunto, por liga (Cactus/Grapefruit), antes y después del 10 de marzo, línea alta (≥ mediana previa), estadio (memoria), equipo (memoria), local, no favorito; viento oficial y previsto (≥ 10 y ≥ 15 mph; hacia fuera → Más, hacia dentro → Menos) y temperatura (≥ 80 °F, < 65 °F) cuando se baje.
Pretemporada NHL: Más/Menos, local, visitante, no favorito, sede neutral, memoria de equipo, línea ≥ 6.
## C. Solo descriptivo (no puede aprobar: regla ya desaparecida o muestra corta)
Partidos MLB de 7 entradas (2020-21); corredor fantasma; bolas y strikes automáticos en 2026 por mes; sedes Praga, Tokio, Londres, Seúl, México, Field of Dreams, Rickwood.
## D. Hockey fuera de la NHL, local descansado contra visitante que jugó ayer
El examen en papel de mayo de 2027 no se abre ni se toca. Aquí solo se mide cuánto descuenta el precio: regresión logística de la victoria sobre logit(precio) y ventaja de descanso, encogida con el mismo efecto en la NHL (2007-26), para estimar el tamaño creíble de la ventaja.

## Anexo 1 (escrito antes de ver el tiempo de la primavera y las series de Kalshi)
Visto ya: MLB regular y NHL no dan nada. En primavera el Menos gana algo (todo +3,5 / +2,1 %; pasan ENTRENO+ELEGIR «Arizona → Menos» y «línea alta → Menos», y en ciego dan +5,3 % con z 0,84 y 0,86: **no aprueban**).
- **Tiempo en primavera** (18 variantes, fases de siempre): viento oficial hacia fuera ≥ 10 y ≥ 15 → Más; hacia dentro ≥ 10 y ≥ 15 → Menos; viento previsto (Open-Meteo, dirección por el azimut del campo) lo mismo desde 2022 y, antes, ERA5; temperatura ≥ 80 °F → Más, < 65 °F → Menos; viento ≥ 10 en cualquier dirección → Menos; y el lado contrario de cada una como control. Partidos con lanzador probable desconocido → Más / Menos.
- **Corea y Japón, total de carreras en Kalshi**, si existe la serie: SOLO las reglas ya fijadas en `mercados_nicho` (18/12): Más con ≥ 30 °C en estadio abierto o ≥ 6 m/s en Koshien, Jingu, Sajik o ZOZO; Menos con < 12 °C. Compra al «ask» de la última vela que acaba antes del inicio, con comisión. Como la regla viene fijada, todo es examen: aprueba con n ≥ 100, ROI > 0 y z ≥ 2,4.
- **Primavera 2026 en Kalshi**, si existe el total: confirmación única de «Arizona → Menos» y «línea alta → Menos».

## Anexo 2 (escrito antes de bajar el dato): NHL, local que no jugó ayer contra visitante que jugó ayer → gana el local
El apartado D (medido con lo que ya había) da un hallazgo no buscado: en la NHL el precio descuenta bien ese cansancio hasta 2019 (+0,03 y +0,07), pero en 2020-26 se queda corto (+0,219 ± 0,080, unos 5 puntos), el mismo signo que fuera de la NHL. Como sale de mirar, **no vale como prueba**. Falta en la base el ganador de nov-2022 a feb-2024: se baja de ESPN (Bet365 si está) y se usa como **confirmación única, un solo intento**.
- Regla fija: temporada regular y eliminatorias, el visitante jugó el día anterior y el local no → local en la línea de dinero (con prórroga), cuota de cierre real.
- Confirma si en esos partidos (unos 300) el ROI es > 0 y el visitante cansado gana menos de lo que dice el precio; con esa muestra no se puede exigir z 2,4. Si confirma, queda como pista en papel con examen a futuro; nunca aprobado, porque ENTRENO (2007-13) no gana.
- Se dará también, sin valor de prueba: con portero suplente visitante, y la cuota un 3 % peor.
- Nota (antes de ver ningún resultado; la 1.ª pasada dio 0 casos): en ESPN la «moneyLine» de Bet365 y otras casas europeas en la NHL de 2022-24 es el 1X2 de 60 minutos (probabilidades que suman < 1). Se usa la primera casa de la lista cuyo ganador es de dos vías (suma entre 1 y 1,10): ESPN BET, DraftKings o Caesars.

## Anexo 3 (escrito tras ver el Anexo 1 en ENTRENO y ELEGIR, con el CIEGO 2024-25 del viento sin abrir)
En primavera el viento hacia dentro ≥ 10 → Menos da +32 % (n 58) en ENTRENO, pero en ELEGIR solo hay 18 partidos, y a la mayoría de parques les falta el azimut, así que el viento previsto quedó en 189 partidos. Reparación sin mirar resultados: la orientación de cada parque se deduce de la etiqueta oficial y la dirección medida (como en `mlb_fisico`). Se prueban 8 variantes y ninguna más: componente prevista hacia fuera → Más y hacia dentro → Menos con umbral 6 y 10 mph (4); las dos juntas con 6 y 10 (2); etiqueta oficial, las dos juntas, con 8 y 10 mph (2). Mismo filtro: solo se abre el ciego de lo que gane con z > 1 en las dos fases.

## Anexo 4 (escrito antes de bajar lo que falta): confirmación con partidos nuevos
«Previsto, los dos lados ≥ 6 mph» pasa ENTRENO (+21,1 %, z 2,64) y ELEGIR (+33,5 %, z 2,91), y en ciego da +6,8 % (n 85, z 0,67): **no aprueba**. Pero la descarga del tiempo se cortó por el tope y faltan parques-temporada enteros. Se baja el resto y la MISMA regla (≥ 6 mph de componente: hacia fuera → Más, hacia dentro → Menos) se mide una sola vez en los partidos que no tenían viento. Confirma con ROI > 0 y z > 1,65; aprobar exige además que el ciego 2024-25 completo dé n ≥ 100 y z ≥ 2,4. Después, solo robustez: umbrales 4, 5, 7, 8, 10; sin los 3 mejores parques; media carrera peor; 1.000 repartos al azar del viento dentro de cada parque.

## Veredicto (26/12/2026): no aprueba nada; una pista muy fuerte
- 363 variantes (MLB 166, NHL 122, pretemporadas 48, tiempo 17, viento 8, Japón 2) más dos confirmaciones únicas.
- NHL local fresco contra visitante cansado: la confirmación sale −0,4 % (n 295). Cerrado.
- Primavera, viento a los dos lados: la confirmación con partidos nuevos sale +1,8 % (n 113, z 0,20). No confirma: el lado «hacia fuera → Más» no vale nada (+2,7 %).
- **Primavera, viento hacia dentro ≥ 6 mph → Menos**: ENTRENO +39,9 % (n 70, z 4,03), ELEGIR +31,0 % (n 34, z 2,07), CIEGO 2024-25 +25,2 % (n 38, z 1,69); partidos nuevos +34,2 % (n 40, z 2,51). No aprueba: el ciego se queda en 38 partidos y z 1,69, y separar los dos lados se decidió como lectura después de fallar la conjunta (aunque era una de las 8 variantes escritas y pasó sola).
- **Regla congelada para febrero-marzo de 2027:** partido de entrenamiento de la MLB en un parque de `orientaciones_primavera.json`; componente = velocidad prevista (Open-Meteo, 10 m, mph, hora más cercana al inicio) × cos(dirección + 180° − grados_hacia_centro); si ≤ −6 → Menos en «Total de carreras», línea principal, cuota ≥ 1,80. Nulo si no se juegan 9 entradas de visitante. Examen único al acabar la primavera; nada de tocar el umbral.
- Corea: la descarga de Kalshi sigue en marcha; se abre con `python3 asia.py <dir> <KBO> <NPB>` y no cambia la regla. Japón solo: +3,0 % (n 32).

## Comprobación aparte (26/12/2026, `replica_primavera.py`)
- **Etiqueta oficial del estadio** (no usa previsión ni orientación deducida): hacia dentro ≥ 5 mph → Menos +17,5 % (n 194, z 2,62), las seis primaveras en positivo; ≥ 8 +24,9 % (n 97, z 2,71). En 2024-25: +15,0 % (n 70) y −5,0 % (n 24).
- **Escalonado:** carreras − línea va de −2,0 (dentro 6-10 mph) y −1,2 (dentro > 10) a +1,7 (fuera 6-10) y +1,3 (fuera > 10).
- Dudas: en 61 de 142 partidos la etiqueta oficial dice lo contrario que la previsión (y aun así ganan +22,5 %); casi todo sale de Florida (+37,1 %, n 109) frente a Arizona (+15,9 %, n 25); 2025 es flojo con las dos medidas.

### Prueba en años no usados (26/12, `primavera_fisica.py`)
Kalshi no tuvo totales de primavera en 2026 (solo ganador), así que no hay prueba de precio nueva. Efecto en carreras dentro del mismo campo y año, con la etiqueta oficial ≥ 5 mph en contra: **2015-19 −0,86 ± 0,30** (n 398), 2020-25 −1,26 ± 0,30, 2026 −0,67 ± 0,64 (n 110).
El efecto existe, pero en los años limpios es más o menos la mitad que en los de la regla (previsto ≥ 6: −1,89). Lo esperable es bastante menos que +33,8 %. **Sigue en papel en 2027.**

## Nota 30/12/2026 (ver `primavera_campos/PROTOCOLO.md`)
Rehecho el viento de primavera con la previsión real de la víspera (GFS) y cuatro campos nuevos: +8,1 % (n 159, z 1,08), 2024-25 −6,0 %; campos nuevos −35,6 % (n 15). El +33,8 % de arriba salía de un tiempo casi real que no se tenía al apostar. Sigue en papel; no activar con los números antiguos.
