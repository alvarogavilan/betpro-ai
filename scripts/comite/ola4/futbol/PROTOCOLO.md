# Especialista en fútbol mundial, ola 4 (1/01/2027, escrito ANTES de calcular ninguna ganancia)
**Ya cerrado y no se repite:** valor de Bet365 o Betfair contra la media, en bloque (`valor_media/`: 0 de 9); hándicap de cuartos contra 1X2+goles al cierre (162 variantes); césped artificial (168); ascendidos, parón de selecciones, viajes, huso, horario, descanso (315, `futbol_estructural/`); campo nuevo o prestado (35); calor, viento, lluvia y viaje ≥ 2.000-3.000 km con total y hándicap (`verano/`, `futbol_tiempo/`, `rareza_mundo/`); suelo del cero → Más (6). Del encargo, el césped artificial, el calor a primera hora, la vuelta de selecciones, el campo nuevo y los viajes largos quedan así respondidos: **no se vuelven a abrir**.
**Lo que quedó abierto:** en `valor_media/` solo se miró en bloque (hándicap EV ≥ 0: ciego +10,3 %, n 177, sin mejorar el cierre). No se miró por tamaño de liga, día, tramo de cuota, ni «mejor que TODAS las demás casas», ni «cuota parada mientras el mercado se mueve», ni las contradicciones dentro de la propia Bet365.

## Datos y precio
- FD: football-data, 22 divisiones europeas, jul-2005 a dic-2026, leído de nuevo de los CSV con todas las casas. «Previa» = foto de 1-3 días antes; «cierre» = columnas C. Se usa la previa salvo que se diga.
- FDX: los 16 países extra, solo ganador al cierre (Bet365 si está; si no Pinnacle; si no media). ESPN: `mapa/base.pkl`, 97.000 partidos de 90 competiciones con una casa (total, hándicap, ganador). Sin cuota real no se apuesta.
- Goles y hándicap antes de jul-2019: solo hay media de casas (precio «media», peor o igual que el mejor).
- Cuotas: se exige margen de la pareja/terna entre 0 y 15 %; cuota entre 1,10 y 7.
- Justa: sin margen por potencia. λ = goles totales Poisson que igualan la probabilidad justa de Más 2,5. Supremacía S = −(línea de hándicap corregida por sus cuotas) en goles.

## Fases
- F1 (1X2 de FD): ENTRENO ≤ 06/2015 · ELEGIR ≤ 06/2020 · CIEGO después.
- F2 (goles/hándicap donde basta la media antes de 2019): ENTRENO 07/2005-06/2019 (cuota media) · ELEGIR 07/2019-06/2023 (Bet365) · CIEGO ≥ 07/2023 (Bet365).
- F3 (goles/hándicap que necesitan Bet365): ENTRENO 07/2019-06/2022 · ELEGIR ≤ 06/2024 · CIEGO después.
- F4 (FDX): ENTRENO ≤ 2017 · ELEGIR 2018-21 · CIEGO ≥ 2022.
- F5 (ESPN): ENTRENO ≤ 30/06/2024 · ELEGIR ≤ 31/07/2025 · CIEGO después.
z siempre agrupada por día. Pasa a CIEGO: ROI > 0 y z ≥ 1 en ENTRENO y ELEGIR, n ≥ 50 en cada una. El ciego se abre una vez, solo de lo que pasa.
**Aprueba:** CIEGO ROI ≥ 3 %, n ≥ 100 y z ≥ 2 (si pasan k > 1 variantes, z de una cola con p < 0,025/k). Después: cierre, línea un cuarto peor o cuota 3 % peor, sin 5 mejores días ni 3 mejores equipos, cada año, 1.000 barajados en el mismo mes. En A además: que la ventaja contra el cierre justo sea > 0.

