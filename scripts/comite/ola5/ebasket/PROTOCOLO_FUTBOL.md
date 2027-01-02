# Fútbol esport en Kalshi (KXESOCCERGAME: local / empate / visitante) — protocolo congelado el 2/01/2027, ANTES de ver ningún precio
Programa: `prog/faseb_futbol.py` (88 variantes). Huella en `congelado.sha`. Cualquier cambio posterior se anota aquí con su motivo y se cuenta como variante nueva.

## 1. Lo que ya es un HECHO (sin cuota)
**De la ola 5 (Battle, 139.976 partidos 2022-26 y diciembre):** empatados al descanso acaban en empate más de lo que dice el cálculo simple (0-0: 33,7 % frente a 26,6 %; 1-1: 31,6 % frente a 25,8 %; 2-2: 29,8 % frente a 24,9 %); ganando por uno también (1-0: 25,1 % frente a 19,8 %; 2-1: 24,6 % frente a 19,6 %); el que pierde por 2-3 remonta más la 2.ª parte. El empate por jugador se repite en Battle; en Valhalla no (z 0,23) y en Valkyrie no estaba claro (0,94), con solo 12 días.
**Nuevo, con resultados de Kalshi (29.493 partidos, 7/10–11/12; `prog/futbol_hechos.py`):** NO hay jugadores de Battle (1 nombre de 179); están los 24 de Valkyrie y 54 de los 67 de Valhalla (89 % de las participaciones). Empate: 15,9 %. El índice de empate por jugador SÍ se repite aquí: correlación +0,53 entre mitades (57 jugadores). Índice aprendido con los 15.000 primeros y medido en los 14.493 siguientes: tercio bajo 14,9 % de empates, tercio alto 18,2 %, 10 % más alto 23,6 % (esperado por igualdad de fuerzas 15,2–16,0 %). Pareja: alta 19,4 %, baja 15,9 %. El partido se cierra a los 12,4 min de mediana desde la hora programada.
OJO: esos resultados ya se han visto hasta el 11/12. Lo que no se ha visto es NINGÚN precio, ni resultados desde el 12/12.

## 2. Datos y trampas
Marcador por partes y velas de 1 minuto. Anulados o sin un único ganador: fuera. El marcador por partes llega sin hora: el del descanso se usa solo desde el minuto TH, el primero (8 a 11) en que, en ENTRENO, el que gana por 2+ al descanso vale más que antes del partido en ≥ 95 % de los casos (no mira ganancias). Además, en cada partido con ventaja se exige que el precio del que gana haya subido; así un partido retrasado no cuela un marcador del futuro. Repetición obligada con TH+1 y TH+2.
Retraso del inicio, velas viejas y precio posterior al final: se exige la vela exacta y volumen. Los empatados al descanso no tienen ese filtro: se comprueban aparte, repitiendo solo con partidos sin salto ≥ 0,10 pendiente tras TH+1.
Orientación local/visitante del marcador: una sola para todos, por mayoría en ENTRENO.

## 3. Tramos por número de partidos (fecha de inicio)
ENTRENO: partidos 1–15.000 (hasta el 10/11). ELEGIR: del 15.001 al último del 11/12 (≈14.500). CIEGO: desde el 12/12 (≈9.000–10.000).
Índices: en ENTRENO, solo con partidos ya terminados; en ELEGIR, congelado con ENTRENO; en CIEGO, congelado con lo anterior al 12/12. Índice de jugador = (empates + 30·B)/(esperados + 30), media de los dos, dividido entre B; esperado según igualdad de Elo (coeficientes −1,627 y −0,22, ajustados en ENTRENO). Mínimo 10 empates esperados por jugador; pareja, 3 (encogido 15). Cortes: tercios y 90 % de ENTRENO.
No se usan los resultados de /home/user/ag_datos/esoccer: solo traen el total de goles y empiezan el 8/12.

