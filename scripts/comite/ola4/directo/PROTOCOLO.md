# Especialista en directo, ola 4 (escrito el 1/01/2027 ANTES de calcular ninguna ganancia)
Solo momentos con pausa. Ya cerrado y no se repite: triples, rachas, ritmo, faltas a secas, bonus, palizas y titulares con faltas al descanso; portero o mariscal cambiado; zona del árbitro; ocasiones; viento al descanso (NFL y NCAAF); modelos de minuto en la NBA.
**Lo nuevo:** quién está y quién no está (lesión en la 1.ª parte, reparto de minutos), el trío de árbitros ANTES del descanso, lanzadores de refresco cansados, entradas extra, superioridad que pasa al periodo siguiente y prórroga.

## Precio
- **SBR:** línea «2H» publicada al descanso (real, no restada), cuota 1,909. Se liquida con prórroga.
- **Kalshi:** primera vela de 1 minuto que CIERRA al menos 60 s después de la señal; se compra al ask (o 1 − bid) + comisión 0,07·p·(1−p); mercado más cercano a 0,50, medio entre 0,35 y 0,65 (MLB y NHL: coste 0,15-0,85, como en `directo_sucesos`), horquilla ≤ 5 céntimos (6 en MLB y NHL). Se comprueba la separación entre velas.
- Una apuesta por partido y variante. Cortes por percentil, solo de ENTRENO.
## Fases
SBR NBA: ENTRENO 2011-12 a 2015-16 · ELEGIR 2016-17 a 2018-19 · CIEGO 2019-20 a ene-2023. SBR NCAAB: ≤ 2014-15 · 2015-16 a 2017-18 · 2018-19 a 2020-21. SBR NFL: 2007-13 · 2014-17 · 2018-21.
Kalshi NCAAB masculino: nov-25 a ene-26 · feb a abr-26 · 1/11 a 14/12/2026 (desde el 15/12 está reservado para el 9/03/2027: NO se mira). Femenino, WNBA, MLB y NHL: 50/25/25 % por fecha (femenino, también cortado el 14/12/2026).
**Pasa al CIEGO:** ROI > 0 y z ≥ 1 (agrupada por día) en las dos primeras, n ≥ 30 en cada una. **Aprueba:** CIEGO ROI ≥ 3 %, n ≥ 100, z por día ≥ 2 (con K variantes que pasen en todo el estudio, el valor de una cola 0,05/K si es más exigente). Lo aprobado en SBR tiene que ganar también a precio real de Kalshi donde haya datos.

## Variantes (dirección fijada por la causa)
**N. NBA al descanso (sustituciones de ESPN + línea 2H).** Titular = quintet inicial; media de minutos = partidos anteriores de la temporada (≥ 5).
- N1 Lesión probable: titular con media ≥ 28 min que se fue y no volvió en la 1.ª parte, con ≥ 9 min de juego seguidos fuera al llegar al descanso y ≤ 2 faltas. Solo un equipo afectado. N1a contra su equipo (hándicap 2H); N1b con media ≥ 32; N1c Menos del total 2H. N1d: el mismo con ≥ 12 min fuera, contra.
  (El corte de minutos fuera se puede comprobar SOLO contra si el jugador vuelve en la 2.ª parte, nunca contra el resultado.)
