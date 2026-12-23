# Deportes individuales: UFC, boxeo, golf, dardos y snooker (23/12/2026)

**Ninguna ventaja aprobada.** 884 variantes registradas (más 38 repeticiones del ganador de UFC a la peor cuota), 329 con muestra suficiente en ENTRENO y ELEGIR.
Pasan las dos primeras fases 4 (por azar se esperaban unas 8) y ninguna aprueba en CIEGO, así que no queda nada que corregir con BH al 10 %.

Protocolo en `PROTOCOLO.md`. Precio siempre comprable: ask de Kalshi + comisión, última compra real de Polymarket + 1 centavo + comisión, cierre de casas para UFC.

## Lo que pasó ENTRENO y ELEGIR

| Idea | ENTRENO | ELEGIR | CIEGO | Decisión |
|---|---|---|---|---|
| Golf, corte: R1 ≥2 golpes mejor que su nivel, comprar «pasa» (Kalshi) | +19,5 % (n 241, z 2,85) | +5,4 % (n 145, z 1,00) | −2,8 % (n 102, z −0,53) | No |
| Golf, golpes de una ronda: P(debajo) 0,70-0,95, comprar «por encima» (Kalshi) | +48,3 % (n 131, z 2,31) | +49,5 % (n 31, z 1,23) | +25,9 % (n 14, z 0,56) | Falta muestra: solo registrar |
| Boxeo: No al boxeador que cotiza a 0,05-0,15 (Kalshi) | +6,1 % (n 71, z 3,50) | +6,9 % (n 47, z 5,53) | −1,2 % (n 47, z −0,31) | No |
| Boxeo: Sí al favorito a 0,85-0,96 (Kalshi; misma familia que la anterior, no se abrió su CIEGO) | +5,2 % (n 88, z 2,55) | +3,7 % (n 55, z 1,25) | — | No |

## Lo que se quedó cerca o parecía lógico y no paga

- **UFC, luchador local fuera de EE. UU.** (6.580 combates 2013-26 al cierre): +8,9 % (n 666, z 2,10) y +12,8 % (n 37, z 0,98). No pasa por dos centésimas. Mirado después fuera de
  protocolo, solo para descartar: 2023-26 +2,2 % (n 289, z 0,41) a la cuota media y −1,6 % a la peor. En Polymarket 2026, −1,7 % (n 51) y −6,3 % (n 24). Descartado.
- **UFC, luchador de derribos en la jaula pequeña del Apex**: +12,1 % (n 235, z 1,78) en 2020-22, −3,8 % (n 206) en 2023-26. Descartado (misma mirada fuera de protocolo).
- **UFC, sustituto con poco aviso**: apostar por él pierde (−23,5 % n 98; −48,0 % n 63 con ≤14 días). Apostar contra él: +1,1 % y +8,8 % (z 0,14 y 0,99): el mercado casi lo descuenta y no pasa.
- **UFC, fallo en el peso**: contra el que falla +4,5 % (n 88, z 0,34) y +13,1 % (n 80, z 1,14). No pasa ENTRENO.
- **UFC, altitud, huso horario y debutante que viaja**: sin beneficio estable en ningún lado.
- **UFC, total de asaltos** (2.817 combates 2019-26 con precio de casas, fases por fecha): ningún grupo (Apex, altitud, sustituto, peso, división, guardia, edad, inactividad, 5 asaltos).
  En 2023-24 el «Más» dio +5,9 % (n 706, z 2,22) pero en ENTRENO −5,7 % (n 1.400, z −2,45). Un modelo propio de duración predice peor que el mercado (Brier 0,2378 contra 0,2317).
- **UFC, método, distancia y asaltos** en Kalshi (200 variantes) y Polymarket (352): 0 pasan.
- **Dardos**: Kalshi 528 partidos con horquilla ≤0,10 de 1.378; Polymarket 248. Precio, formato, mismo día, orden del cartel e inexperto contra habitual: 0 pasan. El favorito en sesión de TV pierde −6,5 % y −9,1 %.
- **Golf**: césped, longitud del campo, turno tarde-temprano y nivel propio, 0 pasan salvo lo de la tabla. En duelos, los rivales salen casi siempre en el mismo grupo: la hora de salida no da margen.

## Regla para registrar en papel (sin dinero)

Golf PGA, mercado de golpes de un jugador en una ronda (Kalshi «round score»; en casas, «golpes del jugador en la ronda, más/menos»). Si el lado «por debajo» está entre 0,70 y 0,95, comprar
el contrario al precio de venta visible antes de la salida, comisión incluida. Un importe fijo por operación. Revisar con 100 operaciones nuevas y exigir ROI > 0 y z > 1,65 agrupando por ronda. Son
cuotas altas: rachas perdedoras largas y pocas rondas independientes (los jugadores de un mismo día dependen del mismo campo).

