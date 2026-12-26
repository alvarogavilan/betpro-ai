# Baloncesto en directo: datos que aparecen durante el partido (26/12/2026, escrito antes de mirar resultados)
Ya probado y no se repite: 2.ª parte según los puntos de la 1.ª (directo_mundial), trío de árbitros al descanso (arbitros_mas), remontadas, parciales, faltas de la estrella y modelo de ganador en la NBA (nba_fondo).
**Lo nuevo:** separar CÓMO se han hecho los puntos (ritmo, tiro, triples, tiros libres, faltas) del marcador. El marcador lo ve todo el mundo; lo otro, casi nadie.

## Datos
- Jugada a jugada de ESPN (sportsdataverse, público) → tabla por minuto y equipo: tiros, triples, tiros libres, rebotes de ataque, pérdidas, faltas, puntos y faltas de los titulares.
- **Estudio 1 (descanso):** línea de la 2.ª parte de SBR (total y hándicap), universitario 2007-21 y NBA 2007-23. Se liquida con prórroga. Cuota supuesta 1,909 (−110).
- **Estudio 2 (precio real en directo):** Kalshi NBA (compra y venta por minuto, 2025-26) y universitario masculino en directo (Kalshi o compras reales de Polymarket). Coste: se compra al ask 60 s después de la jugada + comisión.

## Variables al descanso (solo con lo ocurrido hasta el descanso y partidos de días anteriores)
Posesiones = tiros − reb. ataque + pérdidas + 0,44 × tiros libres. Porcentajes «normales» = media de la liga en los 60 días anteriores (o la temporada anterior al empezar).
- ritmo: posesiones de la 1.ª parte − las esperadas (regresión con el total previo, ajustada en ENTRENO).
- suerte3: 3 × (triples metidos − intentados × % normal). suerte2: lo mismo con tiros de 2. suerteTL: tiros libres. suerte = suma de las tres.
- intentos de triple, reb. ataque, pérdidas y faltas de la 1.ª parte.
- faltas de titulares: nº de titulares con ≥ 2 (universitario) o ≥ 3 (NBA) faltas.
- marcador: diferencia al descanso. Hándicap y total previos. Pista neutral.
## Reglas del estudio 1 (la dirección la fija la causa, no el resultado)
Total de la 2.ª parte:
 T1 ritmo alto y suerte negativa → Más; ritmo bajo y suerte positiva → Menos. T2 suerte3 muy baja → Más; muy alta → Menos. T3 suerte total muy baja → Más; muy alta → Menos.
 T4 ritmo muy alto → Más; muy bajo → Menos. T5 muchas faltas → Más; pocas → Menos. T6 titulares con faltas (los dos equipos, ≥ 3 en total) → Más. T7 igualado al descanso (≤ 5) con favorito corto (≤ 5) → Más; ≥ 20 de diferencia → Menos.
 T8 pista neutral y suerte negativa de los dos → Menos (mala visibilidad de la pista que sigue).
 T9 modelo con todas (regresión regularizada de puntos − línea): 5 % y 10 % de cada extremo.
Hándicap de la 2.ª parte:
 H1 diferencia de suerte3 muy a favor de un equipo → contra ese equipo. H2 lo mismo con la suerte total. H3 favorito ≥ 8 que pierde o empata al descanso y con suerte3 en contra → favorito. H4 diferencia de titulares con faltas ≥ 2 → contra el equipo cargado.
 H5 muchas más faltas pitadas a un equipo (diferencia extrema) → a favor de ese equipo (se compensa). H6 modelo con todas: 5 % y 10 %.
En T1-T5, H1, H2 y H5 se prueban dos cortes: el 10 % y el 5 % más extremo de cada lado, fijados en ENTRENO.
## Fases
- Universitario: ENTRENO ≤ 2014-15; ELEGIR 2015-16 a 2017-18; CIEGO 2018-19 a 2020-21. NBA: ENTRENO ≤ 2014-15; ELEGIR 2015-16 a 2018-19; CIEGO 2019-20 a 2022-23.
- Los modelos se ajustan en ENTRENO; en ENTRENO se mide por validación cruzada por temporadas.
- Al ciego solo lo que gane con z > 1 en las dos primeras fases. Aprueba con ROI > 0, z ≥ 2,4, n ≥ 100 y mayoría de temporadas positivas; después, umbrales vecinos, línea un punto peor, sin la mejor temporada y 500 repartos al azar.

