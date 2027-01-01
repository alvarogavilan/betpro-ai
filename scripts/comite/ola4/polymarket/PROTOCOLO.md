# Ola 4 · Polymarket y Kalshi — protocolo (1/01/2027, escrito ANTES de calcular ninguna ganancia)

**Ya hecho y no se repite:** copiar a una lista FIJA de ganadores (458 variantes), búsqueda masiva de 2,45 M de celdas, derivados frente a mercados
principales (44), Polymarket con valor frente a Bet365/Betfair en 1X2 y 2,5 (60), entrar y retirar (680), Kalshi por familias (6.799).
**Aviso:** casi todos los partidos de Polymarket hasta el 22/12/2026 ya han pasado por otros estudios. Las IDEAS de aquí son nuevas, los partidos no:
el CIEGO es ciego para estas reglas, no para el proyecto. Lo que apruebe exigirá además partidos posteriores a hoy.

**Común.** Fases por deporte, con los eventos ordenados por inicio: ENTRENO 50 %, ELEGIR 25 %, CIEGO 25 %. Universo desde 1/10/2025.
Pasa a CIEGO: ROI > 0 y z ≥ 1 en ENTRENO (n ≥ 100) y ELEGIR (n ≥ 50). Aprueba: CIEGO ROI ≥ 3 %, n ≥ 100, z agrupada por DÍA ≥ 2 y ≥ el corte de
Bonferroni (una cola 5 % / nº de variantes que llegaron a CIEGO en ese bloque). El programa solo calcula el CIEGO de las que pasan.
Coste en Polymarket: precio de la primera operación real de tomador posterior a la foto (≥ 30 s antes del inicio, ≥ 60 s en directo) + 0,01 + 0,05·p(1−p).
Una apuesta por mercado y regla. Precio de entrada entre 0,05 y 0,95. Monederos: solo seudónimos.

**A · Monederos especialistas elegidos SOLO con su pasado (ángulo 2).** El día 1 de cada mes se vuelve a elegir, con las posiciones en partidos que empezaron
al menos 2 días antes de ese día 1. Posiciones ≥ 5 $. Fuera los creadores de mercado (≥ 50 % de su dinero pasado como creador) y los que compran los dos lados.
CLV = precio de Polymarket a −10 min menos el precio medio pagado, solo en posiciones abiertas antes de −10 min. Criterios (7):
 G1 n ≥ 30, ROI ≥ 5 %, z ≥ 2 · G2 n ≥ 100, ROI ≥ 2 %, z ≥ 3 · V1 CLV: n ≥ 30, media ≥ 1 punto, z ≥ 3 · V2 CLV: n ≥ 50, media ≥ 2 puntos, z ≥ 4 ·
 GV ROI > 0 con z ≥ 1,5 y CLV z ≥ 3 (n ≥ 30) · R90 como V1 pero solo con los últimos 90 días · P (perdedores, se va EN CONTRA) n ≥ 50, ROI ≤ −5 %, z ≤ −3.
 Ámbito (2): por deporte; por deporte y familia de mercado (ganador, total, hándicap, resto).
 Señal: nº de elegidos que han comprado por primera vez ese lado antes de T menos los del otro lado ≥ 1, ≥ 2, ≥ 4. T: −360, −60, −10 min, y en directo +30 y +60.
 Se compra a la primera operación real posterior a T. Informe por deporte y «todos». 7×2×3×5 = 210 reglas por deporte.
 Además se mide si tras la señal el precio sigue moviéndose a favor (de T a −10 min).

**B · Avisador para Bet365, fútbol (ángulo 1).** football-data 2025-26 y 2026-27. Corte temprano: viernes o martes 12:00 UTC (como en `entre_casas`); se apuesta a la cuota
TEMPRANA de Bet365 (y, aparte, Betfair con 5 %). Corte de cierre: −60 min y se apuesta a la cuota de CIERRE. Mercados: 1X2 y 2,5 goles.
 B1 precio de Polymarket sube ≥ 2, 3, 5 puntos en las 24 h previas al corte. B2 sube ≥ 3, 5 desde su primera hora con precio (≥ 24 h antes). B3 B1(2) y Polymarket×cuota ≥ 1,00 / 1,03.
 B4 monederos (cada criterio de A, ámbito deporte) netos ≥ 1, 2, 4 en ese lado. B5 B4(≥1) y Polymarket×cuota ≥ 1,00. Cuotas ≤ 8.
 Se mide: (i) ¿baja después la cuota de la casa? (media del mercado, temprana → cierre, sin margen), con regresión que ya incluya la diferencia conocida; (ii) ROI.
