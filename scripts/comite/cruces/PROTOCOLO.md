# Cruces: llevar las señales que ya funcionan a otros mercados y momentos (29/12/2026, escrito ANTES de calcular nada)
**Ya hecho y no se repite:** viento ≥ 10 con total de 1.ª mitad, equipos y Kalshi (`viento_props`), 2.ª mitad NFL con viento a secas (`nfl_viento_plus`), triples con suerte, faltas de titulares y ritmo a secas en universitario y NBA (`basket_vivo`), trío solo al descanso (`arbitros_mas`), pista neutral sola al descanso (−4,5 % en el ciego, `basket_vivo` B2), NFL y NCAAF en directo en Kalshi (`directo_sucesos`).
La 1.ª mitad no tiene línea histórica gratuita en ningún deporte: solo Kalshi desde nov-2026. No se inventa una línea.
**Precio:** −110 (1,909) con la línea «2H» de SBR; en Kalshi, compra (ask) 60 s después del descanso + 0,07·p·(1−p), horquilla ≤ 5-6 céntimos, mercado más cercano a 0,50, una apuesta por partido.
**Paso al ciego:** ROI > 0 y z > 1 en ENTRENO y en ELEGIR, con n ≥ 30 en cada una. **Aprueba:** ciego con ROI > 0, z ≥ 2, n ≥ 100, mayoría de temporadas, cortes vecinos, cuota 3 % peor, medio punto peor, sin los 3 mejores días, 500 repartos al azar. Los cortes por percentil y los modelos salen solo de ENTRENO (dentro de él, validación por temporadas).

## A. NFL al descanso (SBR 2007-21; jugada a jugada de nflverse). ENTRENO 2007-13 · ELEGIR 2014-17 · CIEGO 2018-21
Causa: la línea del descanso es casi una fórmula de marcador y total previo. No mira cómo se hicieron los puntos. El viento a esa hora ya se ha visto: vale el medido al saque (nflverse), solo al aire libre; se contrasta con ERA5 por estadio para detectar sedes mal situadas.
Puntos merecidos = regresión (ENTRENO) de los puntos de ataque de la 1.ª mitad sobre yardas, jugadas, primeros downs y series.
Total 2.ª mitad:
 A1 viento ≥ 10 y 1.ª mitad por encima de total/2 → Menos. A2 viento ≥ 10 y por debajo → Menos. A3 viento ≥ 10 y los dos equipos pasadores (pase ≥ 60 % en la 1.ª) → Menos. A4 viento ≥ 10 y puntos por encima de los merecidos (tercio alto) → Menos.
 A5 algún touchdown de defensa o equipos especiales en la 1.ª mitad → Menos. A6 puntos muy por encima de los merecidos → Menos (10 %, 20 %). A7 muy por debajo → Más (10 %, 20 %). A8 pocas jugadas → Menos (10 %, 20 %). A9 muchas jugadas → Más (10 %, 20 %). A10 modelo con todo: Menos y Más (10 %, 20 %).
Hándicap 2.ª mitad:
 A11 el que recibe la patada de la 2.ª mitad → a favor. A12 lo mismo y además viento ≥ 10. A13 equipo con más balones sueltos perdidos (diferencia ≥ 2) → a favor. A14 favorito ≥ 3 que no gana y ha merecido más → a favor. A15 modelo con todo (10 %, 20 %). A16 mariscal titular cambiado en la 1.ª mitad → contra su equipo.
Total A: 24 variantes.
## B. NBA al descanso con el trío (SBR 2007-23). ENTRENO ≤ 2014-15 · ELEGIR 2015-16 a 2018-19 · CIEGO 2019-20 a 2022-23
El trío (tendencia en tiros libres y faltas, solo días anteriores) solo se había probado antes del partido.
 B1 trío alto (20 %) → Más. B2 trío bajo (20 %) → Menos. B3 trío alto + modelo del descanso en el 20 % alto → Más. B4 trío bajo + modelo en el 20 % bajo → Menos. B5 modelo con el trío dentro: Menos y Más (10 %). Total B: 6.