## Resultado del estudio 1 (26/12/2026)
76 variantes; 12 pasan entreno y elegir (por azar ~2) y se abrió el ciego una vez. Lo mejor: modelo del total universitario, Menos 10 % +8,0 % (n 720, z 2,29) y Más 10 % +4,1 % (n 1.734, z 1,80). Ninguna llega a z 2,4 por separado: **no aprueba sola**. En la NBA nada se confirma (+1,5 %).
La causa sale clara: lo que pesa es el RITMO (posesiones), no los triples ni las faltas.
## Estudio 2: confirmación con precio real (escrito antes de tener los datos)
Kalshi universitario masculino, total del partido, nov-2025 a dic-2026, compra y venta por minuto (descarga nueva). Nadie ha mirado estos precios en directo en el repositorio. Es el segundo ciego, independiente.
- Momento: última jugada de la 1.ª parte (hora real de ESPN) + 60 s. Línea de la 2.ª parte = total mediano que dan los precios medios de Kalshi − puntos ya hechos.
- Se compra el mercado con precio medio más cercano a 0,50, al ask (Más) o a 1 − bid (Menos), con horquilla ≤ 5 céntimos, + comisión 0,07·p·(1−p). Una apuesta por partido.
- **R1 (principal):** el mismo modelo, reajustado con todo SBR 2008-21, y los mismos cortes (10 % de cada lado). El ritmo esperado se calcula con los partidos con línea de los 365 días anteriores (la línea sube y baja con los años).
- **R2:** modelo mejorado elegido solo con SBR (validación por temporadas).
- **Confirma** si ROI > 0 con z ≥ 1,96 en R1 o R2, con las dos temporadas en positivo y n ≥ 100. **Aprueba** si además la regla juntada (Más y Menos) tiene z ≥ 2,4 en el ciego de SBR.
- Después, solo informativo: a 0, 2 y 5 minutos; +2 y +4 puntos de margen; mujeres con la misma fórmula.
**Congelado (26/12, antes de tener precios de Kalshi).** Validación por temporadas en SBR (33.887 partidos): R1 +8,9 % en el 10 %+10 % (z 7,8; las 12 temporadas ganan). El marcador solo no gana (−0,8 %): la línea del descanso es casi una fórmula (7,8 + 0,136 × puntos 1.ª + 0,415 × total previo; se aparta 0,9 puntos) y no mira el ritmo ni la puntería.
- **R1** = regresión con F1 (comun2h.py); **R2** = «B equipos» (F1 + tendencias de los dos equipos), la mejor al 10 % en SBR. Cortes: percentiles 10 y 90 de la validación en SBR.
- Las dos se ajustan con todo SBR 2009-21 y no se tocan. Si las dos coinciden en casi todo, manda R1.
## Estudio 3: otros momentos del universitario con precio real de Kalshi (escrito antes de mirar)
Fases: ENTRENO nov-2025 a ene-2026, ELEGIR feb a abr-2026, CIEGO nov y dic-2026. Mismo precio real (60-120 s después, ask + comisión, horquilla ≤ 5 céntimos, línea más cercana a 0,50).
 V1 modelo (mismas variables + línea viva) en los minutos 8, 12, 16, 24, 28 y 32, ajustado en ENTRENO (validación cruzada por meses): 10 % de cada lado. V2 el mismo R1 aplicado al total de la 1.ª parte en el minuto 8 y 10.
 V3 a 4, 3, 2 y 1 min del final con 4-10 de diferencia → Más (faltas). V4 a 2 y 1 min con 0-3 → Más (prórroga). V5 a 8 y 4 min con ≥ 18 → Menos. V6 algún equipo con ≥ 7 faltas en el minuto 10 de cada parte → Más; los dos con ≤ 2 → Menos.
 V7 hándicap al descanso: favorito ≥ 8 que no gana por los triples del rival → favorito. V8 modelo de hándicap al descanso (H6 de SBR).
### Resultado del estudio 2 (26/12): NO confirma. R1 +0,5 % (n 876, z 0,16; 2025-26 +2,5 %, 2026-27 −1,4 %), R2 −3,5 % (n 825). Comprar sin elegir pierde un 6,1 %: el modelo mejora la elección, pero solo da para pagar el coste. No se retoca.
### Resultado del estudio 3 (26/12): 30 variantes, 0 pasan las dos primeras fases; el ciego no se abre. V2 (1.ª parte) no se puede probar: hasta nov-2026 no hay horquilla jugable.
Mujeres (informativo, misma fórmula sin tocar): R1 +6,9 % (n 112, z 0,76). Muy poca muestra.
## Veredicto: nada aprueba con precio real. En papel: anotar la línea de 2.ª parte de Bet365 al descanso y compararla con la fórmula R1.