## Variantes (85, lado fijado)
**A. Bet365 fuera de sitio en su propio momento** (cuota previa de Bet365 × justa de la media). Tamaño de liga: grandes (E0 D1 I1 SP1 F1) · segundas (E1 D2 I2 SP2 F2) · pequeñas de 1.ª (N1 B1 P1 T1 G1 SC0) · modestas (E2 E3 EC SC1 SC2 SC3). Día: viernes-lunes / martes-jueves. Cuota: < 2 · 2-3,5 · 3,5-7.
- A1 1X2, EV ≥ 1 %: 9 cortes (4 tamaños, 2 días, 3 cuotas). F1. 9.
- A2 goles y hándicap juntos, EV ≥ 0: 4 tamaños + 2 días. F3. 6.
- A3 1X2, Bet365 ≥ 2 % por encima de la mejor de TODAS las demás casas del fichero (sin intercambio; mínimo 4 casas): todo + 4 tamaños. F1. 5.
**B. Contradicciones**
- B1 misma apuesta, dos precios en Bet365. Con línea −0,5 local (o +0,5: visitante −0,5) «gana» se paga en 1X2 y en hándicap. a) 1X2 ≥ hándicap → al 1X2. b) hándicap ≥ 1X2 × 1,05 → al hándicap. Con línea 0, lo mismo contra el «empate no vale» hecho con el 1X2 (cuota × (1 − 1/empate)). c) y d). F3. 4.
- B2 modelo de consenso: logística ajustada en ENTRENO con las probabilidades justas (logit) de media 1X2, Bet365 1X2, Pinnacle (o Betfair si falta), hándicap, λ y línea, para: local, visitante, empate, cubre local (cuartos: solo resultado neto), Más 2,5. Apuesta si prob × cuota previa de Bet365 ≥ 1,02 / 1,05. Mercados: 1X2 (F1 con jul-2012 como inicio, por tener Pinnacle), hándicap (F3), goles (F3). 6.
- B3 favorito grande y total corto → al DÉBIL con el hándicap (el caso de Más ya se cerró): |línea| ≥ 1,5 y λ ≤ 2,7. Espejo: |línea| ≤ 0,25 y λ ≥ 3,2 → empate. FD (F2; empate F1) y ESPN (F5). 4.
**C. Línea rara**
- C1 por campo: λ de hoy − media de λ en los 20 partidos anteriores de ese equipo en casa (mín. 8): ≥ +0,35 / +0,5 → Menos; ≤ −0,35 / −0,5 → Más. F2. 4.
- C2 por liga: λ en el 1 % / 3 % más alto de los 400 días anteriores de la liga → Menos; en el más bajo → Más. F2. 4.
- C3 por equipos: fuerza de cada equipo sacada SOLO de las líneas anteriores (actualización 0,15 por partido, mín. 8). Supremacía de hoy − prevista ≥ +0,35 / +0,5 → contra el local; ≤ −0,35 / −0,5 → contra el visitante (hándicap). Lo mismo con λ: ≥ +0,3 / +0,45 → Menos; ≤ → Más. F2. 8.
- C4 ESPN: total − media del campo ≥ +0,5 → Menos, ≤ −0,5 → Más; total − previsto por equipos ≥ +0,4 → Menos, ≤ −0,4 → Más; hándicap previsto por equipos, diferencia ≥ 0,5 en contra de cada lado (2). F5. 6.
**D. Calendario**
- D1 la liga cambia de goles y la línea tarda: media de (goles − λ) de los últimos 60 partidos de la liga en ESTA temporada ≥ +0,25 → Más, ≤ −0,25 → Menos. Todo el año, y solo hasta la jornada 12 con al menos 30 partidos. FD (F2) y ESPN (F5, con 40 partidos; temporada = corte de ≥ 45 días). 8.
- D2 recién descendido, sus 6 primeras jornadas → en contra al hándicap. F2. 1.
- D3 parón de invierno largo: primer partido de los DOS tras ≥ 40 días sin liga a mitad de temporada → Menos (FD y ESPN juntos, F5), empate y local (FDX + FD al cierre, F4). 3.
- D4 goleada engañosa: perdió el último por ≥ 3 con roja propia y ninguna del rival → a favor al hándicap; ganó por ≥ 3 con roja del rival y ninguna propia → en contra. F2. 2.
- D5 partido único del día en su liga (televisión, dinero del público), ligas de ≥ 16 equipos → Menos; no favorito al hándicap. F2. 2.
**E. Cuota parada:** la de Bet365 al cierre es igual que la previa y la justa de la media del resto ha subido ≥ 4 % en ese lado → a ese lado, a la cuota de cierre de Bet365. 1X2, goles, hándicap (misma línea). F3. 3.
**Ampliado antes de mirar:** A4 = A3 en favoritos (cuota < 2), F1. 1. Y las 9 de A1 se cuentan aunque su suma ya se conocía (0,0 % a ciegas): su ciego no es del todo virgen.
Total: A 21 · B 14 · C 22 · D 16 · E 3 = **76** (el título decía 85: manda este recuento).
**Muestra nunca usada para confirmar lo que apruebe o quede cerca:** cuotas reales de Bet365 de goles y hándicap de 2002-05 (ficheros 0203-0405 de football-data), que ningún estudio había visto.