**C · Avisador para casas de EE. UU. (DraftKings en ESPN, cuota de cierre).** NBA, NCAAB, NFL, NCAAF, NHL, MLB. La hora de la apertura de ESPN no se sabe, así que solo se apuesta a la de
 CIERRE con señal a −10 min (y −60). C1 movimiento del ganador en Polymarket en 6 h y 24 h ≥ 2, 3, 5 puntos → ese equipo al ganador y al hándicap. C2 monederos netos ≥ 1, 2, 4 en ganador o
 hándicap → ese equipo; en total → ese lado. C3 total de Polymarket (línea donde Más = 50 %, interpolada) distinto del total de cierre en ≥ 0,5, 1, 2 puntos (NHL/MLB 0,15, 0,3, 0,5) → hacia Polymarket.
 C4 lo mismo con el ganador: Polymarket×cuota ≥ 1,00, 1,03.
**D · Incoherencias (ángulo 3).** D1 apuesta segura dentro del partido con los precios de operaciones reales siguientes a la foto (−360, −60, −10): los tres resultados del 1X2;
 Más L1 + Menos L2 con L1 < L2; gana A + B con hándicap a favor. Se cuenta cuántas cuestan < 1 con costes y lo que ganan. D2 Polymarket contra Kalshi: NBA (ganador) y tenis (ganador). Señal: precio de Polymarket en T
 (−360, −60) menos coste de Kalshi ≥ 0, 2, 4, 6 puntos → comprar en Kalshi al precio de VENTA de la vela SIGUIENTE, comisión 0,07·p(1−p); y al revés, comprar en Polymarket. Velas de todos los partidos, sin filtrar por volumen final.
 D3 futuros: escaleras incoherentes (campeón > final, suma de candidatos) y D4 futuro que salta ≥ 10, 20, 40 % en ≤ 6 h → comprar o ir en contra a la siguiente operación, salir a 24 h o esperar al final.
**E · Recién abiertos (ángulo 4).** Con todas las operaciones de antes del inicio: entrada a la primera operación real ≥ 5 $ pasados 1, 10 y 60 min desde la primera operación del mercado, si aún faltan ≥ 2 h. Reglas: seguir la primera operación, ir en contra,
 Más, Menos, favorito, no favorito, «Sí», «No»; por familia de mercado. También «estrenado en las últimas 24 h con < 500 $».
**F · Líneas extremas (ángulo 4).** A −60 y −10: líneas de total y hándicap ordenadas; comprar Más o Menos (o + / −) en las que distan ≥ 2 y ≥ 4 escalones de la línea al 50 %.
**G · Horario (ángulo 5).** A −60 y −10: tercil alto de partidos del mismo deporte que empiezan en ±30 min; inicio 03-10 UTC; fin de semana y partido de < 2.000 $ → favorito, no favorito, Más, Menos.
**H · No deportivos (ángulo 6).** El catálogo bajado es solo deportivo: se hace inventario de lo que hay (fichajes, entrenadores, lesiones) y se deja el programa de descarga de lo que falta.
**Apostable:** B en Bet365/Betfair tal cual; C en Bet365 con cuota parecida a DraftKings; A, D, E, F, G solo dentro de Polymarket/Kalshi salvo que la misma señal apruebe en B o C.

## Cambio de datos en A (escrito antes de ver el resultado nuevo)
Con las posiciones publicadas (`pos_*`) el bloque A dio 0 de 507 reglas. Al cruzar se vio que esas posiciones solo cubren el lote r7 (103.000 partidos de 267.000): los otros lotes **nunca se habían usado para
monederos**. Se rehacen todas las posiciones con todas las operaciones y se repite A entero, con las mismas reglas y fases. Se añade **A-copia**: entrar 1, 5 o 15 min después de que llegue el elegido nº 1, 2 o 4 a ese lado
(primera operación real de ≥ 5 $ en ese sentido, tope 30 min), previo y directo por separado, mismo listón: 7 criterios (los perdedores, solo en las fotos) × 2 ámbitos × 2 momentos × 3 × 3 por deporte.

# RESULTADOS (1/01/2027)
Variantes con algún caso: 7.744; con muestra suficiente: 3.841; llegan a CIEGO 33; **aprueba de verdad: ninguna**. (Aparte, la primera pasada de A con datos parciales: 1.311 variantes, 0 pasan.)

