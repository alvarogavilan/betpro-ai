# La tercera baza del universitario (26/12/2026; escrito antes de ver ningún resultado)
Objetivo: otra causa visible que la línea de total o de hándicap no cuente, aparte del trío de árbitros y de la pista neutral.
## Datos
ncaab.pkl (línea de cierre y de apertura 2007-26), caja de ESPN (triples, tiros libres, faltas, balones), minutos por jugador (2010-26), línea de 2.ª parte de SBR (2007-21). Femenino solo para confirmar.
## Fases y criterio
- ENTRENO ≤ 2015-16 · ELEGIR 2016-17 a 2019-20 · CIEGO 2020-21 a 14/12/2026. (Línea de 2.ª parte, que acaba en 2021: ≤ 2012-13 · 2013-14 a 2016-17 · 2017-18 a 2020-21.)
- Umbrales por percentil: se fijan en ENTRENO y se usan en ELEGIR; para el ciego, los de ENTRENO + ELEGIR juntos.
- Al ciego solo pasa lo que gane con z > 1 en las DOS primeras. Se abre una vez. Aprueba con ROI > 0, z ≥ 2,4, n ≥ 100 y mayoría de temporadas en positivo, y si aguanta umbrales vecinos, quitar las mejores categorías, un punto peor de línea y ≥ 500 repartos al azar.
- Precio: cuota de cierre real si existe (2017 en adelante, ESPN), si no 1,909 supuesto. Todo rasgo usa solo días anteriores.
- La mitad que se apuesta se decide aquí; donde no hay dirección clara se prueban las dos y cuentan como dos variantes.
## Familias
1. **Balón** (6): el local usa balón Under Armour o Adidas y el visitante es de otra marca (la mayoría, Nike). → local al hándicap · Menos. UA, Adidas, las dos. Marca = proveedor de ropa de la universidad en las conferencias grandes, con años aproximados y anotados de memoria (`marcas.py`): no hay lista pública del balón. Estudio que lo apoya: Paul y Weiss (Syracuse), −1,4 puntos con balón ajeno.
2. **Suerte del rival** (12): el rival no controla los tiros libres del contrario y apenas su acierto en triples. Suerte defensiva = puntos por partido que los rivales han fallado de más en triples y tiros libres. Temporada y últimos 5. → contra el más afortunado al hándicap · suma alta Más · suma baja Menos. Cortes 10 % y 5 %.
3. **Pista medida con el tiro** (12): memoria de (puntos de triple, de tiro libre y de todo el tiro − lo esperado por el acierto previo de cada equipo). Neutral: Menos en el 10 % bajo y Más en el 10 % alto. Pista propia, solo tiro del visitante: local al hándicap y Menos en el 10 % bajo.
4. **Dependencia del triple** (5): los dos equipos en el 20 % que más tira de tres → Menos en neutral · en neutral con aforo ≥ 15.000 · con 2 o más días seguidos. En contra del equipo más dependiente (diferencia en el 20 % alto) en neutral · en neutral grande.
5. **Primera vez en el pabellón** (6): visitante que no ha jugado allí en 5 temporadas, partido de conferencia → local, Menos. Neutral: uno jugó allí en los últimos 4 días y el otro no → a favor, en contra. Ninguno ha jugado nunca allí → Menos, Más.
6. **Pabellón de casa que no es el suyo** (5): el local juega en otra pista (no la habitual) → en contra, Menos, Más. Primera temporada en pabellón nuevo → en contra, Menos.
7. **Desgaste de marzo** (8): tercer partido de la temporada entre los mismos → Menos, Más; con trío que pita menos que la mediana → Menos; con memoria de pista negativa → Menos. Tercer día seguido (cualquiera de los dos) → Menos, Más; con trío bajo → Menos; con memoria de pista negativa → Menos.
8. **Árbitros, otra cara** (6): cansancio = partidos que el trío ha pitado en los 3 días anteriores, 10 % más alto → Menos, Más; los tres pitaron ayer → Menos, Más; memoria (puntos − línea) del trío en los últimos 10 días, 10 % bajo → Menos; mismo oficial y misma pista en los últimos 10 días con memoria baja → Menos.
9. **Banquillo corto** (4): peso de los 6 que más juegan, media de la temporada. Jugó ayer: los dos cortos (20 % alto de la suma) → Menos, Más; el más corto en contra (diferencia 20 % alta), y a favor.
10. **Calendario académico** (6): 8 al 20 de diciembre con los dos tras ≥ 5 días sin jugar (exámenes) → Menos, Más, contra el favorito. 20 de diciembre al 8 de enero en casa (sin estudiantes) → visitante, local, Menos.
11. **Último partido en casa de la temporada regular** (4): homenaje a los de último año → local, visitante, Menos, Más.
12. **Línea de 2.ª parte en la pista que resta** (2): memoria de pista ≤ 10 % → Menos en la 2.ª parte (neutral · todas).
13. **Memoria corta de la pista** (4): vida media 5 días en neutral → Menos, Más; 20 días en todas → Menos, Más (red, aro, balón o calefacción cambian).
14. **Neutral que no lo es** (2): uno de los dos juega en su estado y el otro no → a favor, en contra.
15. **¿Apostar pronto?** (informativo, no aprueba nada): regla ya aprobada de la pista con la línea de apertura frente al cierre.
Total previsto: 82 variantes. Por azar, con cuota −4,5 %, pasarían al ciego una o dos.

