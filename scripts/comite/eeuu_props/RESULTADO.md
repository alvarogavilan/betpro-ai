# Props y mercados derivados de EE. UU.: MLB, NHL, NFL, NCAAF (22/12/2026, scripts/comite/eeuu_props/)

**Veredicto: 0 aprobadas.** Unas 8.000 variantes (≈5.300 con muestra suficiente); 14 pasan ENTRENO+ELEGIR (menos que por azar) y ninguna gana el
CIEGO con z > 1,65 al precio real. No se activa nada.

## Lo nuevo: histórico gratis de props con cuota real
La API pública de ESPN conserva los `propBets` de cada partido: **ESPN BET (2024-25) y DraftKings (2026)**, con cuota y línea de APERTURA y la última
antes de empezar. Nadie lo había usado aquí. Descargado (release `eeuu-props`): MLB 6.314 partidos con props (1,1 M de pares Más/Menos), NHL 2.937, NFL 698 con
cuota y 229 solo con la línea (desde enero de 2026 ESPN no guarda la cuota de la NFL). Actas de StatsAPI y ESPN para liquidar.
- El margen de la casa es del 6-8 % por par. La «última» cuota es previa al partido: la hora que marca ESPN es posterior, pero la línea predice el resultado con
  pendiente ≈ 1 y R² de 0,01-0,09 en los mercados de línea alta; si llevara información del directo, el R² sería enorme.
- El precio de apertura se mueve hacia donde va el resultado (pendiente ~0,7-1,3): la apertura es peor pronóstico que el cierre, pero ningún factor
  previo que hayamos probado adivina ese movimiento lo bastante como para pagar el margen.

## Fases
MLB: ENTRENO 2024-25 (4.105 partidos) · ELEGIR abr-jun 2026 (1.014) · CIEGO jul-oct 2026 (1.195). NHL: mar-2024 a jun-2025 (1.834) · 2025-26 (514) ·
sep-dic 2026 (589). NFL: 2023-24 y 2024-25 (505) · sep-nov 2025 (192) · ene-dic 2026 (229, **línea real y cuota supuesta de 1,87**).

## Qué dice cada familia (ROI ENTRENO / ELEGIR a la apertura)
| Idea | Resultado |
|---|---|
| «El público compra Más»: a ciegas por mercado | El **Más pierde mucho más** que el Menos: robos −36/−33 %, dobles −28/−20 %, goles −29/−27 %, asistencias −14/−11 %, carreras −17/−11 %. En esos mercados el Menos pierde solo −1 a −5 %: el sesgo existe pero **no llega a cubrir el margen** en ningún mercado grande |
| Props sueltos de «Sí» (jonrón, 2+ goles, robo, hito) | −5 a −54 %; cuanto más alta la cuota, peor. Nunca comprar |
| Estrellas (línea más alta) → Menos | NFL recepción −8/−1 %; MLB −4/−7 %; ponches +7/−14 %. No |
| Modelo propio (LightGBM: historial, rival, sede, rachas) contra la cuota | NFL y MLB: peor que la casa (−2 a −6 %). NHL: ≈0 (ventaja ≥4 %: +0,9/−4,7 %) |
| MLB ponches: árbitro de home + alineación rival con muchos ponches → Más | −3,9/−0,7 % (n 832/116). Ya está en la línea |
| MLB jonrones y bases con calor, viento fuera, parque y abridor → Más | −17 % / −9 %. No |
| MLB F5 (total y ganador), total por equipo, suma de equipos frente al total | −2 a −9 %; las partes son coherentes con el total |
| MLB cambio de puesto en la alineación, mano del lanzador, vuelta de lesión, lanzamientos previos | No |
| NHL portero suplente → goles o tiros del rival Más; paradas Menos | Total del rival +2,6 % (n 482, z 0,5) a la apertura y −4,3 % al cierre; paradas −7/−8 % |
| NHL tiros a puerta contra rival que concede, b2b | −13/−9 %; rival en b2b +4,0 % (n 809, z 1,0, sin ENTRENO) |
| NFL QB suplente o receptor nº 1 ausente → compañeros | Nada estable (89/85 partidos con suplente; 41/14 sin WR1) |
| NFL viento ≥10 mph medido → Menos de pase (apertura) | ENTRENO −7,1 % (n 474), ELEGIR **+23,0 %** (n 349, z 2,8). No pasa ENTRENO; coherente con el registro viento-props, que sigue |
| Kalshi NFL/NHL/NCAAF: tramos de precio por mercado, partes frente al total (ask real + comisión) | 682 tramos: 3 con z > 2 (por azar, sin margen, ~16). 226 pruebas de partes frente al total: 1 pasa ENTRENO+ELEGIR (NFL total de equipo 1.ª mitad «No» con total alto) y a ciegas +4,0 % (n 93, z 0,2) |