| Bloque | con caso | con muestra | a CIEGO | aprueban |
|---|---|---|---|---|
| A fotos (monederos) | 1.947 | 932 | 5 | 0 |
| A copia 1/5/15 min | 2.102 | 1.143 | 19 | 0 |
| B fútbol en Bet365/Betfair | 310 | 120 | 0 | 0 |
| C EE. UU. a cierre DraftKings | 813 | 392 | 2 | 0 |
| D2 Polymarket-Kalshi | 46 | 9 | 0 | 0 |
| D4 futuro que salta | 285 | 77 | 6 | 1, ANULADA (abajo) |
| E recién abiertos | 1.257 | 768 | 0 | 0 |
| F líneas extremas | 281 | 61 | 0 | 0 |
| G horario | 703 | 339 | 1 | 0 |

D1: 29 casos < 1 con costes (sin contar dos veces las líneas vecinas) entre 128.438 combinaciones; precios de operaciones separadas en el tiempo, no libro: no es una ganancia demostrada.
D3: comprar a todos los candidatos cuesta 1,212 de media; 46 días-evento de 1.045 salen < 1 (25 eventos), con compras de horas distintas del mismo día: no demuestra que se pudieran hacer a la vez.

## Fallos encontrados
1. Tenis en Kalshi daba +44/+73/+92 %: FALSO. El 61 % de las señales de ≥ 4 puntos eran partidos que Polymarket liquidó a 0,50 (suspendidos o con cambio), y se cobraba también 0,50 en Kalshi. Con la liquidación propia de Kalshi: −8/−12/−9 %. Por ese error se abrió un CIEGO de tenis-Kalshi que no contó.
2. D4 «sube ≥ 40 % en ≤ 6 h → comprar NO» aprobaba (CIEGO +7,5 %, n 1.007, z 2,5), pero el catálogo solo guarda preguntas YA resueltas: de los torneos sin acabar solo están los eliminados (ahí el NO gana siempre: +39 %). Solo con torneos acabados: ENTRENO +3,6 % z 1,8 · ELEGIR +10,0 % z 2,9 · CIEGO +6,3 % n 488 z 1,7 → NO aprueba.
   Este filtro se decidió DESPUÉS de ver el resultado, para tumbarlo; no es un examen nuevo.
3. Las posiciones publicadas (`pos_*`) cubrían solo el lote r7: se rehízo A con todas las operaciones.

## Desviaciones y cosas sin hacer
- D2 enseñado con muestra mínima 50/25 en vez de 100/50. D3: no se miraron las escaleras campeón > final. D4: error agrupado por evento, no por día (por semana se da en salida_f2).
- B, C y D no tienen prueba de «azar barajado 1.000 veces» porque nada aprobó.

# REGLAS CONGELADAS, EN PAPEL (1/01/2027). Nada a Telegram.
**P1 · Dos ganadores a la vez, en directo.** Criterio G2, ámbito deporte, elegidos el día 1 de cada mes como en A. A los 30 min del inicio, si los elegidos netos de un lado son ≥ 2, comprar ese lado en la primera operación real posterior, precio 0,05-0,95,
 coste + 0,01 + 0,05·p(1−p). Todos los deportes juntos. Pasado: ENTRENO +5,2 % z 3,3 · ELEGIR +2,5 % z 1,1 · CIEGO +4,6 % n 1.781 z 2,27 (listón 2,33: no llega). Un céntimo peor, z 1,5; sin sus 5 mejores días, +1,8 % z 1,1.
**P2 · Futuro que salta.** Pregunta deportiva que no es de un partido, de grupo excluyente; su último precio es ≥ 1,4 veces el de ≥ 6 h antes, entre 0,03 y 0,97 → comprar NO en la primera operación real desde la hora siguiente (≤ 24 h), precio 0,05-0,95, y esperar al final. Solo la primera vez por pregunta.
 Se apuntan TODAS al entrar. Solo cuentan en el examen los grupos completos ya acabados; se informa aparte de las pendientes. Error agrupado por evento y por semana (la peor de las dos).
**Examen de las dos: 1/07/2027**, con señales del 1/01/2027 al 30/06/2027, una sola vez. Aprueba con ROI ≥ 3 %, n ≥ 100 y z ≥ 2. Solo valen dentro de Polymarket. Sin datos nuevos descargados no hay examen.
Programa para P2 y para lo no deportivo: `descarga_abiertos.py` y `descarga_abiertos.yml` (probados con un servidor falso, NO contra la web real).
