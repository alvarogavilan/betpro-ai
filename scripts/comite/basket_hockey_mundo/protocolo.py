"""PROTOCOLO del estudio de baloncesto fuera de la NBA y hockey fuera de la NHL, fijado el 22/12/2026 ANTES de mirar resultados.

Ya probado y que NO se repite. NCAAB: altitud, descanso, neutral, grandes favoritos, apertura→cierre, árbitros (papel), husos, hora,
rachas, palizas, prórroga, equipos populares, línea de 2.ª mitad, nivel goleador, estadios de la NFL, inicio de temporada genérico,
totales extremos. Baloncesto/hockey del mundo: nada (solo «registra»).

Bloque A — NCAAB masculino con línea de casa (SBR 2007-21 a −110; ESPN core 2017-27 con su cuota real).
 A1 vacaciones de Navidad (18/12-3/1): local sin estudiantes → visitante; más/menos
 A2 repetición del enfrentamiento en la temporada (2.º, 3.º) → menos/más; revancha del que perdió
 A3 último partido en casa (senior night) → local
 A4 torneo de conferencia: 2.º/3.er/4.º día seguido (contra el cansado; más/menos)
 A5 torneos de noviembre en pista neutral: 2.º/3.er día (más/menos; favorito/no favorito)
 A6 primer partido de la temporada de un equipo o de los dos; entrenador nuevo (si hay dato)
 A7 conferencias pequeñas (ambos equipos en la mitad baja del nivel que les da el propio mercado) × favorito/no favorito/local/total
 A8 paliza prevista (hándicap ≥15/20/25) × más/menos
 A9 parón de exámenes (los dos ≥7/≥10 días; solo uno) × más/menos y contra el parado
 A10 coherencia del mercado: línea de hoy frente al nivel implícito en las líneas anteriores de los dos equipos (seguir/contra)
Bloque B — Polymarket y Kalshi, operaciones reales de antes del partido.
 B0 calibración por liga y tramo de precio (favorito/no favorito, local/visitante)
 B1 movimiento de −24 h a −2 h (seguir/contra)
 B2 hockey: back-to-back y tercer partido en cuatro días, viaje largo en la KHL, local que vuelve de gira
 B3 Euroliga: doble jornada (2 en ≤3 días), partido nacional ≤72 h después de Europa, visitante lejano
 B4 local/visitante por liga y por pista (Grecia, Turquía, Serbia) y NCAAW
 B5 principio de temporada (primeros 21 días de cada liga)
 B6 totales y hándicap de la línea principal por liga; escalera de líneas alternativas por tramo de precio
 B7 lo que Kalshi tenga de más (empate a 60', total de goles, 1.ª parte): los dos lados de cada mercado
Bloque C — ¿qué liga está peor calibrada?: pendiente de calibración, sesgo local/favorito, error frente al precio, diferencial,
 movimiento de última hora y volumen.

Fases por fecha, fijadas con el calendario (sin resultados), 50/25/25:
 bloque A: por cuantiles 50/75 % de fecha de los partidos con línea · bloque B: CORTES de abajo.
Precio (B): última operación que demuestra un precio comprable del lado (compra de un tomador, o venta de un tomador del lado
contrario a 1−p), dentro de la ventana y ≥10 min antes de la hora de inicio. Coste Polymarket p + 0,01 + 0,05·p(1−p); Kalshi
p + 0,07·p(1−p). Nunca se filtra por volumen final. Se repite a −60 min para detectar horas de inicio malas.
Una apuesta por partido y variante. z por partido. Pasa a CIEGO: ENTRENO z>1 y ELEGIR z>1. Aprueba: CIEGO ROI>0, z>1,65, n≥80 y
p(una cola) dentro de Benjamini-Hochberg al 10 % sobre TODAS las variantes evaluables. ROI ciego >30 % = sospechosa."""
import calendar
u = lambda *a: calendar.timegm(a + (0,) * (6 - len(a)))
CORTES = {'ncaam': (u(2026, 2, 1), u(2026, 11, 5)), 'ncaaw': (u(2026, 2, 6), u(2026, 11, 8)),
          'hockey': (u(2026, 4, 12), u(2026, 10, 25)), 'basket': (u(2026, 5, 2), u(2026, 10, 29))}
N_MIN = 80


def coste_poly(p): return p + 0.01 + 0.05 * p * (1 - p)
def coste_kalshi(p): return p + 0.07 * p * (1 - p)