## Resultado de ENTRENO + ELEGIR (escrito ANTES de abrir el ciego)
76 variantes; pasan 4 (`salida_ab.txt`, `salida_cd.txt`): A2 ligas modestas, A2 viernes-lunes, B2 consenso 1X2 EV ≥ 2 %, B2 consenso hándicap EV ≥ 2 %. De C, D y E no pasa nada.
k = 4 → para aprobar hace falta z ≥ 2,50 en el ciego, además de ROI ≥ 3 % y n ≥ 100. Se abren las cuatro a la vez (`ciego.py`). Aviso: A2 comparte apuestas con el ciego en bloque ya visto en `valor_media/` (+10,3 %, n 177 en hándicap), así que su ciego no es virgen: si sale bien, pide confirmación en 2002-05.

## Resultado del ciego (abierto una vez): 0 de 4 aprueban
A2 modestas +18,1 % pero **n 51** (pedía 100) y z 1,61 · A2 viernes-lunes −0,7 % (n 125) · consenso 1X2 +2,0 % (n 5.389, z 0,91; contra el cierre justo −2,6 %) · consenso hándicap +2,3 % (n 271, z 0,40).
### Dudas de A2 modestas (escritas antes de mirar; ya no pueden aprobarla, solo decidir si va a papel o se cierra)
1. Ventaja contra el cierre con TODAS las apuestas (también si la línea se movió): ganancia esperada con Poisson de λ y supremacía de cierre. Si es real, tiene que ser > 0. 2. Escalera por EV (−3, −2, −1, 0, +1): el rendimiento tiene que bajar de forma ordenada. 3. ¿Cuota mal apuntada? Que la pareja de Bet365 tenga el margen normal y se parezca a la de Pinnacle; repetir sin los casos en que Bet365 se aparta > 10 % de Pinnacle. 4. **Muestra nunca vista 2003-05:** hándicap y goles de Bet365 contra la media de Gamebookers y Ladbrokes (misma línea), EV ≥ 0, ligas modestas (y todas, informativo).
Papel solo si 1, 2 y 4 salen a favor. Si no, se cierra.

### Resultado de las dudas de A2 modestas
1 a favor (+1,7 % contra el cierre, z 4,1), 2 a medias (solo gana desde EV ≥ 0), 4 en contra (2003-05: −9,8 %, n 179). Según lo escrito, **se cierra**: la ventaja creíble es ese +1,7 %, no el +12 % visto, y son unas 20-45 apuestas al año.