## C. Universitario masculino al descanso (SBR 2009-21). ENTRENO ≤ 2014-15 · ELEGIR 2015-16 a 2017-18 · CIEGO 2018-19 a 2020-21
**Aviso:** el ciego de SBR ya se ha abierto para reglas parecidas. Aquí solo filtra; el examen que vale es Kalshi 2025-26 y 2026-27 a precio real (z ≥ 2, n ≥ 100, las dos temporadas).
 C1 modelo con el trío dentro (recta de z sobre modelo y trío, en ENTRENO): Menos y Más (5 %, 10 %). C2 trío muy bajo (5 %) + modelo en el 10 % bajo → Menos. C3 pista neutral con memoria ≤ −1 y modelo < 0 → Menos. C4 pista neutral con memoria ≤ −1 + trío < 0 + modelo < 0 → Menos.
 Altitud (campos propios ≥ 1.200 m, lista por equipo local y nunca en pista neutral; visitante de < 900 m): C5 hándicap 2.ª mitad del local. C6 además ritmo en el 20 % alto → local. C7 altitud + ritmo alto → Más. C8 altitud + ritmo alto → Menos.
 Segundo partido en dos días: C9 los dos cansados → Menos. C10 los dos + modelo < 0 → Menos. C11 los dos + ritmo alto → Menos. C12 solo uno cansado → hándicap en contra. C13 solo uno, con ritmo alto → en contra.
 Mejor jugador = más puntos por partido de su equipo antes de hoy (≥ 5 partidos). C14 con ≥ 3 faltas al descanso y el del rival con ≤ 1 → contra su equipo. C15 lo mismo si aporta ≥ 25 % de los puntos. C16 → Menos del total en C14.
Total C: 19.
## D. WNBA, NCAA femenino y NBA al descanso en Kalshi
Ritmo de la 1.ª parte menos el esperado por el total previo (posesiones; recta con días anteriores), puntería menos la media, y línea viva. Partidos por fecha 50/25/25.
 D1 ritmo 20 % alto → Más. D2 ritmo 20 % bajo → Menos. D3 ritmo alto + mala puntería (mitades) → Más. D4 ritmo bajo + buena puntería → Menos. Cuatro por liga; NBA solo si se consigue bajar KXNBATOTAL. En femenino la fórmula masculina ya se miró (n 112): se dice.
## E. NCAAF al descanso
Solo si se consigue la línea «2H». Mismas A1-A2, A6-A11 con el tiempo de la sede comprobada.
## F. Reglas activas que coinciden (universitario, total del partido, línea de cierre)
Trío bajo (≤ −1,12), pista neutral (≤ −3,19). F1 las dos → Menos, frente a cada una sola. F2 se contradicen (trío alto ≥ 1,79 y pista baja) → ¿se anula? F3 importe según la suma de las dos señales (recta de ENTRENO) frente a importe fijo. F4 trío bajo + segundo partido en dos días de los dos. F5 apuesta Menos previa por trío o pista y, al descanso, modelo del descanso ≥ 20 % alto: ¿conviene cubrirse? Fases: ≤ 2015-16 · 2016-17 a 2019-20 · 2020-21 en adelante.
Solo se recomienda subir el importe si la coincidencia rinde más que cada regla sola en las tres fases y z de la diferencia ≥ 2. Es la unión de reglas ya vistas: no es un ciego puro y se dice.

