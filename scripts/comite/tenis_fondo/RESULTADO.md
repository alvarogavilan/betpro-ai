# Tenis a fondo (22/12/2026): ninguna ventaja aprobada

**Conclusión.** 3.045 variantes (1.317 con muestra suficiente) en unos 59.000 partidos individuales de todos los niveles, ITF incluida.
Pasan ENTRENO+ELEGIR 13; por azar se esperarían unas 33. En CIEGO **no aprueba ninguna**. No se activa nada.
Queda una regla para seguir en papel (Kalshi, ITF en directo), que hoy pierde en cuanto se paga 1 céntimo peor.

## Qué era nuevo
- **ITF y UTR en Polymarket**: 39.592 partidos (mayo-dic 2026) con cada compra real; antes no se habían descargado.
- **Kalshi con el libro minuto a minuto** (precio de venta real y su comisión): 21.988 mercados de ganador de partido y de set, al azar entre 181.141.
- Hándicap de sets y juegos, 2.º set, movimientos de 2 a 24 h antes, y Polymarket frente a la media de ~21 casas.
- Cansancio, clasificados, lucky losers, cambio de continente, altitud, noche, retiradas y calendario **contra precio ejecutable** en todos los niveles.

## Protocolo
- Fases fijadas antes de mirar resultados: ENTRENO < 1/7/2026 ≤ ELEGIR < 1/10/2026 ≤ CIEGO. Para las casas, 50/25/25 % por fecha (cortes 4/11/2025 y 27/5/2026).
- Pasa: z > 1 en ENTRENO y en ELEGIR con n ≥ 80 y ≥ 40 (Polymarket contra casas: 60 y 40). CIEGO se abrió una vez, solo para las 13 que pasaron, con el umbral corregido ya escrito en el commit anterior (z > 2,67 = 0,05/13).
- Precio en Polymarket: primera compra real de ≥ 5 $ posterior a la señal + 1 céntimo + comisión 0,05·p(1−p). En Kalshi: precio de venta un minuto después + 0,07·p(1−p).
- Un partido anulado (0,50/0,50) cuenta con su pago real en Polymarket. En Kalshi queda fuera el 3 % que se liquida a un valor intermedio.

## Las 13 que llegaron a CIEGO
| Regla | Mercado | ENTRENO n / ROI / z | ELEGIR n / ROI / z | CIEGO n / ROI / z |
|---|---|---|---|---|
| Líder ITF con oferta ≥ 0,90 → comprar al líder | Kalshi, directo | 649 / +1,3 % / 1,39 | 1.096 / +2,0 % / 2,89 | 1.086 / +0,6 % / 0,70 |
| Igualado (0,50-0,60) y min 60 con el favorito a 0,20-0,35 → el que va ganando | Polymarket, directo | 404 / +4,2 % / 1,48 | 254 / +4,5 % / 1,29 | 213 / −1,0 % / −0,26 |
| Igualado y min 60 con el favorito a 0,90-0,98 → favorito | Polymarket, directo | 137 / +2,4 % / 1,04 | 111 / +2,3 % / 1,41 | 70 / −5,9 % / −1,56 |
| Favorito 0,80-0,90, min 120 a 0,65-0,80 → favorito | Polymarket, directo | 92 / +5,8 % / 1,05 | 68 / +10,2 % / 1,69 | 48 / −11,0 % / −1,19 |
| Menos juegos en el 1.er set, a 0,60-0,80 | Polymarket, directo | 311 / +4,5 % / 1,34 | 42 / +11,8 % / 1,55 | 2 (sin muestra) |
| Polymarket ve valor a la cuota media de las casas | Casas, ganador | 190 / +15,0 % / 1,62 | 51 / +20,5 % / 1,16 | 17 / +1,9 % / 0,07 |
| Polymarket ve valor ≥ 2 % a la mejor cuota (con tope) | Casas, ganador | 883 / +8,1 % / 2,06 | 321 / +8,1 % / 1,28 | 200 / −6,2 % / −0,72 |
| Línea que sube ≥ 0,02 → seguir, a la mejor cuota | Casas, ganador | 3.400 / +2,7 % / 1,51 | 1.673 / +5,4 % / 2,23 | 1.697 / +0,2 % / 0,07 |
| Igual, solo no favoritos | Casas, ganador | 1.178 / +7,0 % / 1,65 | 543 / +7,2 % / 1,16 | 644 / +0,5 % / 0,08 |
| Sube ≥ 0,04 → seguir | Casas, ganador | 1.981 / +3,0 % / 1,35 | 962 / +3,5 % / 1,17 | 936 / +1,4 % / 0,43 |
| Sube ≥ 0,07 → seguir | Casas, ganador | 745 / +4,8 % / 1,40 | 353 / +8,2 % / 1,76 | 311 / +1,9 % / 0,34 |
| Sube ≥ 0,07, favoritos → seguir | Casas, ganador | 533 / +4,8 % / 1,48 | 273 / +7,4 % / 1,68 | 212 / −1,5 % / −0,28 |
| Igual, mejor cuota con tope del 2 % | Casas, ganador | 533 / +3,4 % / 1,07 | 273 / +6,7 % / 1,53 | 212 / −2,7 % / −0,51 |

