# Baloncesto fuera de la NBA y hockey fuera de la NHL

Protocolo fijado en `protocolo.py` y fusionado (PR #1948) antes de mirar resultados. ENTRENO | ELEGIR | CIEGO; z por partido; coste real de cada mercado incluido.

## Veredicto

**Ninguna regla aprobada: 0 de 762 variantes (429 con muestra suficiente).** Pasan ENTRENO+ELEGIR 1 (por azar se esperaban unas 11) y esa falla en CIEGO. Quedan **dos pistas serias para papel**, no para dinero.

| Bloque | Precio | Partidos | Variantes (evaluables) | Pasan | Aprueban | Azar esperado (pasan / aprueban) |
|---|---|---|---|---|---|---|
| NCAAB hombres 2007-26 | cuota de cierre de casa | 83.936 | 124 (120) | 1 | 0 | 3,0 / 0,15 |
| NCAAB mujeres 2019-26 | cuota de casa publicada por ESPN | 12.103 | 124 (88) | 0 | 0 | 2,2 / 0,11 |
| Polymarket, ganador | operaciones reales previas | 16.565 | 194 (111) | 0 | 0 | 2,8 / 0,14 |
| Kalshi, ganador | operaciones reales previas | 11.616 | 146 (83) | 0 | 0 | 2,1 / 0,10 |
| Kalshi, hockey universitario, B.League, LNB, ABA, Serie A y FIBA | operaciones reales previas | 2.302 | 114 (27) | 0 | 0 | 0,7 / 0,03 |
| Kalshi, totales y hándicap | operaciones reales previas | unos 2.000 | 60 (0) | – | – | falta historia |

La que pasó y falló en CIEGO: NCAAB hombres, hándicap ≥4 puntos lejos del nivel de mercado, ir contra: +2,7 % (n 2.955) | +5,1 % (n 1.905) | **−3,2 % (n 1.868, z −1,46)**.

## Pista 1 — Universitario femenino, tercer partido entre las mismas → Menos puntos

Casi siempre es el torneo de conferencia (primera quincena de marzo).

| Grupo (cuotas de casa) | ENTRENO | ELEGIR | CIEGO | Conjunto |
|---|---|---|---|---|
| Mujeres, 3.er enfrentamiento → Menos | +10,0 % n175 z1,38 | +3,9 % n210 z0,62 | **+14,7 % n292 z2,77** | +10,1 % n677 z2,86 |
| Hombres, lo mismo | +2,1 % n2.026 z0,99 | −0,8 % n858 z−0,25 | +6,3 % n902 z2,00 | +2,4 % n3.786 z1,58 |

- **No aprueba** porque ELEGIR se quedó en z 0,62 (hacía falta >1).
- A favor: se anotan 3,1 puntos menos que la línea (**z −5,3**), 59 % de Menos, positivo en las 5 temporadas con muestra y con las 4 casas con muestra. El primer enfrentamiento no lo tiene (+0,65 puntos); el segundo, poco (−0,6).
- Torneo de conferencia femenino completo: +10,0 % n914 z3,29 (mirado a posteriori).
- Hombres en Polymarket, 2026: +23,8 % n63 z2,14. Son partidos que en parte ya están en la tabla: apoya, no confirma por separado.
- En contra: la línea es de cierre y viene de ESPN; no se comprobó que Bet365 diera la misma. En 2025-26 solo hay 35 partidos con línea. No hay mercado previo femenino de totales en Kalshi antes de mediados de marzo de 2026, así que no hay confirmación independiente.
- Hombres, torneo de conferencia con algún equipo en su ≥3.er día seguido → Menos: +9,8 % n359 z1,98 | +7,6 % n110 z0,84 | +7,0 % n147 z0,90. En mujeres sale +5,1 % n148 z0,67.

**Regla exacta para papel (marzo de 2027):** NCAAB femenino, los dos equipos ya se han enfrentado 2 o más veces esa temporada → Menos en «Total de puntos (incluida prórroga)», línea principal, cuota ≥1,80, tomada cerca del inicio. Unos 130-210 partidos al año, casi todos en marzo. En hombres, la misma regla solo se registra.

## Pista 2 — Hockey fuera de la NHL: uno jugó ayer y el otro no

Salió en Polymarket y se fijó la dirección antes de abrir Kalshi. Cada partido cuenta una vez (Kalshi si tenía precio; si no, Polymarket).

| Apuesta al ganador | ENTRENO | ELEGIR | CIEGO | Conjunto |
|---|---|---|---|---|
| Descansado (todas) | +4,8 % n108 z0,54 | +11,9 % n77 z0,65 | +30,6 % n69 z2,90 | +14,0 % n254 z1,92 |
| **Descansado y en casa** | **+19,2 % n63 z1,80** | **+32,3 % n42 z1,07** | **+29,7 % n45 z2,47** | **+26,0 % n150 z2,56** |
| Descansado y fuera | −15,3 % n45 | −12,6 % n35 | +32,4 % n24 | −3,4 % n104 z−0,34 |
| El que jugó ayer | −26,3 % n103 z−3,00 | −43,2 % n68 z−3,96 | −38,3 % n71 z−3,26 | −34,6 % n242 z−5,83 |

- **No aprueba:** faltan partidos (mínimo 80 en ENTRENO y 80 en CIEGO; hay 63 y 45) y el corte «en casa» se eligió después de ver Polymarket. Sin las 3 mejores apuestas baja a +13,8 % (z 2,13).
- Solo con partidos que no tenían precio en Polymarket (los independientes de verdad): descansado +11,7 % n16 | +22,5 % n17 | +38,5 % n20. Mismo signo en las tres fases; el cansado rinde 7,2 puntos menos que su precio (n 68, z −1,25), sin fuerza por sí solo.
- El local descansado gana el 68 % cuando Kalshi le da el 56 %. Un local cualquiera sin ventaja de descanso pierde −8,2 % (n 2.130): no es que el local pague siempre.
- Se mantiene con el precio de una hora antes (+28,3 % en Kalshi, +24,1 % en Polymarket).
- Coincide con lo ya visto en la NHL 2024-27 (`exploracion_8dic/RESULTADOS.md`): mismo signo, mucho menor (+3 a +6 %) y allí no aguantó en 2007-22. Lo lógico es que el tamaño real sea bastante menor que el +26 %.
- Dinero previo típico en Kalshi: 144 dólares por partido. Ahí no caben 100 € sin mover el precio; hace falta comprobar la cuota de Bet365 o Betfair.

**Regla exacta para papel (ya):** AHL, Liiga, SHL, DEL, liga checa, liga suiza y torneos de selecciones; el visitante jugó hace menos de 1,35 días y el local no → local en «Ganador del partido, incluida prórroga y penaltis» (Bet365 «Línea de dinero»; Betfair «Money Line»), no en el 1X2 de 60 minutos. Unas 20-25 al mes, la mitad AHL. Revisar al llegar a 150 nuevas.

## Pista 3 — NBL australiana, no favorito (solo registrar)

+4,4 % n106 z0,32 | +54,4 % n44 z2,07 | +24,2 % n55 z1,33; conjunto +20,4 % n205 z1,98 y +13,0 % sin las 3 mejores. Es una liga elegida entre unas 20: por azar se espera alguna así. La Euroliga hace algo parecido sobre el precio (+4,5 puntos), pero tras el coste queda en +0,4 % (n 598).

## Lo que no dio nada

NCAAB: Navidad sin estudiantes, parón de exámenes, estreno, último partido en casa, conferencias pequeñas, revancha, tras paliza, pista neutral y nivel de mercado, en hombres y en mujeres. Euroliga y Eurocup: doble jornada, local, ir contra el que viene de Europa (en liga nacional, el descansado perdió −16 | −34 | −63 %). KHL: viajes al Extremo Oriente. Hockey: 3.er partido en 4 días, vuelta de gira. Seguir o ir contra el movimiento de precio. Totales y hándicap de Kalshi por línea alta o baja.

## Dónde está peor calibrado el mercado

1. **NBL australiana**: pendiente 0,60 en Polymarket y 0,66 en Kalshi (1 = perfecto); el no favorito gana unos 12 puntos más de lo que dice el precio (z 3,0 y 3,6; casi los mismos partidos).
2. **AHL** (0,76 y 0,69) y **Liiga en Kalshi** (0,61; en Polymarket 0,99): poco dinero y precios que se mueven 8 céntimos en el último día.
3. **Euroliga**, no favorito infravalorado 4,5-4,8 puntos (z 2,2-2,3), justo lo que se come el coste.
4. Aperturas que más se corrigen: KBL, CBA, BSL turca, Lega italiana, LNB, ACB y NCAAB femenino.

La liga adriática (ABA), la B.League, la LNB y la Serie A en Kalshi tampoco dejan nada tras el coste.

Bien calibradas: KHL, BBL, CBA (salvo el local), NCAAB hombres.

## Qué no se pudo probar

- **Portero suplente**: no hay histórico gratis con la hora del anuncio.
- **Empate a 60', total y prórroga en hockey**: ni Polymarket ni Kalshi los ofrecen fuera de la NHL.
- **Cambio de entrenador**: no hay lista fechada y fiable.
- **Pista propia extrema por equipo y principio de temporada en Europa**: solo una temporada y media con precio.
- **Ligas sin precio histórico gratis suficiente**: griega, israelí, polaca, lituana, G League, CHL canadiense. En general no hay precio gratis antes de octubre de 2025 fuera de la NCAAB. No se ha forzado.
- **Total de la 1.ª parte NCAAB**: Kalshi sí lo tiene (unos 1.440 partidos, desde 2026), pero corté la descarga porque los límites de su API la alargaban varias horas. Es lo primero que queda por hacer: workflow `basket-hockey-mundo`, etapa `kops`, series `KXNCAAMB1HTOTAL KXNCAAMB1HSPREAD`.
- **Pista 2 en hockey universitario**: no sirve para confirmarla. Los dos equipos suelen jugar las mismas noches; solo hubo 6 partidos con uno cansado y otro no.

## Trampas detectadas y corregidas

- En Kalshi, `occurrence_datetime` y `expected_expiration_time` son el inicio **más 3 horas** (comprobado en más de 3.000 partidos con hora en el código). Usarlo como inicio metía precios en juego en el NCAAB femenino.
- Pronosticadores que ESPN mezcla con casas (accuscore, teamrankings, numberfire): fuera.
- Lado local distinto según la fuente: lado 0 en Polymarket Europa, lado 1 en NCAA y Kalshi, ambiguo en la AHL de Polymarket (se usó Kalshi).

Salidas completas: `salida_*.txt`. Reproducir: `ncaab.py`, `poly.py`, `kalshi.py`, `kalshi_lineas.py`, `union.py`, `torneo*.py`, `calibracion.py`; datos en la rama `basket-hockey-mundo-datos`.

```json
[
 ["Baloncesto universitario femenino", "Tercer partido entre las mismas en la temporada (torneo de conferencia) → Menos puntos", "registra", "677 partidos 2019-26 con cuota de casa", "+10,1 % (z 2,86); +10,0 / +3,9 / +14,7 % por fase. No aprueba: ELEGIR z 0,62. Papel en marzo de 2027"],
 ["Hockey fuera de la NHL", "Visitante que jugó ayer contra local descansado → gana el local (con prórroga)", "registra", "150 partidos 2025-26, Kalshi y Polymarket", "+26,0 % (z 2,56); +19 / +32 / +30 % por fase. No aprueba: falta muestra. Papel desde ya, unas 20-25 al mes"],
 ["Baloncesto universitario masculino", "Torneo de conferencia, algún equipo en su 3.er día seguido o más → Menos puntos", "registra", "616 partidos 2007-26", "+8,8 % (z 2,31); +9,8 / +7,6 / +7,0 % por fase. No aprueba: z corta. Unas 35 al año, en marzo"],
 ["Baloncesto NBL Australia", "No favorito a ganador", "registra", "205 partidos 2025-26", "+20,4 % (z 1,98), pero elegida entre unas 20 ligas: puede ser azar"],
 ["Baloncesto universitario masculino", "Hándicap 4 puntos o más lejos del nivel de mercado → ir contra", "no", "6.728 partidos", "+2,7 / +5,1 %, y en ciego −3,2 %"],
 ["Baloncesto universitario", "Navidad, exámenes, estreno, último partido en casa, revancha, conferencias pequeñas", "no", "96.000 partidos con cuota", "Nada supera el margen de la casa"],
 ["Euroliga, Eurocup y ligas europeas", "Doble jornada, local, contra el que viene de Europa", "no", "Polymarket y Kalshi 2025-26", "Nada; ir contra el que viene de Europa pierde"],
 ["Hockey KHL", "Viajes al Extremo Oriente", "no", "Polymarket 2025-26", "Nada; mercado bien calibrado"],
 ["Hockey fuera de la NHL", "Portero suplente, empate a 60 minutos, total y prórroga", "sindatos", "Sin precio ni aviso fechado gratis", "No se puede probar"],
 ["Baloncesto mundial", "Cambio de entrenador", "sindatos", "Sin lista fechada fiable", "No se puede probar"]
]
```
