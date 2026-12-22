"""PROTOCOLO del estudio de tenis de mesa y esports, fijado el 22/12/2026 ANTES de mirar ningún resultado.

Examen en papel de raqueta/esports del 27/12 (scripts/comite/raqueta/papel_raqueta.py): usa partidos de Polymarket posteriores al
5/12/2026 18:00 UTC. Este estudio NO abre ninguno: todo lo de Polymarket se corta en CORTE, también el CIEGO. Smarkets (TT Elite
Series y Czech Liga Pro) son otras ligas, que no entran en ese examen; por eso ahí sí se usa 9-22/12.

Lo ya probado y que NO se repite: Elo/forma frente al precio, tramos de precio, movimiento del precio, volumen, y todos los
mercados de mapas/rondas/hándicap/totales/props a hora FIJA (previo, +60 y +120 min).

Familias nuevas (los dos lados de cada una; umbrales con ENTRENO+ELEGIR):
 Tenis de mesa  M1 cansancio (partidos ya jugados hoy, diferencia, minutos de descanso) · M2 enfrentamiento repetido (mismo día /
                7 días / historial) · M3 orden en la sesión y racha de la sesión · M4 hora (madrugada) · M5 favorito/no favorito ·
                M6 totales de sets y hándicap · M7 favorito que cae en directo (solo Polymarket)
 Esports        E1 parche nuevo (LoL, Dota 2, CS2) · E2 suplente/cambio de jugador (Dota 2, LoL) · E3 servidor fuera de la región
                habitual (Dota 2) · E4 lado azul/Radiant y primer pick · E5 partidos previos el mismo día y descanso · E6 directo tras
                el mapa 1 (y 1-1, 2-0) detectado en las operaciones · E7 ventaja de oro al minuto 10/15/20 · E8 incoherencia
                entre mercados del mismo partido (serie, mapa, hándicap, total) · E9 LAN frente a online
Precio: operaciones reales. Lado comprable = compra de un tomador de ese lado, o venta de un tomador del lado contrario (1-p).
 Previo: última operación comprable del lado antes del inicio y después de conocerse la señal. Directo: primera operación comprable
 a partir de señal + retraso. Coste = p + 0,01 + 0,05·p·(1-p). Smarkets: cuota back de la última foto previa, comisión 2 %.
 Una apuesta por partido y variante; z agrupado por partido.
Aprueba: ENTRENO z>1 y ELEGIR z>1 (ROI>0 en ambos), CIEGO ROI>0, z>1,65, n>=80, y p del CIEGO (una cola) < 0,05/k, con k = nº de
 variantes a las que se les abre el CIEGO. ROI ciego >30 % = sospechosa: se investiga. Además se informa del total de variantes."""
import calendar
u = lambda *a: calendar.timegm(a + (0,) * (6 - len(a)))
CORTE = u(2026, 12, 5, 18)
ESPORTS = (u(2026, 6, 6), u(2026, 9, 8))          # ENTRENO < a <= ELEGIR < b <= CIEGO  (50/25/25 por nº de partidos)
SETKA = (u(2026, 9, 21), u(2026, 11, 22))
SMARKETS = (u(2026, 12, 16), u(2026, 12, 19, 12))
N_MIN = 80


def coste(p): return p + 0.01 + 0.05 * p * (1 - p)