«Mejor cuota» supone tener cuenta en las ~21 casas; a cuota media, seguir la línea no pasa ninguna fase previa.

## Variantes por estudio
| Estudio (salida en `salidas/`) | Variantes | Con muestra | Pasan | Azar | Aprueban |
|---|---|---|---|---|---|
| Antes del partido (`previo`) | 685 | 378 | 0 | 9,6 | 0 |
| Directo en Polymarket (`directo`) | 750 | 428 | 4 | 10,8 | 0 |
| Hándicap y 2.º set (`handicap`) | 281 | 38 | 0 | 1,0 | 0 |
| Kalshi (`kalshi`) | 1.031 | 226 | 1 | 5,7 | 0 |
| Polymarket y casas (`poly_vs_casas`) | 154 | 104 | 2 | 2,6 | 0 |
| Casas a cuota media / mejor cuota (`casas`) | 84 / 60 | 83 / 60 | 0 / 6 | 2,1 / 1,5 | 0 |

Muchas variantes se solapan, así que el azar es orientativo. El ROI medio de las variantes con muestra ronda −6 a −10 %: es el coste, sin señal.

## Lo que enseña cada idea
- **Elo de todos los niveles + precio**: no mejora la predicción (pérdida logarítmica 0,5778 con el precio solo, 0,5779 con Elo; 29.810 partidos).
- **Torneos menores**: en Polymarket e ITF de Kalshi el precio está igual de ajustado que en el circuito. En casas, el margen ITF es del 7,9 % frente al 5,1 % (foto de noviembre de 2026, solo descriptiva, casi siempre una sola casa).
- **Cansancio, viajes, clasificados, casa, altitud, calendario**: 0 de 197 con muestra. Varias (altitud, lucky loser, retiradas por jugador) no juntan partidos suficientes.
- **Break y remontada**: ni seguir el salto ni ir en contra gana, en Polymarket ni en Kalshi.
- **Retiradas**: un jugador que se retiraba mucho lo sigue haciendo (correlación 0,58; el quinto más frágil, 3,3 % frente a 0,8 %), pero apostar con eso no reunió muestra. La retirada antes de acabar el 1.er set ocurre en el 0,4–0,8 % de los partidos.
- **Kalshi contra Polymarket**: las diferencias de 2-4 céntimos en directo no pagan el coste.

## Dos espejismos corregidos
1. El primer cálculo previo daba +24 a +56 %. Usaba como referencia un precio **posterior** a la compra. Con la referencia a −30 min y la compra después, pasa 0.
2. Polymarket contra casas daba +15 a +20 % a cuota media. Había partidos ya empezados con la hora mal puesta (precios de 0,999 «10 min antes»). Con el precio de 30 min antes y horas que coinciden, a la mejor cuota con tope queda en −4,8 % y −8,3 %.

