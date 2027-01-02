# Baloncesto esport (NBA 2K) — protocolo (escrito el 2/01/2027, antes de calcular ninguna ganancia)

## 0. Lo que había
- El registro `virtuales-registro` NO tiene baloncesto: las 27.736 fotos son de fútbol esport (Battle, Valkyrie, Valhalla). Tampoco hockey, béisbol, tenis ni críquet esport.
- No hay código ni datos guardados de las «78 variantes» anteriores (solo una línea en RESULTADOS.md). «NBA2_K2» es una regla de la NBA real, no de esport.

## 1. Datos
- A. Resultados (sin marcador) de los partidos de la Valhalla League (NBA 2K, 4×5 min) y de eFootball (Madden) que Kalshi liquidó: copia abierta pdata (CC-BY) en Hugging Face. 5.824 y 1.873 partidos, oct–11 dic 2026. OJO: su «last_price» tiene hora desconocida → NO se usa como cuota.
- B. Pedido al coordinador: marcador por cuartos + precio comprador/vendedor por minuto (programa en flujo/).
- C. Operaciones simuladas publicadas por jonkelly1618/kalshi-ebasketball (MIT): solo como contraste.
- Descartados por norma: todo lo sacado de BetsAPI/bet365/totalcorner, y conjuntos que piden cuenta (TimeSeventeen, paperswithbacktest).

## 2. Épocas, compra y listón (corregido el 2/01 ANTES de tener ningún precio)
ENTRENO: hasta el 15/11/2026 · ELEGIR: 16/11–11/12 · CIEGO: desde el 12/12 hasta el final.
Motivo del cambio: la fase A ya enseñó los RESULTADOS hasta el 11/12 (también los de diciembre), así que solo lo posterior al 11/12 sigue sin verse. El CIEGO se abre una vez y solo para lo que gane en ENTRENO y ELEGIR con z ≥ 1 en cada una y n ≥ 60 en cada una.
Aprueba: CIEGO ROI ≥ 3 %, n ≥ 100, z por día ≥ 2 (Bonferroni por las que pasen).
Compra: la señal se calcula con velas ya cerradas en el minuto m; se compra en la vela m+1 al precio del VENDEDOR de cierre (la vela debe traer comprador, vendedor y volumen > 0; si no, no hay apuesta; en las previas se esperan hasta 5 velas), pagando p + 0,07·p·(1−p). Solo se compra «sí» del propio lado (no se usa 1 − comprador del otro, aunque sea más barato, salvo nota). Horquilla ≤ 0,10 y 0,05 ≤ p ≤ 0,95. Una apuesta por partido y variante.
Precio previo: última vela cerrada 6 min antes de la hora programada (cambiado el 2/01 antes de ver precios; ver PROTOCOLO_FUTBOL.md, punto 8); «precio medio» = (comprador+vendedor)/2, normalizado entre los dos lados.
Anulados (resultado «scalar») fuera. ROI = media(ganancia)/media(coste); z agrupada por día de Nueva York.
Trampas a comprobar: hora de inicio retrasada (comparar hora programada, hito y primer movimiento), velas vacías, precio tras el final colado, partidos repetidos.

## 3. Hechos sin precio (fase A; no son apuestas)
¿Predice la victoria algo más que la fuerza del jugador? Fuerza = Elo con K elegido en ENTRENO, solo partidos anteriores. Se añade cada señal a una regresión logística y se mira ELEGIR y CIEGO de resultados:
H1 partidos jugados en las últimas 3 h (propio − rival) · H2 primera partida tras ≥ 8 h sin jugar · H3 ganó el cruce anterior del mismo día · H4 hora · H5 equipo elegido (fuerza de equipo con memoria) · H6 primer/segundo nombrado · H7 ganó/perdió la última · H8 pareja (residuo persistente del cruce) · H9 irregularidad del jugador.
Persistencia por jugador: correlación entre su residuo en la 1.ª y en la 2.ª mitad.