## Ronda 1: resultado de las dos primeras fases (ciego sin abrir)
82 variantes, pasa 1: tercer partido entre los mismos con un trío que pita menos que la mediana → Menos (+6,3 % y +5,1 %). El balón ajeno, la suerte del rival, el cansancio del trío, el homenaje, los exámenes y el banquillo corto no pasan. Informativo: la regla de la pista gana +15,5 % con la línea de apertura y +12,0 % con la de cierre (la línea baja 1,1 puntos de media).
## Ronda 2 (escrita antes de calcularla; mismas fases, mismo criterio, el ciego sigue cerrado)
16. **Memoria del hándicap** (margen + hándicap, que nunca se había probado; sólo totales) (8): local en su pista, visitante fuera, equipo en neutral, equipo en ese mes del año (entrenadores que arrancan bien o mal) → 10 % alto a favor, 10 % bajo en contra. Vida media 730 días, K 20.
17. **Equipo en ese mes, total** (2): memoria (puntos − línea) sumada de los dos en ese mes de años anteriores → Menos, Más.
18. **Plantilla nueva** (6): parte de los minutos del año pasado que sigue en la plantilla (lista del primer partido). Los dos con ≤ 5 partidos jugados: diferencia 20 % alta → a favor del que sigue, en contra; los dos muy nuevos (suma 20 % baja) → Menos, Más; los dos muy hechos (20 % alta) → Menos, Más.
19. **Revancha de esta temporada** (6): partido previo entre los mismos en los últimos 14 días → Menos, Más; resultado del previo frente a la línea: total 10 % bajo → Menos, 10 % alto → Más; hándicap: a favor del que mejor lo hizo (20 % extremo), en contra.
20. **Turno en el pabellón neutral** (4): primer partido del día allí → Menos, Más; cuarto o posterior → Menos, Más.
21. **Mujeres** (12; ENTRENO 2021-22 y 2022-23 hasta 1/1/2023 · ELEGIR hasta el final de 2022-23 · CIEGO 2023-24 en adelante): neutral → Menos, Más; dos o más días seguidos → Menos, Más; tercer partido → Menos; memoria MASCULINA de esa misma pista (todas) 20 % baja → Menos, 20 % alta → Más; memoria femenina de la pista (todas) 20 % baja → Menos, alta → Más; favorito ≥ 20 → a favor, en contra; memoria del hándicap del local 20 % alta → local.
Al terminar la ronda 2 se abre el ciego, una vez, solo para lo que haya pasado en cualquiera de las dos. Total 120 variantes.
22. **Apertura frente a cierre en la pista aprobada, también en el ciego** (informativo): se cambia el consejo de hora solo si la apertura gana más que el cierre también después de 2020.

## Ronda 2: resultado de las dos primeras fases (ciego sin abrir)
38 variantes, pasan 0. Lo más parecido a una pista: en mujeres, todo lo de torneo tira a Menos (neutral 54,1 % y 57,6 %; tercer partido 58,7 % y 56,7 %), pero a cuota 1,83 no llega.
## Ronda 3, la última (escrita antes de calcularla; el ciego sigue cerrado)
23. **Todo junto** (4): regresión regularizada de (puntos − línea) sobre tendencia del trío en tiros libres, memoria de la pista neutral (puntos y triples), memoria de 10 días del trío, neutral, días seguidos, tercer partido, revancha ≤ 14 días, uso del triple, línea y hándicap. ENTRENO se evalúa dejando fuera cada temporada; ELEGIR con lo ajustado en ENTRENO; el ciego, con las dos. Menos 10 %, Menos 5 %, Más 10 % y **Menos 10 % quitando los partidos que ya eligen las dos reglas aprobadas** (la única que sería una baza nueva).
24. **Árbitros nuevos** (2): alguno del trío con < 15 partidos en los datos (desde 2014) → Menos, Más.
25. **Árbitro conocido de la casa** (2): partidos del trío con el local menos con el visitante en los 2 últimos años, 10 % alto → local; 10 % bajo → visitante.
26. **El descanso del entrenador** (4; línea de 2.ª parte, fases ≤ 2012-13, 2013-14 a 2016-17, 2017-18 en adelante): memoria del equipo en la 2.ª parte frente a la línea de 2.ª parte (vida media 730, K 20): total 10 % bajo → Menos, alto → Más; hándicap, diferencia 10 % alta → local, baja → visitante.
27. **Recién llegados a la primera división** (2): local o visitante en su primera temporada con datos de casa (desde 2010) → a favor, en contra.
28. **Marzo grande** (2): partidos de postemporada (tipo 3) → Menos, Más.
Total final: 136 variantes. Después se abre el ciego, una sola vez.

