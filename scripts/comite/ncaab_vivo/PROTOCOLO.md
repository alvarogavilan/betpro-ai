# Total en directo con ritmo, faltas y árbitros: muestra independiente en otras ligas (2/01/2027)
**Pregunta.** En la NBA (`../nba_directo`) la primera señal con E en el 10 % más extremo dio +9,3 % (579 apuestas, z 2,18), sin llegar al listón en el tramo ciego. ¿Se repite en otras ligas?
**No hay fase de elegir**: la regla viene de la NBA y cada liga es un examen directo.

## Datos
- Kalshi, velas de 1 minuto (comprobado: caen en cualquier minuto, no cada 5): KXNCAAMBTOTAL (nov 2025 – 14/12/2026), KXNCAAWBTOTAL (mar 2026 – 14/12/2026), KXWNBATOTAL (may – oct 2026). Liquidación = marcador en todas las líneas unidas.
- **Los partidos universitarios desde el 15/12/2026 no se leen** (reservados para exámenes con fecha).
- Jugada a jugada con hora real de cada jugada (sportsdataverse/ESPN). Emparejado con el programa ya usado en `basket_vivo`.

## Regla
- E = previsión de puntos que faltan con todo (ritmo, puntería, tiros libres, faltas del partido y del periodo, bonus, ritmo de los últimos 5 min, árbitros) − previsión solo con marcador, tiempo y línea previa. Regresión (ridge) ajustada SOLO con temporadas anteriores a los precios: masculino 2008-09 a 2024-25, femenino 2019-20 a 2024-25, WNBA 2017-2025. No lleva quintetos (en la NBA sí; allí pesaban poco).
- Árbitros: lo que pitan de más o de menos en sus partidos anteriores (media de los que tienen ≥ 15). Sin trío conocido, valor medio.
- Sin línea previa de una casa se usa la de Kalshi antes de empezar (femenino, 35 % de los partidos; masculino, 5 %).
- Cortes: 10 % y 90 % de E en las temporadas de ajuste, por momento. **Masculino/femenino/WNBA: minutos 10, 20 y 30** (masculino: 10:00 de la 1.ª, descanso, 10:00 de la 2.ª; femenino y WNBA: final de los cuartos 1, 2 y 3).
- E alta → Más; E baja → Menos. Una apuesta por partido: la primera señal que se pueda comprar.
- Precio: reloj real de la última jugada del minuto. Se decide con la primera vela cerrada ≥ 30 s después y se compra en la primera cerrada ≥ 90 s después. Mercado central = precio medio más cerca de 50 (35-65), horquilla ≤ 5 ¢ en las dos velas, volumen > 0 en los 10 minutos anteriores. Más al precio de venta; Menos a 100 − compra; más comisión 7 %·p·(1−p).

## Variantes (12, ninguna más)
Principales (4): masculino · femenino · WNBA · las tres juntas.
Informativas (8): masculino sin los partidos de las reglas activas (trío ≤ −1,1218; trío ≥ 1,7896 con modelo del descanso ≥ 1,5375); masculino solo minuto 10 / 20 / 30; las tres → Más; las tres → Menos; las tres «a pelo» (ritmo tipificado + faltas tipificadas, 10 % extremo); las tres comprando ≥ 210 s.

## Listón
Aprueba una principal con ROI ≥ 3 %, n ≥ 100, z agrupada por día ≥ 2 y que aguante Bonferroni sobre 4 (p de una cola < 0,0125, o sea z ≥ 2,24). Las informativas no aprueban nada.

## Lo que ya se había mirado (se dice)
- Masculino en estos mismos precios: descanso con modelo de ritmo (R1 +0,5 %, n 876; A2 +18,3 %, n 169, activa; C1) y minutos 4-32 con otros modelos (`basket_vivo`, `ola4/directo`), ninguno aprobado. La muestra es nueva para esta regla, no virgen del todo.
- Femenino y WNBA: minutos 10 y 30 con ritmo al 20 % extremo (`ola4/directo`), sin aprobar.
- De esta regla solo se han visto los recuentos de apuestas (`salida/recuento.txt`), no las ganancias.