## Límites

- El cierre de UFC viene de `nlbair/ufc-data` (CC BY 4.0), que declara BestFightOdds como origen; los totales son los que publica la API de ESPN con el nombre de la casa. No es el precio exacto que se
  habría cogido en Bet365. Los factores salen de Wikipedia (volcado oficial) y ESPN; la extracción automática de sustitutos y peso puede dejar casos fuera.
- La fecha en que se conoció la sustitución es la de la noticia citada; cuando falta, solo cuenta en «cualquier aviso».
- Kalshi de método y duración solo existe desde enero de 2026: 193 de 886 carteles no se emparejan (combates cancelados o de otras veladas).
- Tras la primera pasada se cambió el umbral de campo corto o largo a terciles porque «corto» salía vacío, y se corrigió la hora de la foto de Kalshi en UFC y boxeo (cierres de combates cancelados adelantaban la foto). El CIEGO de boxeo ya se había visto y salió igual (−1,2 %); los demás no se habían mirado.
- El formato de dardos se deduce del número de partidos del día.
- **Snooker: sin datos.** Kalshi no lo ofrece y en Polymarket solo hay dos futuros. Boxeo por asaltos y método: 109 combates o menos, casi todos sin horquilla utilizable. Boxeo en casa del promotor:
  solo aproximado con el orden del cartel (el primer nombre pierde −10,0 % y −1,0 %).

Reproducir: `descarga.py` (workflow `individuales.yml`, datos en la rama `individuales-datos`), `tabla_ufc.py`, `ufc_ind.py`, `kalshi_ind.py`, `poly_ind.py`, `golf_ind.py`, `descarte_ufc.py`. Salidas completas en `salida_*.txt`.

```json
[
 ["UFC", "Sustituto con poco aviso", "no", "6.580 combates 2013-26, cierre de casas", "Contra el sustituto (14 días o menos) +1,1 % y +8,8 %; no pasa. Apostar por él pierde mucho"],
 ["UFC", "Fallo en el peso", "no", "168 casos hasta 2022", "Contra el que falla +4,5 % y +13,1 %, dentro del azar"],
 ["UFC", "Altitud, huso horario y debutante que viaja", "no", "6.580 combates 2013-26", "Sin beneficio estable en ningún lado"],
 ["UFC", "Luchador local fuera de EE. UU.", "no", "992 combates 2013-26", "+8,9 % hasta 2019, pero −1,6 % a la peor cuota desde 2023"],
 ["UFC", "Jaula pequeña del Apex", "no", "Ganador y total de asaltos 2020-26", "El luchador de derribos ganaba +12,1 % hasta 2022 y pierde −3,8 % después"],
 ["UFC", "Total de asaltos por tipo de combate", "no", "2.817 combates 2019-26 con cuotas de casas", "0 de 66 variantes pasan; el modelo propio predice peor que la casa"],
 ["UFC", "Método, distancia y asaltos", "no", "Kalshi y Polymarket 2026, 552 variantes", "Ninguna pasa"],
 ["Boxeo", "Favorito muy claro o contra el gran no favorito", "no", "471 combates en Kalshi 2025-26", "+6 % en las dos primeras fases y −1,2 % en el examen"],
 ["Boxeo", "Asaltos, método y lado del promotor", "sindatos", "109 combates o menos con mercado", "Casi ninguno con precio utilizable"],
 ["Golf", "Buena primera ronda para pasar el corte", "no", "488 operaciones en Kalshi 2026", "+19,5 %, +5,4 % y −2,8 % en el examen"],
 ["Golf", "Golpes de una ronda: contra el «por debajo» muy probable", "registra", "176 operaciones en Kalshi 2026", "+48 %, +50 % y +26 %, pero solo 14 en el examen. En papel hasta 100 nuevas"],
 ["Golf", "Césped, campo largo, turno de salida y cara a cara", "no", "3.724 duelos y 4.146 precios de corte", "Ninguna pasa"],
 ["Dardos", "Formato, mismo día, orden del cartel e inexperto contra habitual", "no", "528 partidos en Kalshi y 248 mercados en Polymarket", "Ninguna pasa; el favorito pierde entre −6 % y −9 % en sesión de TV"],
 ["Snooker", "Formato largo, dos partidos el mismo día y clasificados", "sindatos", "Sin mercado en Kalshi ni histórico en Polymarket", "No hay precio previo con licencia clara"]
]
```