## 4. Apuestas previas con precio real (fase B) — 24 variantes
P1 «Elo + precio» se aparta ≥ 3/5/8 céntimos → ese lado (3) · P2 descansado contra cansado (≥ 2 partidos más en 3 h), a favor y en contra (2) · P3 primera partida tras 8 h, a favor/contra (2) · P4 ganó/perdió el cruce anterior del mismo día (2) · P5 favorito/no favorito por tramos de 6 h (8) · P6 índice de jugador = residuo medio frente al precio en sus partidos anteriores (≥ 40), encogido, ≥ 4 y ≥ 7 pp, a favor (2) · P7 igual por pareja (≥ 6 cruces) ≥ 8 pp (1) · P8 equipo elegido, igual que P6 con ≥ 40 partidos (1) · P9 movimiento del precio en los últimos 30 min ≥ 4 cént.: seguir/ir en contra (2) · P10 primer nombrado (1).
## 5. Directo con precio real (fase B) — 30 variantes
Momentos (fijos, en minutos desde la hora programada): 15, 25 y 35. Programa congelado: prog/faseb.py.
D1 ganador del 1.er cuarto por ≥ 5 y ≥ 9 puntos: comprar / vender (4) · D2 lo mismo al descanso por ≥ 7 y ≥ 12 (4) · D3 favorito previo ≥ 0,60 que baja a ≤ 0,45 → favorito (3 momentos) · D4 no favorito previo ≤ 0,40 que sube a ≥ 0,55 → comprarlo (3) · D5 en T, el que va por encima de 0,80 y de 0,90 (6) · D6 en T, el que va por debajo de 0,20 (3) · D7 índice de remontada del jugador: residuo medio frente al precio en T = 25 en partidos previos (≥ 40), ≥ 4 pp, a favor (1) y al revés (1) · D8 igualado (0,40–0,60) en T = 35: índice de «finales apretados» ≥ 5 pp (1) · D9 caída ≥ 0,15 en 3 min: comprar el que cae / seguir (4: T ≤ 20 y T > 20).
## 6. Marcador por cuartos (fase B): hechos y cuota mínima
Total y margen del resto según 1.er cuarto/descanso frente a «media previa + lo anotado»; por jugador y pareja: ritmo, prórrogas, finales a ≤ 5, remontadas. Sin cuota de totales: cuota mínima = 1/probabilidad, comprobada en época posterior.

## 7. Resultados de la fase A (2/01/2027, solo resultados, SIN cuota) — salida_hechos.txt, salida_hechos2.txt
5.824 partidos de NBA 2K (Valhalla League, 7/10–11/12/2026, 40 jugadores). Aquí épocas = hasta 7/11 · 8–30/11 · diciembre.
- No aportan nada al Elo del jugador: cansancio, primera partida, última ganada, equipo elegido, primer nombrado (ninguna con z ≥ 2 y mismo signo en las tres).
- Cruce repetido el mismo día: el que ganó el anterior repite MENOS de lo esperado en las tres: 53,7 / 51,3 / 53,5 % frente a 56,5 / 56,0 / 55,8 %. Puede ser solo que el Elo reacciona de más. Es la variante P4.
- Pareja con propensión propia: clara hasta noviembre (71,0 % frente a 66,5 %; 73,7 % frente a 66,9 %) y desaparece en diciembre (59,3 % frente a 60,1 %). Es la variante P7.
- Jugador: el residuo de victorias no se mantiene (corr −0,12 entre mitades, 29 jugadores).
- eFootball (Madden, 1.873 partidos): pareja estable también en diciembre (62,1 % frente a 49,2 % esperado, n 330, pero con una fuerza mal ajustada: la mezcla predice peor que el Elo simple); el primer nombrado gana el 55,2 %.
## 8. Estudios ajenos ya hechos con precio real de Kalshi (leídos, no repetidos por nosotros)
- palsk1/poly-paper-bot (4.196 partidos, 8/10–27/11, unas 50 variantes previas): todo pierde de 2 a 10 %; Elo peor que el precio.
- jonkelly1618/kalshi-ebasketball (689 partidos con reloj): en el final el precio sobrevalora al que va perdiendo (marcado al 25 %, gana el 14 %), pero tras horquilla y comisión da +1,1 a +2,2 cént. por contrato, sin distinguirse de cero.
## 9. Programa de la fase B probado con un mercado justo inventado: 54 variantes, 0 pasan (no hay fuga evidente). Huellas en congelado.sha. Falta fijar TQ (minuto en que acaban cuarto 1 y descanso) con los datos, sin mirar ganancias.

