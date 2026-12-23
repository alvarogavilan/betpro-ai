# Patrones repetidos en Polymarket (22/12/2026) — 0 ventajas aprobadas

**Datos.** `poly-operaciones` ya tiene el 100 % de los eventos con volumen (267.414 de 267.414; el informe del 17/12 usó 103.063). Se usan los
partidos (263.322 eventos). De cada mercado se sacan fotos (de −24 h a +5 h) y se compra a la primera operación real posterior, +1 céntimo y
comisión del 5 %·p(1−p). Los errores se agrupan por partido. Reglas en `PROTOCOLO.md`, escritas antes de mirar.

## 1) Los 5 patrones «vigila»: ninguno se confirma
Una apuesta por mercado, solo partidos que NO sirvieron para elegirlos. Precio 0,60-0,80.

| Patrón | n | partidos | ROI | z | ROI sin costes |
|---|---|---|---|---|---|
| NBA hándicap favorito en directo | 6.790 | 1.145 | −2,2 % | −1,8 | +0,9 % |
| Fútbol «No empate» previo (−10 min) | 1.984 | 1.984 | −3,5 % | −2,6 | −0,9 % |
| «No empate al descanso» previo (primera foto) | 261 | 261 | −7,1 % | −1,6 | −4,0 % |
| Tenis Menos juegos en directo | 473 | 430 | −2,0 % | −0,6 | +1,1 % |
| Esports ganador favorito en directo | 10.585 | 10.535 | −3,7 % | −5,9 | −0,9 % |

Después del 17/12: NBA −5,3 % (n 705, 43 partidos), «No empate» −7,2 % (n 40), esports −2,1 % (n 193); los otros dos no tienen muestra (n 3 y 1).
Aquel resultado salía de ponderar por dinero y por posición. Con ese mismo peso, fuera de aquella muestra: +0,4 / −9,1 / −13,9 / +2,5 / +1,4 %, ninguno
con z > 1. **Los cinco pasan a «no».**

## 2) Búsqueda masiva: nada supera al azar
6,04 M de compras posibles en 139.629 partidos; 67,8 M de combinaciones existentes, 2,45 M con muestra suficiente, 200 repeticiones de azar del proceso
entero (1.476 M de estadísticos).

| | Real | Azar (media, p5-p95) |
|---|---|---|
| Pasan ENTRENO+ELEGIR | 7.602 | 5.344 (4.795-6.025) |
| Además CIEGO z > 1,65 | 243 | 93 (64-137) |
| z máximo del CIEGO | 3,71 | mediana 3,23, p95 4,08 (p = 0,12) |
| Superan BH 10 % | **0** | |

Hay más supervivientes que por azar, así que algo de estructura existe, pero repartida en celdas que se pisan (217 distintas, muchas del
mismo grupo de partidos) y ninguna regla suelta llega al listón. Comprar todo a ciegas da −5,7 %.

- **Mejor candidata**: fútbol, «No» al local (X2 en Bet365), 16-20 h UTC, con el local a la baja: +20,2 % en CIEGO (n 150 fotos, 82 partidos, z 3,7). Es la mejor de
  2,45 M. Con una apuesta por partido y tramo 0,55-0,95 se queda en +0,9 % (n 800, z 0,4), y con cuotas de cierre de Bet365 de 2019-25 da **−5,4 %** (n 1.879, z −3,6). **No.**
- **Marcador exacto «Sí» a 0,8-0,9 pasado el +110'** (41 de las 217): +4,5 % en CIEGO, z 2,5. En la zona ancha 0,35-0,95: +1,7 % (n 2.177, z 1,6), y −12 % cuando se opera en los dos lados. **No.**
- **Fallo propio corregido.** La 1.ª pasada daba 391 aprobadas y 59 con BH, encabezadas por «no habrá más goles». El rasgo «ninguna otra línea se mueve» se calculaba
  con operaciones posteriores a la foto. Corregido, esa familia pasa de +2,9 % (z 3,8) a −2,4 % (z −2,0). Por este fallo el CIEGO se vio dos veces.

## 3) Entre mercados y entre casas
**Entre mercados del mismo partido** (597.000 precios derivados, 40.665 partidos). El precio deducido de los mercados principales sí corrige a los derivados:
marcador exacto b = 0,83 (z 10), total de equipo 0,81 (z 7), hándicap de fútbol 0,74 (z 7), mapa 1 de esports 0,63 (z 8), 1.er set 1,04 (z 4). Pero el desvío medio es
de 1-3 puntos y no paga el coste: 44 variantes, 0 pasan. No hay histórico de esos mercados en Bet365.