# Anexo: el modelo del descanso junto a las dos reglas activas (26/12/2026, escrito y subido ANTES de calcular)
Se une R1 (sin tocar sus variables) con la regla de árbitros (coeficientes y corte de ncaab_arbitros; predicción por validación cruzada antes del 16/12/2018, como allí) y con la pista neutral (memoria con vida media 730 días y K 10, corte −3,19). Total de la 2.ª parte, línea del descanso.
En SBR el modelo se ajusta solo con ENTRENO (≤ 2014-15; dentro de él, validación por temporadas) y sus percentiles también salen de ahí. En Kalshi se usa R1 congelado y sus percentiles de SBR.
**11 variantes, ni una más:**
 A1 trío bajo + modelo en el 20 % más bajo → Menos. A2 trío alto (el 10 % que más pita, el espejo de la regla) + modelo en el 20 % más alto → Más. A3 trío bajo + modelo < 0 puntos → Menos. A4 trío alto + modelo > 0 → Más.
 B1 pista neutral con memoria ≤ −3,19 + modelo < 0 → Menos. B2 la misma pista sola, apostada al descanso → Menos.
 C1 trío bajo solo, al descanso → Menos.
 D1/D2 modelo ≥ 2 puntos por debajo / por encima de la línea → Menos / Más. D3/D4 lo mismo con ≥ 3 puntos.
**Fases:** ENTRENO ≤ 2014-15; ELEGIR 2015-16 a 2017-18; CIEGO 2018-19 a 2020-21. **Aviso honesto:** el ciego de SBR ya se abrió para R1, y la pista se eligió con datos hasta 2020; por eso aquí el ciego de SBR solo filtra y el examen de verdad es Kalshi (aunque R1 también se miró allí).
**Pasa a Kalshi** lo que tenga z > 1 en ENTRENO y en ELEGIR y ROI > 0 en el CIEGO. **Aprueba** con ROI > 0 a precio real, z ≥ 2,4, n ≥ 100 y las dos temporadas positivas. Con ROI > 0 pero n < 100 queda como mucho en papel.
Informativo, sin elegir nada: acierto de R1 y de lo que pase contra la línea media viva con 0 a 3 puntos de ventaja, para saber qué línea y cuota harían falta en Bet365; y femenino con R1 y las variantes D. WNBA no: no tengo su jugada a jugada.
### Resultado del anexo (26/12): A2 cumple el criterio escrito, por poco
Pasan a Kalshi 7 de 11. **A2 (trío que pita mucho + modelo en el 20 % alto → Más de la 2.ª parte): SBR +15,2 / +10,7 / +7,4 %; Kalshi +18,3 % (n 169, z 2,57), las dos temporadas positivas.** El resto no llega: A1 −3,9 %, A3 +0,6 %, A4 +4,3 % (z 1,15), D1 +4,9 % (n 95), D2 +4,2 % (z 0,85), D4 +28,8 % pero n 62.
Robustez (robustez_a2.py): todos los cortes vecinos ganan en SBR y en Kalshi; barajando los tríos igualan el 1,4 % de los repartos. En contra: fueron 7 reglas a Kalshi, R1 ya se había mirado allí, la gemela A1 falla y con la línea 1 punto peor baja a +3,3 % (SBR). Aviso solo con permiso; antes, papel con la línea de Bet365.

## Repetición independiente (26/12, `replica.py`)
Modelo hecho de cero con 5 variables (ritmo, puntería, puntos de la 1.ª parte, línea y total previo), ajustado hasta 2014-15. Mismo corte de trío y 20 % alto del modelo.
- Líneas de casas: entreno +14,7 % (160), elegir +15,5 % (100), ciego 2018-21 **+11,9 %** (n 276, z 2,13).
- Precio real de Kalshi 2025-26: **+13,1 %** (n 198, z 2,00) a 1 min; +15,8 / +15,9 / +11,5 % a 3, 5 y 10 min.
- Las dos señales suman por separado contra la línea: casas 1,19 ± 0,13 (modelo) y 0,59 ± 0,10 (trío); Kalshi 0,65 ± 0,15 y 0,65 ± 0,13.
- En contra: contra la línea media a 1,83 queda en +10,5 % (z 1,65) y con un punto peor en +3,5 %. Enero de 2026 fue malo (−22 % en 32).
**Conclusión:** la regla se sostiene con otro código. Aviso construido (`radar-betfair/src/descanso-aviso.mjs`) y activado el 26/12 con permiso del usuario. Mientras, se graba con la línea en directo de DraftKings.
Escalera con el 70 % de la ventaja (ciego + Kalshi, 796 partidos): 4 puntos de margen 69 % (≥ 1,49), 2 puntos 63 % (≥ 1,63), línea 55 % (≥ 1,86).
