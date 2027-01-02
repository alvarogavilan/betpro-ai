# Proyección de verdad por jugador en la NBA contra el precio real (2/01/2027)
Escrito ANTES de calcular ninguna ganancia ni comparar el modelo con el precio. Solo se habían mirado recuentos de precios por mes, cobertura del parte de lesiones y el acierto del modelo sin precios.

## Lo que ya se había visto antes (nba_fondo y disciplina_basket, dic-2026)
580 reglas simples con casi estos mismos precios. Sus ENTRENO (< 1/3/26) y ELEGIR (< 1/7/26) están muy mirados; de la temporada 2026-27 solo se abrieron dos reglas de puntos previas al partido
(titular del que pierde por ≥10 → Menos; proyección simple ≥0,10 → Más). Mi CIEGO (20/11-21/12/2026) está, por tanto, casi sin mirar, pero no es virgen al 100 %.

## Datos
- Cajas de jugador 2009-10 a 21/12/2026 (ESPN, 467.612 jugador-partido), línea y total del partido, 14.647 partes de lesiones con su hora.
- Precio: Kalshi, compra real de cada lado vigente a T−10 min (T = hora prevista; el salto real es ~10 min después), horquilla ≤ 12 ¢ con los dos lados; comisión 0,07·p·(1−p). 162.555 líneas de jugador.
- Polymarket (141.586 líneas, primera compra real de T−35 a T+5, +0,01 y 0,05·p(1−p)): solo para repetir lo que pase en Kalshi.
- Casas de EE. UU. que guarda ESPN (ya en disco desde disciplina_basket, no se baja nada): solo para medir margen y calibración, nunca para aprobar.

## Información usada y hora
Medias y plantilla: partidos anteriores. Ausencias: último parte ≤ T−35 min (Out/Doubtful) o inactivo que ya faltó al partido anterior. Quinteto titular: se publica ~T−30. Todo es anterior a T−10.
Línea y total del partido: cierre (puede incluir los últimos 10 min; si algo aprueba se repite con la apertura).
Fuera: jugador sin ≥5 partidos previos, él mismo Out/Doubtful, partido sin parte reciente, pretemporada, línea de precio < 0,05 o > 0,95 (en la cola de 30+/40+: < 0,02 o > 0,98).

## Modelo (modelo.py), ajustado con 2011-12 a 2024-25, antes del primer precio
1. Minutos: LightGBM con medias de 4/12/45 partidos, minutos de titular y de suplente, quinteto, descanso, partidos perdidos, hándicap, minutos que dejan libres los ausentes (total, por puesto y NUEVOS respecto a lo que ya recoge su media), con/sin cada compañero (encogido K = 6 partidos), faltas.
2. Media de cada estadística: minutos × tasa por minuto encogida a su puesto y rol, corregida por defensa rival por puesto, ritmo, puntos implícitos, con/sin cada compañero (K = 10).
3. Probabilidad de cada línea: binomial negativa con dispersión según el riesgo de minutos + corrección aprendida con temporadas dejadas fuera. Dobles-dobles: modelo propio.
**Mezcla**: logit = a + b·logit(precio medio) + c·logit(modelo), ajustada en ENTRENO por estadística (en ENTRENO se usa cruzada por días pares/impares). Si c ≈ 0, el modelo no sabe nada que no sepa el precio.

## Épocas (40/30/30 % de las líneas, por fecha)
ENTRENO hasta 20/10/2026 · ELEGIR 21/10-19/11/2026 · CIEGO 20/11-21/12/2026.

