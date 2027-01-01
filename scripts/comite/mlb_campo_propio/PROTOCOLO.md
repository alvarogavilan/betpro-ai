# MLB: cada campo aprende su propio viento (1/01/2027, escrito ANTES de calcular ninguna ganancia)
Idea: hoy se usa una fórmula igual para todos los campos (viento hacia fuera + calor). Cada estadio tiene gradas, vallas y remolinos distintos. Un modelo aprende, solo con años ANTERIORES, cuántas carreras de más sobre la línea de apertura da en cada campo el viento raro (este y norte) y la temperatura rara.
Datos: los de `../temperatura_rara/ronda3.py` (previsión real de la víspera 2011-19 y 2021, 2024-26; apertura con cuota real; campos abiertos).
Modelo: regresión con freno (carreras − apertura, recortado a ±12) sobre viento raro hacia fuera, temperatura rara, temperatura × viento, y por campo el viento raro este/norte y la temperatura rara. Lo de cada campo se acerca a cero con freno L. Cada temporada se predice con las anteriores.
**Fases.** ELEGIR 2014-17: se escoge L entre 3 valores (fuerte, medio, suave) por el ROI conjunto de los dos lados. CIEGO 2018-19, 2021 y 2024-26: una vez.
Apuesta: 5 % más alto de lo predicho → Más; 5 % más bajo → Menos (cortes de los años de entrenamiento). Cuota real de apertura; 1,89 si falta.
**Al ciego** solo si en ELEGIR el conjunto da ROI > 0 con z > 1. **Aprueba** cada lado por separado: n ≥ 150, ROI ≥ 3 %, z por día ≥ 2, y lo que no avisan ya el calor y el vuelo con ROI > 0 y n ≥ 100. Si el modelo no mejora al índice actual en los mismos años, no se cambia nada.

## Resultado (1/01/2027) y pruebas para tumbarlo, escritas antes de calcularlas
ELEGIR: freno medio (L 1000), +8,1 % (z 2,14). CIEGO: **Más +3,0 % (z 0,75) no aprueba** y lo que añade a lo activo pierde (−1,1 %). **Menos +9,9 % (n 521, z 2,47) cumple el listón**; el índice de siempre da +7,7 % en los mismos años.
Aviso: el índice bajo (F2) ya se había mirado en 2021-26 (+9,0 %), así que este ciego no es limpio. Por eso «Menos» solo pasa a dinero si aguanta TODO:
1. Total 2014-26 con z por día ≥ 2,5. 2. Solo cuota de apertura real: ROI ≥ 3 %. 3. Media carrera peor: ROI > 0. 4. Sin los 5 mejores días ni el mejor campo: ROI ≥ 3 %. 5. Lo normal de cada campo calculado solo con años anteriores (como en directo): ROI ≥ 3 % y z ≥ 1,65. 6. Azar: barajar el tiempo entre partidos del mismo campo y mes, 300 veces, reentrenando: lo supera ≤ 2,5 %. 7. A la línea de cierre: ROI > −2 % (si no, depende de llegar pronto). 8. 2014-19 y 2021-26 en positivo.
Informativo: por mes, por campo, cuánto es frío y cuánto viento, línea 1 y 2 carreras mejor.

## Veredicto de «Menos»: NO pasa a dinero. Papel
Aguanta 7 de 8: total +8,4 % (n 847, z 2,68), cuota real +7,7 %, sin mejores días y campo +4,7 %, normales de años anteriores +7,1 % (z 2,57), azar 0 de 300, cierre +2,4 %, dos épocas en verde. **Falla la 3: media carrera peor, −2,7 %.** Gana solo si se juntan frío y viento en contra (sin frío +1,9 %; sin viento −1,4 %).
**Congelado para 2027:** modelo L 1000 entrenado con 2011-26 y, aparte, la regla simple viento raro ≤ −3 mph, temperatura rara ≤ −3 °F e índice ≤ −29,7 → Menos. Examen al acabar la temporada, con la apertura de ESPN y el GFS de la víspera.

## Segundo modelo: todo sumado (escrito antes de calcular)
Al modelo del tiempo se le añaden, siempre con días anteriores: memoria del árbitro de home, del estadio en la temporada y de los dos equipos (media encogida de carreras − apertura, K 40, 365 días), y cuánto se sale la apertura de lo esperable por las últimas 10 líneas de los dos equipos y el estadio. Mismas fases, mismo L 1000, freno 50 en lo nuevo, mismos cortes del 5 % y mismo listón. Un solo intento. Solo interesa si gana al modelo del tiempo en ELEGIR.
**Resultado del segundo modelo:** ELEGIR +4,8 % (z 1,27) frente a +8,1 % del tiempo solo. Cerrado sin abrir el ciego.
