# NBA en directo: TOTAL de puntos fuera del descanso (2/01/2027). Escrito y sellado ANTES de calcular ninguna ganancia
Visto hasta ahora: solo jugada a jugada (modelo sin precios), recuentos de mercados, horquillas, volumen y la distancia modelo−precio en ENTRENO. Ningún resultado frente al precio.
**Ya mirado por otros con estos mismos precios (no es virgen del todo):** nba_fondo D3/D4 (marcador y modelo de marcador; ENTRENO+ELEGIR hasta 30/6/2026, su ciego no se abrió) y cruces B4 (solo descanso). Aquí no se apuesta en Kalshi al descanso.

## Momentos (pausas que se pueden apostar)
M1 fin del 1.er cuarto · M2 2.º cuarto: primer tiempo muerto entre 7:00 y 6:00 o, si no lo hay, la primera jugada con 6:00 o menos · M3 fin del 3.er cuarto · M4 lo mismo que M2 en el 4.º. Hora de la señal w = la más tardía de las horas reales de ESPN hasta esa jugada.
## Precio
Kalshi KXNBATOTAL, velas de 1 minuto (comprobado: ts múltiplo de 60). Se decide con la vela c1 (1.ª cerrada ≥ 30 s después de w) y se compra con c2 (1.ª cerrada ≥ 90 s después de w, 90-150 s): Más al ask, Menos a 1 − bid, + 0,07·p·(1−p).
Mercado central = medio de c1 más cercano a 50 (entre 35 y 65), horquilla ≤ 5 ¢ en c1 y c2, precio de c2 entre 5 y 95 ¢ y volumen > 0 en ese mercado en los 10 minutos anteriores. Una apuesta por partido y variante.
## Modelo (congelado, ajustado 2012-13 a 2024-25, sin precios)
pn = puntos que quedan según marcador, línea previa, hándicap y diferencia. pf = lo mismo + ritmo, puntería de 3, de 2 y de tiros libres, intentos, tiros libres, pérdidas, rebotes de ataque, faltas, faltas del cuarto, bonus, ritmo reciente, titulares en pista, minutos de titulares y trío.
E = pf − pn (lo que el marcador no cuenta). G = final previsto por el modelo (mediana, al día con los puntos hasta c1) − total mediano de la escalera en c1. Cortes de E, s3 (suerte en triples), faltas del cuarto y trío: cuartiles/tercios de las temporadas 2013-25.
## Fases por fecha (40/30/30 de los partidos jugables)
ENTRENO < 21/02/2026 ≤ ELEGIR < 12/05/2026 ≤ CIEGO (hasta el 21/12/2026). Totales por equipo (existen desde feb-2026): < 31/10/2026 ≤ · < 25/11/2026 ≤.
SBR (línea «2H», 1,909): ≤ 2014-15 · 2015-16 a 2018-19 · 2019-20 en adelante (ese ciego ya se abrió para reglas parecidas: solo informa).
## Las 60 variantes
1. **E** (8): en cada momento, E ≥ cuartil 75 → Más; E ≤ cuartil 25 → Menos.
2. **G** (8): G ≥ +1,5 (M1, M2) o ≥ +1 (M3, M4) → Más; lo contrario → Menos.
3. **G fuerte, los dos lados** (4): |G| ≥ 3 (M1, M2) o ≥ 2 (M3, M4).
4. **Triples** (8): s3 ≥ cuartil 75 → Menos; ≤ cuartil 25 → Más.
5. **Trío + ritmo** (8): trío en el tercio que más pita y ritmo > 0 → Más; tercio que menos pita y ritmo < 0 → Menos.
6. **Paliza** (4): diferencia ≥ 18 en M3 y M4 → Más; → Menos.
7. **Final apretado** (6): diferencia ≤ 5 en M3 y M4: comprar Más en el mercado de la cola (medio de c1 más cercano a 18 ¢, entre 8 y 30) y, como espejo, el Menos de ese mismo mercado; en M4 además Más y Menos del mercado central.
8. **Cola por distribución** (4): M3 y M4, mercado con precio de compra en c1 entre 5 y 35 ¢ donde probabilidad del modelo (errores de 2013-25 por tramos de diferencia 0-3, 4-7, 8-12, 13-18, 19+) − coste ≥ 3 puntos; el de más ventaja; Más y Menos por separado.
9. **Faltas del cuarto** (2): M2 y M4, faltas de equipo del cuarto ≥ cuartil 75 → Más.
10. **Juntas** (2): primer momento del partido con |G| fuerte (3.) → su lado; primer momento con E en el 10 % más extremo de cada lado → su lado.
11. **Total por equipo** (2): M1 y M3, suerte en triples del equipo ≥ cuartil 75 → Menos de ese equipo, ≤ cuartil 25 → Más (mercado central de ese equipo, mismas reglas de precio).
12. **SBR descanso** (4): E al descanso en el 10 % alto → Más, bajo → Menos; previsión del modelo − línea 2H en el 10 % alto → Más, bajo → Menos (cortes de ENTRENO).
## Listón
Pasa a CIEGO: n ≥ 100, ROI > 0 y z por día ≥ 1 en ENTRENO y ELEGIR. Aprueba: CIEGO ROI ≥ 3 %, n ≥ 100, z por día ≥ 2 y p de una cola < 0,05/K (K = las que lleguen). Por azar y sin coste pasarían ~1,5 de 60.
Si algo aprueba: precio c3 (≥ 210 s), mitades del ciego, horquilla ≤ 3, horquilla ≤ 10, sin los 3 mejores días, cortes vecinos y 1.000 repartos al azar. El descanso con precio de Kalshi queda de reserva para confirmarlo.
Informativo (no decide): recta de (final − línea viva) sobre los componentes, para ver si el precio sobra o falta en ritmo, tiros libres, triples y paliza; y acierto de la escalera por tramos de precio.