## Las que llegaron al CIEGO
| Regla | ENTRENO | ELEGIR | CIEGO |
|---|---|---|---|
| NHL tiros bloqueados Menos, historial del jugador ≥12 pts por debajo del precio | +7,8 % (609, z 1,6) | +14,1 % (369, z 2,9) | **−6,4 %** (153, z −0,8) |
| NHL tiros bloqueados Menos, rival que permite pocos | +4,8 % (1.137, z 1,3) | +10,4 % (293, z 1,7) | −3,2 % (78) |
| NHL golpes (hits) Menos a ciegas | +25,5 % (129, z 3,9) | +2,9 % (2.787, z 1,6) | sin mercado en 2026-27 |
| NFL placajes/sacks: la línea sube → Menos al cierre | +8,0 % (830, z 2,5) | +8,9 % (607, z 2,2) | +1,5 % (490, z 0,4)* |
| NFL placajes/sacks: línea más alta (15 %) → Menos | +3,6 % (681, z 1,2) | +8,4 % (285, z 1,5) | +7,2 % (602, z 1,64)* |
| NFL carrera contra defensa que concede → Menos | +10,4 % (158, z 1,3) | +7,1 % (239, z 1,3) | −3,5 % (374)* |
| MLB robos Menos, historial por debajo del precio (cuota 1,17) | +2,2 % (1.350, z 1,8) | +2,2 % (331, z 1,1) | +1,0 % (443, z 0,4) |

\* A 1,87 supuesto: ESPN no guarda la cuota de 2026, así que aunque hubiera superado 1,65 no se podría aprobar.

## Único hilo para papel (NO aprobado)
**NFL, placajes en solitario («Total Tackles»), línea ≥4,5 de las más altas de la jornada → Menos a la apertura.** ENTRENO +7,4 % (n 98), ELEGIR +23,2 %
(n 84, z 2,7), CIEGO 61,4 % de acierto (n 345; +15 % si pagara 1,87). Razón posible: el público compra Más en defensores famosos. Es un corte hecho
**después** de ver la familia, la cuota de 2026 es supuesta (con línea 4,5 el Menos suele pagar menos) y con «placajes + asistencias» desaparece (−3,2 %).
Regla para apuntar a mano: ≥1,80 en Bet365 («Placajes del jugador», si lo ofrece); hace falta n ≥ 80 con cuota real. Kalshi y Betfair no tienen ese mercado.

## Trampas encontradas
- **Pares mal emparejados**: 2.500 jonrones «Menos 0,5» a cuota 4-13 (la casa publica varias líneas sin número) daban +24 %; el tiro bloqueado de la NHL pasaba de
  +2,4 % real a +8,3 %. Solución: exigir que el margen del par esté entre 1 % y 20 %.
- **Volumen final en Kalshi**: los mercados NFL «Protected» y «Precise» daban +13 a +30 % comprando «Sí»; el listado solo incluía mercados con alguna
  operación, y los que solo se negocian en directo son los que se cumplen. Con ≥20 contratos previos: −14 %.
- Porteros sin jugar y patinadores con 0:00 se excluyen (apuesta anulada).

## Sin probar
- **NCAAF, jugador**: ESPN no guarda cuota emparejada. **NFL 1.ª mitad y cuartos por jugador**: no hay acta por cuartos gratis cruzada aquí.
- **Carrera en la 1.ª entrada**: ESPN no la trae; sigue siendo válido lo de `mlb_fisico` con Kalshi (≈1.700 partidos, sin ventaja).
- **Polymarket en props**: mercados solo desde 2026, sin reparto en fases posible.
- **Cuánto tarda el precio tras confirmarse el portero o una baja**: ESPN da dos fotos, no la serie. Con apertura y cierre, ninguna de las dos deja margen.
- No hay cuota histórica de Bet365 en props: el precio es de ESPN BET y DraftKings, con margen parecido.

```json
[
 ["MLB","Props de jugador (ponches, hits, bases, jonrones, carreras): estrella, racha, árbitro, viento, calor, alineación","no","6.314 partidos con cuota real de ESPN BET y DraftKings, 3.100 variantes","0 aprobadas; el Más pierde −6 a −36 % y el Menos −1 a −12 %"],
 ["MLB","5 primeras entradas y total por equipo frente al total del partido","no","Cuota real 2024-26","−2 a −9 %, sin incoherencias explotables"],
 ["NHL","Tiros bloqueados, tiros a puerta, paradas, puntos, periodos y portero suplente","no","2.937 partidos con cuota real","0 aprobadas; bloqueos Menos ganaba hasta 2026 y a ciegas pierde −6,4 % (n 153)"],
 ["NFL","Props de jugador: QB suplente, receptor ausente, estrellas, línea que se mueve","no","698 partidos con cuota y 229 a ciegas con línea","0 aprobadas"],
 ["NFL","Placajes en solitario con línea alta → Menos","vigila","+7,4 % (98) / +23,2 % (84) / 61 % de acierto a ciegas (345)","Corte posterior y cuota de 2026 supuesta: solo papel, a 1,80 o más"],
 ["NFL, NHL y NCAAF","Kalshi: partes frente al total del partido","no","908 celdas al ask real con comisión","0 aprobadas"],
 ["NCAAF","Props de jugador","sindatos","ESPN no conserva la cuota emparejada","Sin prueba posible"]
]
```