## 4. Compra
Siempre en la primera vela POSTERIOR a la señal, al precio del vendedor, comisión 0,07·p·(1−p); la vela debe traer vendedor Y comprador y volumen > 0; horquilla ≤ 0,08; precio entre 0,03 y 0,97. Directo: exactamente la vela siguiente, o no hay apuesta. Previas: señal 6 min antes, hasta 5 velas de espera (siempre antes del inicio). «NO empate» = 1 − comprador del empate. Precio medio que da la señal: velas de ≤ 3 min de edad (1 min en goles y final; 10 antes del partido).
Se informa además: cuota decimal equivalente (1/precio pagado) y lo que quedaría en una casa que pusiera el mismo precio medio con margen del 6 % y del 8 % (orientativo: no es la cuota de Bet365).

## 5. Variantes (88)
**Previas (34).** A1 empate con índice en tercio alto · A2 en el 10 % más alto · A3 pareja en tercio alto · A4 NO empate con índice bajo · A5 precio × índice supera el coste en 0 y 0,02 (2) · B favorito, no favorito y empate por tramo del favorito <,50 / ,50-,60 / ,60-,70 / ≥,70 (12) · C los tres por tramos de 6 h de Nueva York (12) · D cruce repetido en 12 h: ganador, perdedor, empate tras empate, empate tras no empate (4).
**Descanso, minuto TH (26).** E 0-0, 1-1 y 2-2+: empate, favorito previo, no favorito (9); 1-0, 2-1, 3-2+ y por dos: el que gana, empate, el que pierde (12); por tres o más: el que gana y el que pierde (2). F empatados con índice alto → empate; con índice bajo → NO empate; uno arriba con índice alto → empate (3).
**Tras gol (18).** Primer salto del precio de un lado ≥ 0,10 o ≥ 0,20 en un minuto con caída del otro; compra 1, 2 o 3 velas después; el que marca, empate, el que encaja.
**Final (10).** Minutos 8 y 10: el que pasa de 0,80 y de 0,90, el que está por debajo de 0,15, y con ninguno por encima de 0,55: empate y el mejor de los dos.

## 6. Listón
Pasa a CIEGO: en ENTRENO y ELEGIR, n ≥ 100, ROI > 0 y z por día ≥ 1 en las dos. El CIEGO se abre UNA vez con la palabra `ABRE`.
Aprueba: CIEGO n ≥ 100, ROI ≥ 3 % y z por día ≥ el mayor de 2,5 y el listón del barajado (percentil 95 del máximo entre las que pasan, cambiando el signo de días enteros 5.000 veces). Se informa también de cuántas pasarían por azar.
Lo que apruebe se intenta tumbar: un céntimo peor, una vela más tarde, sin los 5 mejores días ni los 3 mejores jugadores, barajado dentro del mismo día, cada liga (Valkyrie, Valhalla, resto), TH+1 y TH+2, y cuántos contratos había en la vela.
Más de +15 %: se busca el fallo antes de contarlo.

## 7. Prueba del motor con mercado inventado (39.493 partidos, precios justos ± 1,5 céntimos)
Justo: 88 variantes, 0 pasan (el favorito pierde un 2–8 %, que es la horquilla más la comisión). Por azar y sin costes pasarían unas 2. Con una trampa puesta a propósito (empate previo un 30 % barato): pasan 14, todas de empate previo, y el CIEGO inventado aprueba 13. El motor ve lo que hay y no inventa. Las 5 variantes del minuto 10 no se pudieron probar: el inventado acaba ahí.

## 8. Cambios en baloncesto, también antes de ver precios
`motor.py` y `faseb.py`: mismas exigencias de vela (posterior, dos puntas, volumen > 0); señal previa 6 min antes en vez de 2; el marcador se orienta igual para todos en vez de quitar los partidos incoherentes con el resultado (eso miraba el final). Mercado inventado: 54 variantes, 0 pasan.