## Segunda parte: 15 casas a la vez en ligas de todo el mundo (escrito antes de calcular ninguna ganancia)
**Hallazgo de datos:** los ficheros en bruto de ESPN (`mapa/ligas`, `mapa/verano`) guardan hasta 15 casas por partido, con **Bet365 y Betfair Sportsbook**, de jul-2019 a jun-2024, en 90 competiciones; hasta hoy solo se había usado una casa por partido. Además, apertura con cuota (total, hándicap) desde oct-2023. Solo he mirado recuentos.
**H. Bet365 o Betfair fuera de sitio frente a las demás (cierre contra cierre).** Justa = mediana de la probabilidad sin margen de las demás casas (≥ 4 en 1X2, ≥ 3 con la MISMA línea en total y hándicap; fuera «Live», «Bet 365» (con espacio, es foto en directo), Betradar, bloomberg, pronosticadores, y Bet365/Betfair si es la casa jugada). EV = cuota × justa − 1. Variantes: casa (2) × mercado (1X2, goles, hándicap) × EV ≥ 0 y ≥ 3 % × ligas que están en football-data / ligas que no = **24**. Cuota 1,10-7; EV > 30 % se tira por error. Betfair Sportsbook no da hándicap desde 2023: si no hay muestra, no pasa.
Fases: ENTRENO ≤ 30/06/2022 · ELEGIR ≤ 30/06/2023 · CIEGO hasta 30/06/2024.
Comprobación previa de que el precio era de verdad: cuota de Bet365 de ESPN contra la de cierre y la previa de Bet365 en football-data en los partidos comunes. Si coincide en menos del 60 % de los casos con una de las dos (±3 %), lo que salga no vale como cuota apostable.
**F. Apertura floja en ligas secundarias.** Cuota y línea de APERTURA (Bet365 si la hay, si no ESPN BET, si no DraftKings) contra lo previsto por las fuerzas de los dos equipos sacadas de las líneas de CIERRE anteriores (las de C4). Total: diferencia ≥ +0,3 → Menos; ≤ −0,3 → Más. Hándicap: ≥ +0,4 → contra el local; ≤ −0,4 → contra el visitante. Y movimiento previsto (recta cierre − apertura sobre esa diferencia y la diferencia con la media de la liga, ajustada en ENTRENO) ≥ 0,10 goles → a ese lado, en total y en hándicap. **6** variantes.
Fases: ENTRENO ≤ 31/12/2024 · ELEGIR ≤ 31/12/2025 · CIEGO 2026.
Mismo listón. Recuento total: 76 + 30 = **106**.

### Resultado de H y F en ENTRENO + ELEGIR
30 variantes, 0 pasan; ningún ciego abierto. H: la cuota de Bet365 de ESPN coincide con su cierre de football-data en el 94 % de los casos: dato bueno, y aun así no gana. F: apostar a la apertura a ciegas pierde 7 %, y las seis reglas quedan entre −6 % y +3,5 %, con ELEGIR en verde en las seis. «Movimiento previsto hándicap» se queda a un paso (z 0,83 y 1,24). **El ciego de 2026 sigue cerrado.**

## Tercera parte: la apertura, bien medida (escrito antes de calcular; usa solo ENTRENO y ELEGIR ya abiertos para decidir y 2026 sigue sin mirar)
Causa: en ligas secundarias la casa abre con una línea rápida y la corrige cuando entra dinero. Si sé adónde irá, apuesto antes.
- λ y supremacía exactas (Poisson/Skellam con línea y cuota), no la aproximación lineal de F.
- Fuerzas de los equipos solo con líneas de CIERRE de días anteriores; velocidad elegida por lo bien que prevé el CIERRE (no por ganancia) en ENTRENO.
- Recta que prevé el cierre: apertura, previsto por fuerzas, media de la liga y lo que sorprendió el último partido de cada equipo (margen y goles menos línea). Ajustada en ENTRENO.
- Apuesta si la ganancia esperada con el cierre previsto, a la cuota de apertura, es ≥ 0 %, ≥ 2 %, ≥ 4 %. Mercados: total, hándicap. **6 variantes** (total 112). Fases y listón de F. Si pasan varias del mismo mercado, al ciego va solo la de mayor z mínima.
- Comprobaciones obligadas si aprueba: qué parte de la ganancia viene de aperturas que se corrigen más de 0,75 goles (posible línea mal apuntada); una casa contra otra; lo que queda a 1/4 de línea peor; y que Bet365 tuviera esa misma línea (se puede ver en oct-2023 a jun-2024, cuando están las dos).

