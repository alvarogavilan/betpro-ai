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