- (N suma 12: N1 son 4, N2 4, N3 2 y N4 2.)
- N2 Minutos de los 5 titulares en la 1.ª parte menos lo normal (media/2). Diferencia entre equipos, 10 % y 5 % más extremos → a favor del que los ha usado menos. Suma de los dos 10 % más alta → Menos; 10 % más baja → Más. (4)
- N3 Puntos del banquillo en la 1.ª parte menos lo normal: diferencia 10 % y 5 % → contra el del banquillo caliente. (2)
- N4 Máximo anotador de cada equipo (media de puntos previa): puntos de la 1.ª parte menos media/2; diferencia 10 % y 5 % → a favor del que tiene la estrella fría. (2)
**U. Universitario masculino al descanso (línea 2H).**
- U1 Mejor jugador (≥ 12 puntos de media y ≥ 5 partidos) con algún suceso en la 1.ª parte, pero ninguno en los últimos 12 minutos de ella, y ≤ 1 falta → contra su equipo; → Menos. (2)
- U2 Igual que N4: estrella fría, 10 % y 5 % → a favor. (2)
- U3 El equipo que tiene la primera posesión de la 2.ª parte (flecha) → a favor. (1)
**F. NFL al descanso (línea 2H; texto oficial «was injured during the play»).** Jugadores distintos lesionados en la 1.ª mitad que no constan como vueltos. F1 diferencia ≥ 2 → contra el más castigado; F2 ≥ 3 → contra; F3 ≥ 2 defensores lesionados de un equipo (y el otro ≤ 1) → Más; F4 lo mismo → contra ese equipo; F5 ≥ 2 atacantes → Menos; F6 ≥ 2 atacantes → contra. (6)
**A. Universitario masculino con árbitros antes y después del descanso (Kalshi, total del partido).** Trío alto ≥ 1,79, bajo ≤ −1,12 (los cortes de las reglas activas). Ritmo y faltas del minuto k frente a lo normal.
- A1 trío alto + ritmo por encima de la mediana → Más, en k = 8, 12, 16, 28 (4). A2 trío bajo + ritmo por debajo → Menos, en los mismos (4).
- A3 trío alto + faltas ya por encima de la mediana → Más, k = 8, 12, 16 (3). A4 trío bajo + faltas por debajo → Menos (3).
- A5 trío alto solo → Más, k = 4 y 8 (2). A6 trío bajo solo → Menos, k = 4 y 8 (2).
- A7 prórroga: empate al acabar los 40 min → Más / Menos del total (2).
**W. WNBA y universitario femenino, final del 1.er y 3.er cuarto (Kalshi, total).** Ritmo 20 % más alto → Más; 20 % más bajo → Menos. Minutos 10 y 30, dos ligas. (8)
**M. MLB (Kalshi).** Refresco = lanzadores que no abren. Lanzamientos del refresco en los 3 días anteriores.
- M1 al acabar la 5.ª entrada, suma de los dos refrescos 20 % alta → Más; 20 % baja → Menos; diferencia 20 % más extrema → ganador contra el más cansado. (3)
- M2 empate tras 9 entradas → Más; Menos; gana el local; gana el visitante. (4)
- M3 paliza: diferencia ≥ 8 tras 7 → Más; ≥ 8 tras 8 → Más; ≥ 6 tras 6 → Menos. (3)
- M4 los dos abridores siguen tras 5 entradas y cada uno ha visto a ≥ 21 bateadores → Más. (1)
**H. NHL (Kalshi).** H1 superioridad con ≥ 60 s por jugar al acabar el 1.er o 2.º periodo → gana ese equipo; H2 → Más. H3 tras el 1.er descanso → Más siempre (cambios largos). H4 tras el 2.º → Menos siempre. H5 empate tras 2 periodos, uno jugó ayer y el otro no → contra el cansado. H6 inicio de la prórroga → gana el local; H7 → gana el visitante. (7)
Total: 12 N + 5 U + 6 F + 20 A + 8 W + 11 M + 7 H = **69 variantes** (corregida la suma, antes ponía 67). Por azar y sin coste pasarían ~1,7.
Aparte, sin apostar: ¿la línea real de la 2.ª parte de Kalshi (KXNCAAMB2HTOTAL) coincide con total − puntos hechos?

## Resultado de la primera ronda (1/01/2027): 0 de 69 pasan ENTRENO+ELEGIR. Ningún CIEGO se ha abierto.

# Segunda ronda (escrita ANTES de calcularla): ¿se puede afinar la regla que ya tiene dinero?
Regla activa A2 (trío ≥ 1,79 y modelo del descanso ≥ 1,54 → Más de la 2.ª parte). Un filtro solo vale si lo que QUITA pierde o empata en las cuatro muestras (SBR ENTRENO, ELEGIR, 2018-21 y Kalshi) y la diferencia entre lo que deja y lo que quita tiene z ≥ 2 con todo junto. Estos partidos ya se han visto con la regla: no es un ciego, y se dice.
- R1 diferencia al descanso ≤ 10. R2 faltas de la 1.ª parte por encima de la mediana de ENTRENO (el trío ya está pitando mucho hoy). R3 tiros libres de la 1.ª parte por encima de la mediana. R4 ningún equipo jugó ayer. R5 pista no neutral. R6 total previo ≥ 140. **6 filtros.**
- Informativo, sin regla: en Kalshi (solo ENTRENO+ELEGIR), cuántos puntos sobre la línea viva añade el trío y el ritmo en los minutos 8, 12, 16, 20 y 28.

## Resultado de la segunda ronda (1/01/2027)
Ningún filtro cumple el criterio escrito. El único que se acerca es R1: con ≤ 10 puntos de diferencia al descanso la regla da +14,5 % (n 937) y con más de 10, +1,0 % (n 319); z de la diferencia 2,21, pero en Kalshi lo que quita gana +6,1 % (n 38) y es el mejor de 6.
**Comprobación añadida (escrita antes de calcularla; no usa las apuestas de A2 para decidir):** si la causa es cierta (partido igualado → faltas al final → el trío pesa más), la pendiente «puntos sobre la línea por unidad de trío» tiene que ser mayor con ≤ 10 de diferencia que con > 10 en TODOS los partidos que NO son de A2, en SBR y en Kalshi. Y por fases, la pendiente del trío en los minutos 8-16.