---
## Resultado (añadido después de abrir; la parte de arriba es la sellada en SELLO.txt)
| principal | n | ROI | z | ¿aprueba? |
|---|---|---|---|---|
| masculino | 1.341 | +7,2 % | 3,32 | **sí** |
| femenino | 135 | +10,5 % | 1,48 | no |
| WNBA | 129 | −6,3 % | −0,77 | no |
| las tres | 1.605 | +6,4 % | 3,19 | **sí** (la sostiene el masculino) |

Masculino sin los partidos de las reglas activas: +5,3 % (1.013, z 2,13). Aguanta otros precios, comprar hasta 10 min tarde y barajar (0 de 1.000); se apoya en faltas y árbitros: solo con ritmo da +0,5 %.
Lo flojo: la ganancia está en el 5 % más extremo (+13,8 %; del 5 al 10 %, −0,3 %); 2026-27 da +4,1 % (z 1,24); y a cuota 1,83 con la línea un punto peor pierde.
Fallo corregido antes de sellar (solo se habían visto recuentos): una columna auxiliar `a2` pisaba el precio de venta.
Detalle: `salida/examen.txt`, `salida/extra.txt`, `salida/robustez.txt`. Regla congelada: `regla_masculino.json`.
Aviso: el ajuste cargó también partidos del 15 al 23/12/2026 (376 masculinos y 232 femeninos): marcador, estadística y línea previa de Kalshi. Entran en la comprobación de puntos de `salida/modelo.txt`, no en el ajuste, ni en los cortes, ni en ninguna ganancia. Sus precios en directo no se han usado.

# ¿Avisar solo con la señal más fuerte? (2/01/2027, escrito antes de calcular)
En Kalshi se vio DESPUÉS de abrir que el 5 % más extremo ganaba +13,8 % y del 5 al 10 % −0,3 %. No vale para elegir con esos datos. Prueba aparte: líneas de la 2.ª parte de casas 2007-21 (`um.pkl`), donde nunca se miró ese corte con esta señal.
**Se avisa solo el 5 % si** en las casas gana ≥ 3 puntos de ROI más que el tramo 5-10 %, y con medio punto peor sigue ≥ +5 %. Si no, se avisa el 10 % aprobado.
Además, sin decidir nada: peldaños de +2 y +4 puntos (acierto y cuota justa) para la escalera.

## Resultado y puesta en marcha (2/01/2027)
- **Repetido desde las velas en bruto** (`verif_mia.py`): 1.341 apuestas, +7,2 %, z 3,33. Dos minutos más tarde, +6,8 %.
- **Corte del 5 %, prueba escrita arriba:** casas 2007-21, 0-5 % **+8,9 %** (n 3.581, z 5,46; medio punto peor +5,7 %) y 5-10 % +5,5 % (+2,4 %). Diferencia 3,4 ≥ 3 y 5,7 ≥ 5: **se avisa solo el 5 %**. En Kalshi, 0-5 %: +14,1 % (n 673, z 4,32).
- Peldaños a precio real de Kalshi (n 570-621): normal 62,0 % a 1,88; +2 67,1 % a 1,67; +4 72,8 % a 1,51. Todos ganan (+10 a +16 %). En el aviso se dicen 57, 63 y 69.
- **Paridad:** código en directo = estudio en 749 momentos (jugadas guardadas) y en 180 de 180 casos leídos de ESPN (diferencia media 0,055 puntos; ninguna señal distinta).
- Sin las apuestas que ya llevan otra regla (26 %): +12,2 % (n 491, z 2,95). Una apuesta por partido.
- **Examen de seguimiento 5/04/2027** con los avisos reales y `vivo.jsonl`; femenino y NBA en papel.