## 10. Calidad y ajuste de minutos (2/01, hecho con ENTRENO y SIN mirar ganancias) — salida_calidad.txt, salida_tiempos.txt
- 7.923 partidos, 47 anulados, 7.876 válidos (7/10/2026–1/01/2027), 7.870 con 4 cuartos. Marcador final = resultado en el 100 %. Suma de cuartos = final en el 100 %. Prórroga: 2,7 %.
- FALLO DE MI DESCARGA corregido al cargar: en 7.579 mercados del archivo histórico el precio quedó dividido entre 100 dos veces. Se detecta porque ningún vendedor pasa de 0,0101; se multiplica por 100.
- `ini` = hora programada en todos los partidos: no es la hora real. Pero el precio dice el reloj con claridad: el 1.er cuarto acaba hacia el min 6, el descanso hacia el 12, el 3.º hacia el 18 y el final hacia el 23-25. Yo había supuesto partidos de unos 60 minutos: los momentos 15/25/35 caían fuera.
- Momentos cambiados a los finales de cuarto: 15→7, 25→13, 35→19. Regla: primer minuto en que el cuarto siguiente empieza a pesar en el precio (> 0,015 por punto). D9: 3-13 y 13-21. TQ = 7 y 13.
- D1/D2 exigen además que el precio del que gana haya subido desde antes del partido (evita colar un marcador futuro si hubo retraso). Ya no se usa la hora de cierre para decidir si el partido «sigue vivo» (era información del final): vale hasta el min 21.

## 11. RESULTADO del examen con precio real (2/01/2027; CIEGO abierto UNA vez)
54 variantes. Pasa a CIEGO una: **D1, el que gana por 9 o más tras el 1.er cuarto** (min 7, compra min 8). ENTRENO +3,4 % (260, z 1,27), ELEGIR +2,5 % (305, z 1,24), **CIEGO +2,8 % (214, z 0,92): NO APRUEBA** (pedía ≥ 3 % y z ≥ 2).
Todo junto (descriptivo): 779 apuestas, gana el 85,2 %, +2,9 %, z 2,03. Un céntimo peor +1,7 %, dos +0,6 %; una vela más tarde +2,9 %, dos +2,0 %; sin los 5 mejores días +1,4 %; sin los 3 mejores jugadores +1,6 %. Octubre 0,0 %, noviembre +3,8 %, diciembre +3,0 %. Barajado: ver salida_tumba.txt.
Patrón general en el directo: el que va perdiendo está caro. Comprarlo pierde del 15 al 59 % en casi todas las situaciones; comprar al que va ganando queda entre 0 y +7 %, sin pasar el listón salvo D1.
Previas: nada. El índice de jugador o de pareja no gana al precio. El precio predice mejor que el Elo.
## 12. Hechos sin cuota (salida_hechos3.txt): arranque lento → Menos puntos en el resto; tabla de probabilidad por ventaja; propensiones por jugador.
## 13. Regla congelada en papel (2/01/2027)
«D1-9»: sin cambios (prog/faseb.py, variante D1 ≥ 9 a favor). Partidos desde el 2/01/2027. Una sola mirada al llegar a 800 apuestas (unos 9 al día: hacia finales de marzo de 2027). Aprueba con ROI ≥ 3 % y z por día ≥ 2.
NOTA: en `faseb_futbol.py` se añadió, antes de tener datos de fútbol, la misma corrección de escala ×100; las 88 reglas no cambian. `flujo/kalshi_directo.py` corregido para futuras descargas.