### Resultado de la comprobación: la causa se confirma fuera de A2
Puntos sobre la línea por unidad de trío, sin las apuestas de A2: con ≤ 10 de diferencia +0,45 ± 0,08 (SBR, n 19.127) y +0,59 ± 0,16 (Kalshi, n 2.789); con > 10, +0,09 ± 0,11 y +0,07 ± 0,19. z de la diferencia 2,72 en SBR y 2,07 en Kalshi (≤ 2014 no se ve: −0,88). A2 por diferencia: 0-3 +13,2 %, 4-6 +16,0 %, 7-10 +14,9 %, 11-14 +1,2 %, 15 o más +0,7 %.
# Tercera ronda (escrita ANTES de calcularla): apuestas NUEVAS con esa causa (4 variantes)
Predicción = a + b·modelo + c·trío·(diferencia ≤ 10), ajustada en SBR ≤ 2014-15; cortes 10 % y 5 % de cada lado de ENTRENO. Solo cuenta lo que A2 no manda. Más 10 %, Más 5 %, Menos 10 %, Menos 5 %.
Fases SBR de siempre (el tramo 2018-21 y Kalshi ya se han visto con reglas parecidas: no es ciego puro). Aprueba: z ≥ 1 en ENTRENO y ELEGIR; 2018-21 ROI ≥ 3 %, n ≥ 100, z ≥ 2; y Kalshi > 0 en las dos temporadas con z ≥ 1,5. Si no, papel como mucho.

### Resultado de la tercera ronda: no aprueba
| Nuevas (sin A2) | ENTRENO | ELEGIR | 2018-21 | Kalshi 2025-26 |
|---|---|---|---|---|
| Más 10 % | +5,9 % (644) | +8,5 % (944) | +1,2 % (1.080, z 0,40) | +10,8 % (252, z 1,82) |
| Más 5 % | +15,7 % (284) | +8,2 % (428) | +6,3 % (472, z 1,38) | +8,2 % (101, z 0,83) |
| Menos 10 % | +14,0 % (827) | +4,2 % (853) | +10,8 % (843, z 3,36) | **−5,4 %** (468, z −1,09) |
| Menos 5 % | +16,5 % (414) | +11,6 % (464) | +8,8 % (462, z 2,01) | **−1,5 %** (255) |
El Menos gana con las líneas antiguas de las casas y pierde con el precio real de hoy, igual que A1, C1 y C2: no se activa. El Más es casi C1, que ya está en papel.

# Veredicto (1/01/2027): 69 + 6 filtros + 4 = 79 variantes; 0 aprueban
Los CIEGOS de las 69 de la primera ronda NO se han abierto.
**En papel, reglas congeladas hoy:**
1. **A2 solo con ≤ 10 puntos de diferencia al descanso** (filtro R1). Deja +20,2 / +13,6 / +10,3 / +21,8 % y quita −0,6 / +0,6 / +0,5 / +6,1 % (ENTRENO, ELEGIR, 2018-21, Kalshi); con medio punto peor lo que quita pierde en las cuatro (−2,5 / −4,3 / −4,5 / −4,6 %). Barajando la diferencia dentro del mes lo iguala el 3,4 %. Falla el criterio escrito por Kalshi (38 apuestas). Examen: con los descansos grabados desde el 15/12/2026; pasa si lo que quita (> 10) da ROI ≤ 0 con n ≥ 30 y lo que deja da ROI > 0.
2. **Femenino universitario, final del 1.er cuarto** (informativo, muestra mínima): ritmo = posesiones de los dos (tiros − reb. ataque + pérdidas + 0,44·TL) − (14,489 + 0,16316 × total previo). ≥ +2,74 → Más; ≤ −2,91 → Menos del total del partido. ENTRENO+ELEGIR +23,1 % (n 103, z 1,98), juntando los dos lados después de verlos. Examen al acabar marzo de 2027 con partidos desde el 15/12/2026, n ≥ 100, ROI ≥ 3 % y z ≥ 2.
**Comprobado aparte:** las velas de Kalshi del universitario son de 1 minuto y el precio usado cierra 60-120 s después del descanso: A2 no tiene el fallo de las velas de 5 minutos. La línea real de la 2.ª parte de Kalshi solo se puede comparar en 4 partidos: diferencia mediana de 0,3 puntos con «total − puntos».
**Límites:** los cuartos del femenino y la WNBA solo tienen 245-337 partidos con precio jugable; las prórrogas del universitario, 49; el viento por lado del campo en el fútbol americano no se puede probar (no consta qué portería defiende cada uno).
**Fallos y avisos de datos:** la suma de variantes de la primera ronda ponía 67 y eran 69. El total previo del femenino es el de Kalshi un minuto antes de empezar (no hay otra línea en disco).