## Ronda 3: resultado de las dos primeras fases (ciego sin abrir)
16 variantes, pasan 2: «todo junto → Menos» al 10 % (+2,2 % y +5,0 %) y al 5 % (+3,2 % y +6,2 %). Sin los partidos de las dos reglas aprobadas no pasa (−2,0 % y +1,8 %).
## Apertura del ciego (escrito antes de abrirlo)
Se abre para 3 variantes de 136: tercer partido con trío que pita poco → Menos, y «todo junto» al 10 % y al 5 %. Listón: ROI > 0, z ≥ 2,4, n ≥ 100, mayoría de temporadas positivas.
Las tres llevan dentro al trío de árbitros. Para llamarlas **baza nueva** tienen que ganar también (ROI > 0 y z ≥ 1,65) en los partidos que NO elige ya la regla de árbitros ni la de la pista; si no, son la misma baza con otro nombre. Se mira también apertura frente a cierre en la pista aprobada (punto 22).

## Resultado del ciego (26/12/2026, abierto una vez)
- **Todo junto → Menos 10 %: +5,7 % (n 2.510, z 3,05), 5 de 7 temporadas positivas. Supera el listón**, y fuera de las dos reglas gana +7,2 % (n 1.114, z 2,55).
- Todo junto 5 %: +4,0 % (z 1,46), no llega. Tercer partido con trío bajo: +8,4 % (n 601, z 2,20), no llega a 2,4: papel.
- La pista aprobada gana más con la línea de apertura en las tres fases (ciego +19,8 % frente a +16,8 %, n 188, a cuota supuesta 1,909).
## Intentos de tumbar «todo junto 10 %» (escritos antes de hacerlos)
1. Umbrales vecinos 3, 7, 15 y 20 %. 2. Línea 1 y 2 puntos peor y cuota 3 % peor. 3. Quitar los 3 árbitros y los 3 equipos que más suman. 4. z agrupado por día. 5. 500 repartos al azar del trío entre los partidos del mismo día, reajustando el modelo. 6. Quitar causas una a una: sin trío, sin pista, solo línea y hándicap. 7. Los partidos de fuera de las dos reglas en las tres fases y por qué la regla de árbitros no los elige (falta de historial o puntuación). 8. Conjunto de las tres reglas frente a las dos de ahora: apuestas, rendimiento y días verdes.
**Se cae** si pierde en algún vecino, si con 1 punto peor pierde, si el azar lo iguala más del 1 % de las veces o si sin el trío gana lo mismo. Solo se propone como baza nueva si lo de fuera de las reglas gana en el conjunto de las tres fases; en ENTRENO daba −2,0 % y en ELEGIR +1,8 %, así que se dirá tal cual.

## Veredicto (26/12/2026): NO hay tercera baza
- «Todo junto → Menos 10 %» supera el listón del ciego (+5,7 %, n 2.510, z 3,05; por día 2,87), gana en todos los cortes vecinos y el azar no lo iguala nunca (0 de 500). Pero **es la misma baza de los árbitros**: sin el trío, el ciego pasa a −3,5 %.
- Lo que añade a las dos reglas no está probado: −2,0 % / +1,8 % / +7,2 %; en total +1,7 % (n 3.950, z 1,11).
- **No aguanta un punto peor de línea**: −1,9 % / −0,2 % / +1,2 %, unos −0,4 % en conjunto. Según lo escrito antes («se cae si con 1 punto peor pierde»), se cae.
- Queda en papel: los partidos de «todo junto» que no elige ninguna regla, y tercer partido entre los mismos con trío que pita poco (+6,3 / +5,1 / +8,4 %, z 2,20 en ciego).
- **Mejora de la regla de la pista: apostar con la línea de apertura.** Rinde 3,4 puntos más que al cierre en los mismos partidos (n 761, z 2,55) y gana en las tres fases. Cuota supuesta 1,909 en las dos; falta comprobar que Bet365 abra con la misma línea.