### Resultado de ENTRENO + ELEGIR de la tercera parte (antes de abrir el ciego)
Pasa 1 de 6: **total de goles a la apertura, ganancia prevista ≥ 0** (+8,9 % n 475 z 2,01 · +6,8 % n 385 z 1,26; además gana al cierre +3,7 y +1,2 %). Hándicap no pasa (ELEGIR z 0,09, 0,89 y 0,93) y su ciego NO se abre. Mirado en las fases abiertas: 42 de 860 apuestas se corrigen más de 0,75 goles y dan +49 % (posible línea mal apuntada). **Por eso el ciego se da con ellas y sin ellas, y para aprobar tiene que cumplir el listón de las dos formas** (endurecido antes de abrir). Una sola variante: z ≥ 2, ROI ≥ 3 %, n ≥ 100.

## Resultado final (1/01/2027): NO APRUEBA NADA. 112 variantes, 5 llegaron al ciego, 0 aprueban
- **Total a la apertura, ciego 2026: +4,4 % (n 327, z 0,91); sin correcciones > 0,75 goles, +3,6 % (z 0,74). Contra el cierre −1,5 %.** Apostar a la apertura sin elegir: Más −7,3 %, Menos −9,5 %. Falla el listón (z ≥ 2).
- Informa, no prueba: las tres fases juntas +7,0 % (n 1.187, z 2,46); corte ≥ 2 %, +10,5 % (n 486, z 2,29), ciego +11,7 % (n 148, z 1,80).
- **Pega grande:** la línea es de ESPN BET y DraftKings. En los 7.090 partidos con las dos aperturas, Bet365 abría parecido (≤ 0,1 goles) el 58 % de las veces, y solo el 15-19 % de las señales seguían valiendo en Bet365.
- **A papel, regla congelada** (`congelado_apertura.json`, `examen_apertura.py`): ganancia prevista ≥ 2 %. Este corte se eligió DESPUÉS de ver el ciego: 2026 no cuenta como prueba de él. Solo partidos desde el 1/01/2027. Se mira el 1/10/2027 y el 31/12/2027. Aprueba con n ≥ 100, ROI ≥ 3 %, z ≥ 2 y ganancia contra el cierre > 0; y para jugarla, solo si Bet365 ofrece esa misma línea y cuota.
- **Ciegos que siguen SIN ABRIR** (se pueden usar una vez): hándicap a la apertura, 2026; H (15 casas), jul-2023 a jun-2024; todo C, D, E, B1, B3 y A que no pasó.
## Fallos y desviaciones
- La primera versión de F usaba λ lineal; la tercera parte la sustituye por la exacta. C4 y D1 de ESPN siguen con la lineal.
- A1/A2: su ciego en bloque ya se conocía por `valor_media/`.
- El protocolo decía 85 variantes en el título y eran 76; con H, F y la tercera parte, 112.
- En D3 (parón de invierno) solo hay 97 partidos con total: sin muestra para decidir en goles. En D4 solo se mira la roja del partido, no el minuto.
- Betfair Sportsbook en ESPN no trae hándicap: 4 de las 24 variantes de H no tienen datos.
- El endurecimiento «sin correcciones > 0,75 goles» se escribió tras mirar ENTRENO y ELEGIR, antes del ciego.
