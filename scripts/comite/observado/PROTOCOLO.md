# Tiempo observado antes del partido contra la previsión de la víspera (31/12/2026, escrito antes de calcular)
**Causa.** La casa pone la línea con la previsión. Si a una hora del partido el aeropuerto mide otra cosa, quizá la línea no se ha movido. También puede pasar lo contrario: que la casa mire el mismo METAR. Eso es lo que se examina.
**Observación.** NOAA GHCNh (S3 `noaa-ghcnh-pds`, sustituye a ISD, que se corta el 28/08/2025). Última lectura con hora ≤ inicio − 45 min y ≥ inicio − 150 min. Estación más cercana con datos en ≥ 70 % de los partidos de ese campo y año, a < 25 km; si no, fuera el partido.
**Previsión.** La de la víspera, real: GEFS 00 UTC (hasta 2019) y GFS 12 UTC (desde 2021), a la hora del partido.
**Sorpresa** = (observado − previsto) − lo que esa diferencia vale de costumbre en ese campo y franja (día/noche). La costumbre sale solo de partidos ANTERIORES del mismo modelo, encogida hacia la media general con peso 10. Se exigen ≥ 10 partidos anteriores en el campo (en el universitario, ≥ 5).
**Variantes: 2 por deporte, 8 en total.** Corte = percentil 90 de |sorpresa| en ENTRENO, por deporte, y no se toca. Se juegan los dos lados juntos a la ÚLTIMA línea previa, con su cuota real (si falta: 1,87 béisbol, 1,909 americano).
 - Viento, béisbol (hacia fuera con la orientación del campo): ≥ +c → Más; ≤ −c → Menos. Americano (módulo): ≥ +c → Menos; ≤ −c → Más.
 - Temperatura (°F): ≥ +c → Más; ≤ −c → Menos, en los cuatro.
**Fases.** MLB (abiertos, 9 entradas, temporada regular): ENTRENO 2011-17, ELEGIR 2018-19 y 2021-24, CIEGO 2025-26. NFL y NCAAF (aire libre): ENTRENO 2007-14, ELEGIR 2015-19 y 2021-24, CIEGO 2025-26. Universitario: solo hay 2024-26: 2024 hace de ENTRENO y ELEGIR, CIEGO 2025-26.
Pasa al ciego lo que dé z > 1 en las dos primeras fases. El ciego de lo que no pase NO se mira. Aprueba con ROI ≥ 3 %, z por día ≥ 2, n ≥ 100, y después: cortes P85 y P95, cuota 3 % peor, media unidad peor, sin los 3 mejores días y campos, 1.000 repartos al azar dentro de campo y mes.
**Placebo:** la misma cuenta con la lectura del mismo aeropuerto 24 h antes.
**Diagnóstico (entreno y elegir):** corr. de la sorpresa con (tanteo − última línea) y con (última línea − apertura). Si la línea ya se mueve con la sorpresa, la idea está muerta por el mercado y no por la física.

## Segunda parte: ¿la observación confirma o anula los avisos activos?
Rareza observada = rareza prevista + sorpresa. Reglas, con sus cortes de siempre: vuelo MLB (índice ≥ corte → Más, apertura); calor MLB (≥ 14,1 °F → Más, apertura); contra (universitario, ≤ −10 mph → Menos, apertura); frío raro universitario (≤ −7,8 °C → Menos, apertura); viento NFL (≥ 10 mph previsto → Menos, última línea; con un solo día de previsión donde no haya dos).
Tres grupos: **confirmado** (rareza observada ≥ corte), **a medias** (entre la mitad y el corte), **desmentido** (< la mitad del corte).
Sirve para ANULAR si los desmentidos pierden (ROI < 0), n ≥ 60 y la diferencia con el resto tiene z ≥ 2. Sirve para CONFIRMAR (subir importe) si confirmado − resto tiene z ≥ 2 y ROI > el de la regla. Se da también a la última línea, porque la observación llega cuando la apertura ya no está. Reglas ya miradas: esto no las vuelve a probar, solo parte sus casos. Sin fases; se da por época. Placebo: partir con la lectura de 24 h antes.

## Ampliación, escrita antes de mirarla (01/01/2027)
En la segunda parte el frío raro universitario solo tenía 61 avisos porque la lista venía de los campos con orientación conocida, y el frío no la necesita. Se repite esa fila, igual, con todos los partidos universitarios (`trara/uni_x.pkl`, 179 avisos). Mismos grupos, mismo listón y mismo placebo. Nada más se toca.

# Resultado (01/01/2027): ninguna aprueba; el CIEGO no se ha abierto
- **Primera parte, 0 de 8.** Ninguna da z > 1 en las dos primeras fases. La sorpresa no predice el tanteo frente a la última línea en ningún deporte (z entre −1,15 y +1,92). La previsión de la víspera sí, incluso contra la última línea (MLB z +3,5; NFL −4,5; NCAAF −3,4; universitario +3,8).
- En la MLB el observado del aeropuerto describe el viento oficial del campo igual que la previsión (0,57 y 0,56): no añade información. En temperatura, la línea se mueve con la sorpresa (z +5,7), aunque poco.
- **Segunda parte: no sirve para anular ni para confirmar.** Ninguna diferencia llega a z 2. Vuelo desmentido +3,2 % (n 237): no pierde. Calor confirmado +10,1 % (n 397), diferencia z 1,60; desmentido −13,6 % con 52 casos. Contra y viento NFL: los desmentidos ganan igual o más. Frío raro ampliado: diferencia z 0,98 y el placebo parte igual.
- **El placebo no es neutro**: «ayer − previsto hoy» lleva dentro la previsión con el signo cambiado, y por eso sale negativo. Solo vale para comparar.
- **De paso:** viento NFL (previsto ≥ 10 mph → Menos, última línea) con el GFS original de la víspera en 2021-26, una sola previsión: +18,4 % a 1,87 (n 372, z por día 4,1); a cuota de nflverse +21,8 %, con 2024 en cero y las otras cinco en verde. En 2006-19 repite el +2,1 % (n 747) ya conocido.