## Variantes: 60. Kalshi, T−10, una apuesta por jugador, estadística y lado
Ventaja = probabilidad − precio − comisión. Con modelo, la línea de mayor ventaja; «sin modelo», la línea más cercana al 50 % (medio entre 0,28 y 0,72).
- **G1** modelo puro, 6 estadísticas juntas: Más y Menos, ventaja ≥0,05 y ≥0,10 (4)
- **G2** mezcla: Más y Menos, ≥0,01 y ≥0,03 (4)
- **G3** modelo puro ≥0,05 por estadística (puntos, rebotes, asistencias, triples, robos, tapones), Más y Menos (12)
- **N1** suplente que sale de titular (titular hoy, ≤30 % de titular en sus 10 últimos); pts, reb, ast, tpm: modelo ≥0,05 y sin modelo, Más y Menos (4)
- **N2** primer partido sin la estrella (compañero ausente de ≥20 puntos de media, último partido del equipo jugado por él): igual (4)
- **N3** segundo partido sin la estrella: modelo ≥0,05, Más y Menos (2)
- **N4** nuevo en el equipo (≤5 partidos con él y >20 en su carrera; incluye fichajes de verano): igual que N1 (4)
- **N5** líneas bajas: robos ≥1, ≥2; tapones ≥1, ≥2; triples ≥1, ≥2, modelo ≥0,05, Más y Menos (12)
- **N6** cola de puntos: 30 o más, modelo ≥0,03, Más y Menos; 30 o más con precio del Más ≤0,25, sin modelo, Más y Menos; 40 o más, modelo ≥0,03, Más y Menos (6)
- **N7** dobles-dobles: modelo ≥0,05 y sin modelo (todas las líneas 0,05-0,95), Más y Menos (4)
- **N8** titular (≥24 min esperados) en partido con hándicap ≥12 → Menos: puntos y las cuatro estadísticas, modelo ≥0,05 y sin modelo (4)

## Listón
Pasa a CIEGO: n ≥ 100, ROI > 0 y z por día ≥ 1 en ENTRENO y ELEGIR. Aprueba: CIEGO ROI ≥ 3 %, n ≥ 100, z por día ≥ 2 y p de una cola < 0,05/K (K = las que lleguen). Se abre UNA vez.
Un ROI > 15 % se trata primero como error. Lo que apruebe: 1 ¢ peor, precio de T−5, sin los 5 mejores días ni 3 mejores equipos, Polymarket, azar barajado.
## Calibración (informa, no aprueba)
Error cuadrático (Brier) y pérdida logarítmica del modelo, del precio medio y de la mezcla, por estadística, época y nicho. CIEGO incluido, porque no enseña ganancias de ninguna regla, pero se calcula al final.
Con las casas: modelo ajustado solo hasta 2022-23 contra 2023-24 y 2024-25. Ahí las ausencias son las reales (no hay parte), así que le da ventaja al modelo.

# Enmienda 1 (escrita después de ver: 0 de 60 pasan en Kalshi; calibración contra las casas 2023-25; y antes de calcular ninguna ganancia contra las casas)
**Por qué.** En Kalshi el precio acierta algo más que el modelo. Contra las casas de EE. UU. 2023-25 el modelo empata y, cuando discrepa ≥10 puntos a la baja, lo real se va 8 puntos hacia el modelo. Puede ser ventaja de verdad contra
una casa blanda (Bet365 se parece más a eso que a Kalshi) o cuotas guardadas viejas, anteriores a la noticia.
**Estado.** Son 4 variantes de más sobre el máximo de 60 y la hora de esas cuotas no consta: **nada de aquí puede aprobar**. Como mucho, candidato a papel.
- **H1-H4**: apostar cuando modelo × cuota − 1 ≥ 0,05 y ≥ 0,10; Más y Menos. Cada casa por separado (cuota de esa casa, sin elegir la mejor), cuota 1,30-4,00, puntos/rebotes/asistencias/triples/robos/tapones. z por día.
- Épocas: 2023-24 · 2024-25 · y DraftKings oct-2025 a dic-2026 (aquí con ausencias del parte y modelo hasta 2024-25).
- **Pruebas para tumbarlo**, fijadas ahora: (a) en 2026, solo cuotas con hora entre T−35 y T+10; las de hora posterior se miran solo si no están contaminadas por el directo (comparando con el precio medio de Kalshi a T−10 en la misma línea y con el resultado);
  (b) 2023-25 separando jugador «sin novedades» (ningún compañero de ≥15 min recién caído o recién vuelto: |cambio de minutos vacantes| ≤ 15, él jugó el partido anterior, mismo rol) y «con novedades»: si solo gana con novedades, es cuota vieja; (c) acuerdo entre casas: la cuota de una casa contra la media de las demás;
  (d) en 2026, mismo jugador y línea a la vez en DraftKings y Kalshi: quién acierta más y cuántos puntos separan sus precios.