## Regla para seguir en papel, sin dinero
Kalshi, series KXITFMATCH y KXITFWMATCH: desde el minuto 10, cuando la oferta de compra de un jugador llega a 0,90, anotar una compra al precio de venta un minuto después, si está a ≤ 0,98 y el diferencial es ≤ 6 céntimos. Una por partido.
- Diagnóstico sin exigir precio previo: +0,7 / +1,5 / +0,9 % por fase; con 1 céntimo de deslizamiento, −0,3 / +0,4 / −0,2 %.
- Serían del orden de 4.000 al mes extrapolando la muestra. En Polymarket la misma idea da entre 0 y −2,4 %.
- Solo merece dinero si el papel, con el precio que realmente se puede comprar, supera +1 % con z > 2,67. No se ha comprobado si Betfair ofrece esos partidos en directo con liquidez.

## Aviso sobre «Tenis ATP · Elo por superficie» (hoy en «uso»)
No es la misma regla: aquella combina Elo, experiencia, saque y resto contra Pinnacle (204 apuestas a ciegas). Pero en 2025-26, con 11.322 partidos y ~21 casas, el Elo solo contra la apertura a cuota media pierde en ATP: −5,3 % y −10,7 % con diferencia ≥ 0,03, y −1,2 % y −15,4 % con ≥ 0,10.
Conviene repetir su examen con datos posteriores antes de subir importes. No se ha cambiado nada.

## Lo que no se pudo probar
- **Bet365 y Betfair directamente**: no hay histórico gratuito permitido por partido. Las casas se miden con la media y la mejor cuota de un agregado.
- Challenger e ITF en casas con historia: solo hay un mes. tennis-data.co.uk devolvió 403 y no se insistió.
- Kalshi, resto de mercados (juegos, hándicap, marcador exacto): la descarga por minuto era demasiado grande y se cortó; no hay precio analizado.
- Puntos que defiende cada jugador y tamaño disponible en el libro: sin dato.
- ITF y UTR solo desde mayo de 2026: una temporada parcial.

## Reproducir
Datos: workflow `tenis-fondo.yml` → release `tenis-fondo`, más `tenis_ops.jsonl.gz` de `directo-mundial`. Orden: `base.py` → `estado.py` → `previo.py`, `directo.py`, `handicap.py`, `poly_vs_casas.py`, `kalshi.py`; `casas.py` y `retiradas.py` aparte. El último argumento opcional abre CIEGO.
Fuentes: Jeff Sackmann / Tennis Abstract (CC BY-NC-SA 4.0, solo investigación), Live Tennis API (CC BY-NC 4.0), cuotas de minmaxxxer y Cito API (CC BY 4.0), APIs públicas de Polymarket y Kalshi.

## Filas propuestas para la app (`merc-data`)
```json
["Tenis", "ITF, Challenger, WTA 125 y clasificaciones (ganador, sets, hándicap)", "no", "39.592 partidos ITF/UTR + 24.888 del resto, compras reales", "Ninguna aprueba a ciegas"],
["Tenis", "Cansancio, viajes, clasificados, casa, altitud, calendario", "no", "197 variantes con muestra", "Ninguna pasa contra precio real"],
["Tenis", "Directo: break, 1.er set, 3.er set, rematar", "no", "428 variantes en Polymarket y 226 en Kalshi", "4 y 1 llegan al examen a ciegas; no aprueba ninguna"],
["Tenis", "Seguir la línea de las casas (apertura a cierre)", "no", "11.322 partidos, ~21 casas", "A cuota media pierde; a la mejor cuota, +0,2 a +1,9 % sin significación"],
["Tenis", "ITF en directo: líder a 0,90 (Kalshi)", "vigila", "1.086 a ciegas, +0,6 %, z 0,70", "Solo en papel; con 1 céntimo de deslizamiento no gana"]
```