# Resultados y añadidos
**A (29/12):** 24 variantes, 0 pasan. **B:** 6 variantes, 2 pasan (azar ~0,2). B5 Menos falla en el ciego (+1,6 %). B4 (trío que pita poco + modelo en el 20 % bajo → Menos) +12,8 / +8,7 / +9,3 % (n 320, z 1,77): **no llega a z 2**. Corregida una constante que usaba años posteriores (media de triples); antes daba z 1,83.
## Examen independiente de B4 en la NBA (escrito ANTES de mirar ningún precio de estos)
Datos ya bajados por `nba_fondo`: velas de Kalshi (KXNBATOTAL, 2025-26 y 2026-27) y operaciones de Polymarket (totales, 2024-25 en adelante). Nunca se han mirado con esta regla.
- **Regla congelada:** mismas variables, modelo ajustado con todo SBR 2007-23; corte = percentil 20 de su validación por temporadas; trío = suma tipificada de tiros libres y faltas recientes, corte = percentil 20 de ENTRENO (el mismo número que en B4). Nada se ajusta con estos precios.
- **Línea de la 2.ª parte** = total mediano de los precios medios − puntos al descanso. **Compra** del Menos 60 s después de la última jugada del 2.º cuarto: Kalshi al ask, horquilla ≤ 5; si ese partido no tiene Kalshi, primera compra real del Menos en Polymarket entre 60 s y 6 min (p + 0,01 + 0,05·p·(1−p)). Mercado más cercano a 0,50. Una apuesta por partido.
- **Aprueba** si todo junto da ROI > 0, z ≥ 2 y n ≥ 100, y cada temporada con n ≥ 20 es positiva. Con menos de 100 apuestas queda como mucho en papel.
- Informativo: el espejo (Más), modelo solo, trío solo, y la recta (puntos − línea) sobre modelo y trío.
- Con los mismos precios se hacen D1-D4 para la NBA, en fases 50/25/25.
**Resultado del examen (29/12):** B4 +13,8 % (n 173, z 1,97; 2025-26 +20,3 % en 145, 2026-27 −16,7 % en 27). Pedía z ≥ 2 y todas las temporadas positivas: **no aprueba, por poco**. No se cambia el listón.
Robustez (no sirve para aprobar): precio a 3, 5 y 10 min; foto fresca (≤ 2 min); cortes 15, 25, 30 %; medio punto peor; sin los 3 mejores días; meses; 1.000 repartos de tríos dentro del mes; margen de +3 y +5 puntos.
**D (29/12):** 12 variantes en NBA, WNBA y femenino, 0 pasan. **C:** 19 variantes, 6 pasan SBR y van a Kalshi. **C1 «modelo con el trío dentro», 10 % alto → Más cumple el criterio:** SBR +11,8 / +8,8 / +3,7 %; Kalshi +14,0 % (n 436, z 3,15; +15,2 % y +12,4 %). Los Menos fallan a precio real (−7,0 % y −2,6 %), C2 −3,8 %, C10 sin muestra.
## Pruebas para tumbar C1 Más 10 % (escritas ANTES de hacerlas). Corte fijo: predicción ≥ 2,24 puntos
1 cortes 5, 7,5, 12,5, 15 y 20 %. 2 compra a 3, 5 y 10 min. 3 línea ½ y 1 punto peor, y cuota 3 % peor. 4 sin los 3 mejores días. 5 por mes. 6 barajar los tríos dentro del mes (1.000) y barajar la predicción entera (1.000). 7 modelo hecho de cero (mínimos cuadrados con ritmo, puntería, puntos, línea, total y trío, hasta 2014-15; corte = su percentil 90). 8 z agrupando por día. 9 margen de +2 y +4 puntos a precio real. 10 lo que añade sobre la regla activa A2 (sin ella tiene que ganar > 0 en las dos temporadas).
**Se cae** si 7 no gana en Kalshi, si 6 lo iguala > 2,5 % de las veces, si 2 da ≤ 0 en algún momento o si 10 falla. Si aguanta, se propone como **ampliación de A2**, no como regla independiente (comparten 168 de 436 apuestas).
**Resultado de las pruebas de C1 (29/12): aguanta las cuatro condiciones de caída.** Todos los cortes ganan en Kalshi y bajan poco a poco; a 1, 3, 5 y 10 min +14,0 / +13,3 / +9,8 / +9,5 %; barajar tríos lo iguala el 0,1 %; modelo de cero +8,0 % (n 830, z 2,46); sin A2 +10,9 % (n 268, z 1,91), las dos temporadas en positivo. **Lo flojo:** en el ciego de SBR solo +3,7 % (z 1,60), con medio punto peor −0,2 %, y sin A2 +1,5 %. Con un punto peor ya no gana nada en ningún sitio.
**F (29/12):** trío bajo y pista neutral coinciden solo 52 veces en 19 años (+15,4 %, z 1,22; en la última fase −12,8 %, n 14); la diferencia frente a una sola es de +9,2 puntos con z 0,73: **no hay base para subir el importe**. Repartir el importe según la fuerza de la señal no mejora en ninguna fase (+5,9 / +5,6 / +5,9 % frente a +7,0 / +5,6 / +6,2 %). Pista baja con trío alto: +6,0 % (n 70), no se anulan de forma demostrable. Cubrirse al descanso con el Más pierde (SBR −3,2 % en 535; Kalshi −25,0 % en 72): **no cubrirse**. Trío bajo cuando los dos jugaron ayer: −3,4 % (n 169), a vigilar.
**E no se ha hecho:** falta la línea «2H» de NCAAF. El sistema de permisos denegó lanzar descargas en Actions y no se ha rodeado.
# Veredicto (29/12/2026): 69 variantes (A 24, B 6, C 19, D 12, F 8)
1. **C1 → Más cumple el criterio a precio real**, como ampliación de la regla activa del descanso (A2). La ventaja que cabe esperar es menor que la de Kalshi: el ciego de SBR da +3,7 %.
2. **B4 (NBA, trío que pita poco + ritmo bajo → Menos de la 2.ª parte) a papel:** gana en las cuatro muestras, pero su examen dio z 1,97 (pedía 2) y la temporada actual va mal (−16,7 %, n 27).

## Revisión aparte (29/12): C1 se queda en PAPEL
Lo que importa son las apuestas que la regla activa no manda ya: Kalshi +10,9 % (n 268, z 1,91), pero SBR ciego 2018+ solo +1,6 % (n 1.096, z 0,56) y −2,2 % con medio punto peor. Subir el corte no lo arregla (≥ 2,65: Kalshi 2026-27 −5,8 %).
La mejora de C1 viene de las 168 que ya se mandan (+19 %). La regla activa se queda como está. El papel se saca de `descanso.jsonl`, que guarda todos los descansos.