## 9. ENMIENDA 1 — 2/01/2027, antes de calcular ninguna ganancia
Calidad (salida_calidad_futbol.txt): 40.840 partidos; marcador final = resultado en los 40.031 con marcador (100 %). Kalshi guarda solo la hora PROGRAMADA en todos, pero aquí sí vale: el 96 % acaba entre 9 y 18 min después de ella, todos los días. Un 1,3 % acaba antes del min 9 y un 2,7 % después del 18 (retrasos de 1-2 h en tandas). Escala ×100 corregida en 58.416 de 121.517 mercados, 0 dudosos; los tres precios suman 0,995 de mediana.
Cambio único: en las reglas con reloj (E, F y H) se quitan los partidos que acabaron fuera de 9-18 min, porque en ellos el marcador de la 1.ª parte sería del futuro; quien mira el partido ve si va en hora. No se limita ninguna fecha. Las previas (A-D) y los saltos (G) no cambian. Reglas, cortes y listón, iguales. Se informa también del resultado sin la enmienda.

## 10. RESULTADO — 2/01/2027
88 variantes, 0 pasan ENTRENO y ELEGIR, con la enmienda 1, sin ella y con el programa original (copia en original_futbol/, rehecha deshaciendo los cambios: la huella del protocolo original se ha confirmado; la del programa no). CIEGO sin abrir.
NO PROBADAS de verdad: las 26 variantes del descanso (E y F) y las 5 del min 10 (H), 31 en total, con 0-9 apuestas por tramo. Fallo del protocolo: suponía el descanso en los min 8-11; el corte del 95 % no se alcanzó y quedó TH=11, con el partido casi acabado. El reloj medido con precios de ENTRENO (salida_futbol_hechos2.txt) pone el fin de la 1.ª parte hacia el min 5 y la 2.ª entra en el precio desde el 6. No se ha corregido ni calculado nada con el minuto bueno: exigiría una enmienda 2 autorizada.
Probadas: 57 variantes. La enmienda 1 usa la hora de cierre, que es posterior a la apuesta; no cambia el resultado.

## 11. ENMIENDA 2 — 2/01/2027, autorizada por el coordinador; escrita antes de calcular ninguna ganancia con TH=5 ni TH=6
Motivo: el reloj del punto 2 estaba mal (punto 10). Medido aparte con saltos de precio de ENTRENO en partidos con todos los goles en una sola parte (reloj_f2.py, sin ganancias): 1.ª parte, 219 saltos en el min 5, 22 en el 6, 7 en el 7, de unos 1.160; la 2.ª empieza en el 6 (345).
- TH = 5 fijo, sin búsqueda. Compra en la vela que cierra en el min 6, con las mismas condiciones del punto 4. Mismas 26 variantes E y F, cortes, tramos y paso a CIEGO (punto 6). Las 5 de H min 10 quedan NO EXAMINABLES: no se sustituyen ni pueden pasar. Siguen contando en las 88.
- Más dura: para aprobar, ROI > 0 también con TH = 6 (compra en el 7) en los tres tramos.
- CIEGO: una vez, solo lo que pase con TH = 5 y la enmienda 1. El coordinador pide ROI ≥ 3 %, n ≥ 100, z por día ≥ 2 y Bonferroni (5 % a una cola entre las que pasen). El punto 6 pide z ≥ 2,5 y barajado. Como sería más blando en el caso de una sola, se exigen LOS DOS; se dice cuál falla.
- Se repite sin la enmienda 1 (usa información posterior): si cambia de signo en algún tramo, no aprueba.
- Aviso: TH+1 = 6 y TH+2 = 7 caen ya en la 2.ª parte, así que TH+2 solo es informativo.
- Las previas, los goles y el min 8 no cambian y ya no pasaron.

## 12. RESULTADO DE LA ENMIENDA 2 — 2/01/2027
0 de 88 pasan con TH = 5 (salida_futbol_e2.txt), con TH = 6 y sin la enmienda 1 (salida_futbol_e2_TH6.txt, salida_futbol_e2_SINENMIENDA.txt). Ninguna de las 26 del descanso gana en los dos tramos. CIEGO sin abrir. 7 de las 26 tienen menos de 100 apuestas en ENTRENO. Las 5 de H min 10, no examinables.