**¿Anticipa el cierre?** Sí en parte, sin que dé para ganar (fútbol europeo, football-data, unos 2.100 partidos con precio de las dos partes):
- Bet365 recorre hasta el cierre el 29 % de la diferencia que tenía con Polymarket (z 8,8); Betfair, el 47 % (z 8,9). Polymarket también va hacia Betfair en igual medida (48 %): ninguno manda.
- La diferencia media es de 1,0 puntos con Bet365 y 0,6 con Betfair, menor que el margen. Apostar en Bet365 a la cuota temprana cuando Polymarket ve valor (1X2): +5,8 / −73,7 / −47,6 % (n 79/18/14).
  60 variantes, 1 pasa ENTRENO+ELEGIR (1,5 por azar), 0 aprueban.
- **Smarkets** (bolsa parecida a Betfair, 11-21/12, 2.164 partidos, 5 % de comisión): 40 variantes, 0 pasan. Las fotos de Smarkets no guardan la hora exacta de la cuota (margen de hasta ~90 min). Con
  Polymarket leído antes, el valor frente a la última cotización es −4 a −6 %; leído después, +1 a +4 %. La verdad está en medio y con estos datos no se puede decidir.

**Regla para papel (sin dinero):** leer Polymarket y Betfair con ≤ 2 min de diferencia, entre 26 h y 80 min antes; si la horquilla de Polymarket es ≤ 4 céntimos y su punto medio × cuota neta de
Betfair (5 %) ≥ 1,04, anotar la compra en Betfair a esa cuota y la última cuota antes del inicio. Entre 100 y 165 contratos en 11 días. Pasa solo con ≥ 150 partidos, ROI > 0 y z > 1,65. Necesita un registro con hora por cuota, que hoy no existe.

## Sin probar
- **Futuros** (4.092 eventos): quedaron fuera; las fotos dependen de una hora de inicio.
- **Hándicap asiático** Polymarket ↔ Bet365: líneas distintas; no se cruzó.
- **Entre mercados en directo**: hace falta el marcador minuto a minuto.
- El minuto de juego es el del horario programado, no el real.

Ficheros: `extraer.py`, `base.py`, `confirmar.py`, `buscar.py`, `validar.py`, `hora_local.py`, `entre_mercados.py`, `entre_casas.py`, `smarkets.py`, `smarkets_analisis.py` y sus `salida_*.txt`. Datos: release `poly-patrones`.

```json
[
 ["NBA", "Polymarket: hándicap favorito en directo a 0,6-0,8", "no", "6.790 mercados nuevos, 1.145 partidos", "−2,2 % (z −1,8)"],
 ["Fútbol", "Polymarket: «No empate» antes del inicio a 0,6-0,8", "no", "1.984 partidos nuevos", "−3,5 % (z −2,6)"],
 ["Fútbol", "Polymarket: «No empate al descanso» a 0,6-0,8", "no", "261 partidos nuevos", "−7,1 % (z −1,6)"],
 ["Tenis", "Polymarket: Menos juegos en directo a 0,6-0,8", "no", "473 mercados nuevos, 430 partidos", "−2,0 % (z −0,6)"],
 ["Esports", "Polymarket: ganador favorito en directo a 0,6-0,8", "no", "10.585 mercados nuevos", "−3,7 % (z −5,9)"],
 ["Todos", "Búsqueda masiva de patrones en Polymarket (2,45 M de celdas)", "no", "200 repeticiones de azar del proceso entero", "0 superan la corrección; z máx. 3,71 (azar p = 0,12)"],
 ["Fútbol", "X2 en partidos de 16-20 h UTC con el local a la baja", "no", "Bet365 real 2019-25, n 1.879", "−5,4 % (z −3,6)"],
 ["Varios", "Derivado mal puesto frente a los mercados principales del mismo partido", "no", "44 variantes, 40.665 partidos", "corrige el precio, pero menos que el coste"],
 ["Fútbol", "Apostar en Bet365 o Betfair cuando Polymarket ve valor (cuota temprana o de cierre)", "no", "60 variantes, unos 2.100 partidos", "0 aprueban"],
 ["Varios", "Comprar en Betfair con Polymarket ≥ 4 % de valor, leídos a la vez", "vigila", "11 días con Smarkets, 40 variantes, 0 pasan", "sin decidir: falta la hora exacta de la cuota"]
]
```
