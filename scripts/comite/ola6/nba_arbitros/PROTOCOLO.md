# NBA: árbitros UNO A UNO y con lista (2/01/2027). Escrito y sellado ANTES de calcular ninguna ganancia
**Causa:** en el universitario la ventaja del trío vive en unos pocos árbitros. En la NBA hay ~75, con cientos de partidos cada uno, y el trío se publica a las 9:00 ET del día: se podría apostar antes del partido.
**Ya mirado por otros y no repetido:** suma de tendencias del trío (puntos, TL, faltas), fórmula reajustada B1 (+4,5 % y −3,6 %), debutantes, cansados, trío incompleto, pareja árbitro-equipo. Nadie ha mirado listas ni árbitros sueltos. Antes de sellar solo he mirado: nº de partidos, líneas, nombres (7 duplicados unidos) y que el primero de la lista es el más veterano (jefe).

**Datos:** D.pkl (base.py): 24.842 partidos sin pretemporada, oct-2007 a 14-dic-2026. Cierre: SBR a 1,909 supuesto hasta 2016-17; cuota real de cierre (ESPN) desde 2017-18. 2.ª mitad al descanso: línea real de SBR hasta ene-2023, a 1,909. La 1.ª mitad y el total por equipo NO tienen línea: se deducen con una recta (ajustada en ENTRENO) sobre total y hándicap → solo informan, no pueden aprobar.
**Épocas por temporada (año en que acaba):** ENTRENO 2009-15 (2008 solo llena la memoria) · ELEGIR 2016-20 · CIEGO 2021-27 (hasta 14/12/2026).
**Memoria:** solo partidos de días ANTERIORES. Árbitro elegible: ≥ 60 partidos previos con línea en ese mercado y uno en los últimos 300 días. 
**Lista L(mercado):** los 10 elegibles con más ganancia acumulada (suma de unidades a la cuota) apostando siempre a ese mercado en todos sus partidos anteriores; se rehace cada día. Reciente: lo mismo con cada partido pesando la mitad por cada 365 días. «Seguro»: t ≥ 1,5 de su historial (aciertos ±1, media·√n), sin límite de número. Jefe: primero de la lista oficial; lista de los 5 mejores contando solo partidos como jefe (≥ 40).
**Par:** dos árbitros con ≥ 15 partidos juntos antes y t ≥ 1,5 en ese mercado.

## Variantes (56)
- **A. Total del partido (14).** Menos y Más: lista ≥ 1 árbitro · lista ≥ 2 · lista ≥ 1 y ninguno de la lista contraria · lista reciente ≥ 1 · «seguro» ≥ 1 y ningún «seguro» contrario · jefe · regla del trío B1 (fórmula de basket_pistas/trios.py tal cual; 20 % de predicciones más bajas → Menos, más altas → Más, corte de ENTRENO) Y además ≥ 1 de los 10 árbitros con más ganancia en las apuestas anteriores de la propia regla (copia exacta de la idea universitaria; ahí el mínimo es 300 avisos previos y no 60 partidos).
- **B. Hándicap local/visitante (8).** Local y visitante: lista ≥ 1 · lista ≥ 2 · «seguro» · jefe.
- **C. Hándicap favorito/no favorito (6).** Lista ≥ 1 · ≥ 2 · «seguro». Sin línea 0.
- **D. 2.ª mitad al descanso, línea real (6).** Total Menos y Más: lista ≥ 1 y ≥ 2. Hándicap local y visitante: lista ≥ 2.
- **E. 1.ª mitad, línea deducida (4, informativas).** Menos, Más, local, visitante: lista ≥ 2.
- **F. Total de cada equipo, línea deducida (4, informativas).** Local Menos/Más, visitante Menos/Más: lista ≥ 2.
- **G. Árbitro × tiro libre (4).** Lista TL alta/baja = los 10 elegibles con media más alta/baja de (TL del partido − media de la liga hasta ayer). Equipo «de tiro libre» = media de TL tirados en la temporada (≥ 10 partidos) en el tercio alto de la liga ese día. (1) ≥ 2 altos y los dos equipos en el tercio alto → Más; (2) ≥ 2 bajos y al menos uno en el tercio alto → Menos; (3) ≥ 1 alto, ningún bajo y un solo equipo en el tercio alto → hándicap a su favor; (4) ≥ 1 bajo, ningún alto y un solo equipo alto → hándicap en contra.
- **H. Pares (4).** Algún par → Menos, Más, local, visitante.
- **I. Playoffs (6).** Lista ≥ 1 (la general) solo en eliminatorias: Menos, Más, local, visitante, favorito, no favorito.

## Listón
Pasa a CIEGO: n ≥ 100, ROI > 0 y z por día ≥ 1 en ENTRENO y ELEGIR. El ciego se abre una vez y solo para esas. Aprueba: ROI ≥ 3 %, n ≥ 100, z ≥ 2 y z ≥ Bonferroni (una cola, 5 % entre las que pasan).
Si aprueba, se intenta tumbar: medio punto peor, dos mitades, sin el árbitro que más gana, y tríos barajados entre partidos del mismo mes 300 veces (< 1 %).
**Informativo, solo con datos hasta 2020, para entender el porqué:** (1) ¿se repite la ganancia de cada árbitro? correlación entre sus partidos pares e impares y entre ENTRENO y ELEGIR, en ganancia y en TL; (2) ¿la línea ya se mueve de apertura a cierre según el trío?

# RESULTADOS (2/01/2027). Lo de arriba se selló antes (SELLO.txt, PROTOCOLO_sellado.md)
**56 variantes; 0 pasan ENTRENO + ELEGIR; el CIEGO (2020-27) queda SIN ABRIR.** Salidas: fase1.txt y porque.txt (informativo, solo hasta 2020).
- Copia exacta de la idea universitaria (regla del trío + lista → Menos): ENTRENO +5,0 % (n 834, z 1,52), ELEGIR −4,0 % (n 1.018, z −1,33).
- Lista ≥ 2 → Menos: +5,4 % (n 622, z 1,48) y −7,2 % (n 346, z −1,39).
- Por qué: los TL y las faltas de cada árbitro sí se repiten (pares/impares +0,50 y +0,71), pero su «puntos − línea» no (−0,02), ni el local (+0,13), ni el favorito (0,00).
- Control: poniendo a mano 10 árbitros que bajan de verdad 3 puntos, la lista gana +8 % en las dos épocas. El programa lo vería.
**Cerrado:** árbitros sueltos, listas, jefe, pares y cruce con equipos de tiro libre en la NBA.