# Enmienda 2 (exploración, tampoco puede aprobar; escrita antes de calcularla)
Usar el precio de Kalshi a T−10 como vara y apostar en la casa blanda cuando su cuota paga de más: probabilidad (medio de Kalshi, o mezcla Kalshi+modelo ajustada en ENTRENO) × cuota DraftKings − 1 ≥ 0 y ≥ 0,03, Más y Menos, misma línea exacta. Por temporada (2025-26 · 2026-27).
Aviso: la hora de la cuota de DraftKings no siempre consta; si se guardó antes que la de Kalshi, parte de la ganancia sería cuota vieja.

# Resultado (2/01/2027): 0 de 60 pasan; no aprueba nada. El CIEGO de ganancias de Kalshi NO se ha abierto (solo la calibración, como estaba escrito)
- Modelo bien calibrado fuera de muestra (30+ puntos: 4,9 % contra 4,6 % real; dobles-dobles 9,9/9,3 %), minutos con error 4,37 contra 5,13 de la media reciente. Aun así Kalshi acierta más: Brier 172,1/160,7/160,9 contra 173,9/162,8/162,6 (ENTRENO/ELEGIR/CIEGO).
- Cuando el modelo discrepa ≥10 puntos de Kalshi, la realidad solo le da 1-3; el coste medio es 3,2 ¢.
- Casas de EE. UU. (Enmienda 1): Menos con modelo × cuota ≥ 1,05: +5,2 % (2023-24, z 8,2) · +2,0 % (2024-25, z 1,9) · +2,2 % (2025-27, n 8.242, z 1,87). No llega al listón (3 %, z 2).
  Los dos primeros años usan las ausencias reales y cuotas sin hora; sin novedades de plantilla +3,8 % (z 3,1).
- Enmienda 2 (Kalshi como vara contra DraftKings): nada sólido.
- Nichos contra las casas: ninguno mal puesto. «Suplente que sale de titular» sí iba corto en Kalshi (+4 a +7 puntos, z 1,2 y 1,6) pero no en las casas (−0,8 y +1,0 puntos).
## Papel, con regla congelada (examen SOLO con partidos desde el 22/12/2026)
- **PP1** Menos de jugador (6 estadísticas), modelo × cuota − 1 ≥ 0,05, cuota 1,30-4,00, última cuota antes del saque. Unas 2.000 al mes. Se examina al acabar la temporada regular (abril 2027): ROI ≥ 3 % y z ≥ 2,24 (dos reglas).
- **PP2** Triples, Más, misma condición. Elegida después de ver 12 cruces: DraftKings 2025-27 +11,1 % (n 699, z 2,75), 2023-25 +2,0 % (z 0,9), Kalshi +11,7 y +11,1 % (z 0,7 y 1,4). Unas 250 al mes; mismo examen.
## Límites y desviaciones
- Línea y total del partido al cierre, no a T−10. Jugadores que no jugaron (743 líneas de 155.798) fuera. Sin volumen disponible a cada precio. PRA y triples-dobles no entran (PRA solo existe en Kalshi desde octubre).
- «Dudas»: 2023-25 sin parte de lesiones. Con traspasos de enero-febrero solo hay una temporada de precios.
- 60 variantes + 4 (Enmienda 1) + 8 (Enmienda 2). Orden: rasgos, modelo (2025 y 2023), precios, evalua previo, extra, casas, casas26, casas_euros, casas_final, cruce, nichos_casa. F.parquet, plantilla y m23 borrados por espacio (se rehacen en 5 min).
