# Estudios publicados en el mundo: qué se prueba (31/12/2026, escrito ANTES de mirar resultados)
Se leen 30-50 estudios (tabla en `ESTUDIOS.md`) y se prueban 7 causas físicas o humanas no hechas antes. Las cifras publicadas no cuentan como prueba.

**Precio.** Fútbol de Europa: football-data.co.uk. Desde jul-2019, cuota de cierre de Bet365 (real). Antes, el ganador es Bet365 (real) y goles/hándicap son la MEDIA de casas (se marca «media»). Resto de ligas y fútbol americano: línea de ESPN (cuota real de casa) de `mapa/base.pkl`. Béisbol universitario: apertura de `trara/uni_x.pkl` (1,87 si no hay cuota).
**Listón.** A CIEGO solo pasa lo que gane con z > 1 en ENTRENO y en ELEGIR (n ≥ 30 en cada una). Aprueba: ROI > 0, z agrupado por día ≥ 2, n ≥ 100, mayoría de años en verde, y luego cuota 3 % peor, cortes vecinos, sin los 3 mejores días. Se abre una vez; no se retoca.

| Regla | Causa publicada | Señal (cerrada) | Apuesta |
|---|---|---|---|
| A1 | Aire sucio → menos pases y carreras, más faltas (Lichter 2017; China 2024) | PM2,5 previsto la víspera ≥ 35 µg/m³ y ≥ 2 veces lo normal en ese sitio y fechas; fútbol | Menos 2,5 (o la línea) |
| A2 | Lo mismo, fuerte | ≥ 55 µg/m³ y ≥ 2 veces | Menos |
| A3 | Peor pase en la NFL con aire sucio (PMC9819793) | como A1; NFL y universitario al aire libre | Menos |
| A4 | Más errores en béisbol con aire sucio (mismo) | como A1; béisbol universitario | Más |
| B1 | El local débil pierde su ventaja en días no habituales (Goller y Krumer 2020, datos 2007-17) | liga en la que ese día de la semana fue < 10 % de los partidos de los 730 días anteriores (≥ 200 partidos); el local NO es favorito | visitante al hándicap |
| B2 | igual | igual | visitante, ganador |
| C1/C2 | Cambios de reglas (5 cambios, añadido largo, portero 8 s, balón): la línea va por detrás del nivel de la liga | últimos 100 partidos de la liga (días anteriores): z de «más de 2,5 reales − previstos» ≥ 1,5 / ≤ −1,5 | Más / Menos 2,5 |
| C3/C4 | Ventaja de campo que cambia (sin público, VAR): Winkelmann 2021, Fischer 2021 | igual con victorias locales, ≥ 1,5 / ≤ −1,5 | local / visitante al hándicap |
| D1/D2 | Club en suspensión de pagos: sueldos sin cobrar, venta de jugadores | concurso (lista de Wikipedia, Inglaterra y Escocia, 2005-25), partidos del día 1 al 90 | contra el club: hándicap / ganador |
| D3/D4 | Lo contrario: el mercado exagera | igual | a favor: hándicap / ganador |
| E1/E2 | Árbitro con poca experiencia, más casero (Goumas 2013) | primeros 5 partidos del árbitro en esa división (Inglaterra 1.ª-5.ª y Escocia 1.ª-4.ª), tras ≥ 2 temporadas de historia de la división | local: hándicap / ganador |
| F1/F2 | Sol bajo de cara: porteros deslumbrados | sol entre 3° y 20° sobre el horizonte al menos 45 min del partido | Más / Menos 2,5 (F2 es el espejo) |
| G1/G2 | Ayuno de Ramadán | ligas de Turquía, Arabia y demás de mayoría musulmana en `base.pkl`, durante el Ramadán | Menos / Más |

19 reglas; por azar llegarían a ciego ~0,5 y aprobarían ~0,01-0,05.
**A en detalle.** Contaminación: previsión REAL de NOAA GEFS-Aerosols (`noaa-gefs-pds`, pasada de las 00 UTC de la víspera, PM2,5 total en superficie, horas 36/42/48/54, la más cercana al inicio). Normal: mediana del mismo sitio y hora, ±20 días de calendario, en los OTROS años. Es rareza, no nivel. No es aire medido.
**Fases.** A, G: ENTRENO oct-2020 a dic-2022 · ELEGIR 2023 a jun-2024 · CIEGO jul-2024 a dic-2026 (A4: 2023-24 / 2025 / 2026). B, C, E: ENTRENO jul-2005 a jun-2014 · ELEGIR jul-2014 a jun-2020 · CIEGO jul-2020 en adelante. F: ENTRENO 2012-jun 2018 · ELEGIR jul-2018 a jun-2022 · CIEGO después. D: pocos casos (norma de casos raros): se juzga toda la familia junta con z ≥ 2, partida en 2005-12 y 2013-25.
**Placebos.** A: la contaminación del mismo sitio 7 días después y sitios barajados. B: día no habitual con local favorito. E: partidos 21-25 del árbitro. D: los 90 días anteriores y el año siguiente. F: sol alto (> 30°).
**Descriptivo aparte (no decide):** goles reales menos previstos en cada señal, para ver si el efecto existe aunque no pague.

## Resultado de A (31/12): 0 de 4 pasan al ciego
Salida en `salida_a.txt`. El ciego no se abrió.

## Añadido H (1/1/2027, escrito ANTES de mirarlo): las dos líneas de la casa se contradicen
Viene del otro equipo (`estudios_eeuu`, E2, aprobada): I = (total − |hándicap|)/2 = puntos que las líneas dejan al débil; si es casi 0, el total está bajo → Más. Aquí, en otros deportes con línea real:
- H1 fútbol femenino (ligas y copas con línea de ESPN): I ≤ 0,25 goles → Más. H2 copas y selecciones masculinas: igual. H3 ligas masculinas de `base.pkl`: igual. Fases 50/25/25 % por fecha.
- H4 hockey: el hándicap es siempre 1,5, así que se usa el ganador: favorito a 1,40 o menos y total ≤ 5,5 → Más. NHL desde 2023 (antes el ganador no es fiable) y universitario masculino. Fases 50/25/25 %.
- H5 AFL y NRL, hombres y mujeres (líneas de Betfair 2021-26): I en el 5 % más bajo de ENTRENO de cada liga → Más. Fases 2021-23 / 2024 / 2025-26.
Rugby union y balonmano: no hay línea histórica gratis con total y hándicap a la vez (solo decenas de partidos de Smarkets de diciembre de 2026): sin datos.
Mismo listón. Total del estudio: 19 + 5 = 24 reglas.

## Resultado final (1/1/2027): 24 reglas, 0 pasan al ciego, 0 aprueban
Tabla y lecturas en `ESTUDIOS.md`; salidas en `salida_*.txt`. Los ciegos siguen cerrados.
H5: cortes 59,2 (AFL), 18,4 (AFLW), 12,0 (NRL) y 11,0 (NRLW).