# Añadidos
**Fallo encontrado en la primera pasada (antes de abrir ningún CIEGO):** en el programa, el signo menos sobre una condición verdadero/falso la invertía, y las variantes «→ Menos» de un solo lado apostaban Más a lo contrario (se ve en los recuentos: 312 apuestas donde tocaban unas 115). Se corrige solo eso y una columna mal llamada; reglas y cortes, iguales. Sello nuevo del programa en SELLO.txt.

# Resultado (2/01/2027): 60 variantes, 1 llega al CIEGO, 0 aprueban
Pasa solo la 10b («primera señal E en el 10 % más extremo»): ENTRENO +9,1 % (178, z 1,26) · ELEGIR +9,5 % (200, z 1,34) · **CIEGO +9,4 % (201, z 1,19)**. Pedía z ≥ 2: **no aprueba**. Todo junto +9,3 % (579, z 2,18); comprando ≥ 210 s después +7,2 %; barajada, 0 de 1.000 la igualan; cortes al 25 %: +0,8 %.
Por el tamaño de la señal (unos 2 puntos de desvío sobre ~15) el rendimiento que cabe esperar es de un +5,6 %, menor que el visto. Con 1 punto peor de línea pierde.
Los CIEGOS de las otras 59 NO se han abierto. El descanso en Kalshi con E tampoco se ha mirado.
**Regla en papel, congelada:** `regla_papel.json` (modelo y cortes), primer momento M1-M4 del partido con E fuera de los cortes → Más o Menos del total, compra 90-150 s después. Examen con partidos desde el 22/12/2026, al acabar la temporada (1/07/2027): ROI ≥ 3 %, n ≥ 250, z por día ≥ 2. Si no llega a z 2 pero sigue > 0, se alarga una temporada sin tocar nada.
Para repetir los programas hay que volver a bajar (borrado para ahorrar disco): espn_*.jsonl.gz, kalshi_mercados.jsonl.gz y velas_* de la publicación nba-fondo, y el jugada a jugada de sportsdataverse (espn_nba_pbp). Orden: extrae, filtra, velas, estado, tabla, modelo, precios, senal, examen, robustez.

## Revisión de la coordinación (2/01/2027)
Rehecho aparte (`prog/verif_mia.py`): mismas cifras. Versión sin modelo (ritmo + faltas, 10 % extremo): +3,2 / +3,9 / +4,4 % (498 apuestas, z 0,90). Todo junto +9,3 % con z 2,19; lo prudente, +5 %. **Papel**, examen el 1/07/2027 con partidos desde el 22/12/2026 (ROI ≥ 3 %, n ≥ 250, z ≥ 2). La misma regla se prueba en universitario, femenino y WNBA (`vivo_ligas`).
