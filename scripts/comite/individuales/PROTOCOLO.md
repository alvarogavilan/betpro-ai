# Protocolo — deportes individuales (UFC/MMA, boxeo, golf, dardos, snooker)

Escrito el 22/12/2026, antes de mirar ningún resultado de las familias nuevas.

**Ya probado, no se repite:** UFC ganador con edad, envergadura, zurdo/diestro, debut, inactividad, KO previo, racha, Elo, favorito,
movimiento de línea, título, 5 asaltos (8/12, 0 aprobadas); golf olas de viento, forma de la ronda anterior; dardos por tramo de precio y
local/visitante (18/12). Estas ideas de la lista del encargo solo se vuelven a mirar donde el MERCADO es nuevo (duración y método).

**Fases.** Ganador UFC con cierre 2013-26: ENTRENO 2013-2019 · ELEGIR 2020-2022 · CIEGO 2023-10/2026. Mercados de Kalshi y Polymarket:
por fecha del evento, ENTRENO 50 % · ELEGIR 25 % · CIEGO 25 % de los combates/partidos con precio (cortes por evento entero).
**Precio.** Cierre de casas: media de la horquilla para medir; hay que ganar también a la peor cuota de la horquilla. Kalshi: ask de la vela horaria
anterior a la primera pelea del día (o al inicio del partido) + comisión 0,07·p·(1−p). Polymarket: última compra real en las 24 h previas + 1 céntimo +
comisión del mercado. Nunca se filtra por volumen final. Se exige precio entre 0,05 y 0,95 y horquilla de Kalshi ≤ 0,08.
**Pasa ENTRENO+ELEGIR** con z ≥ 1 en las dos y n ≥ 30 en cada una; por familia va al CIEGO solo la mejor variante en ELEGIR. **Aprueba** con ROI ciego > 0,
z > 1,65 (agrupado por combate), n ≥ 40, y Benjamini-Hochberg al 10 % sobre TODAS las variantes evaluadas del estudio.

**Familias nuevas (siempre los dos lados):**
- U1 rival cambiado / sustituto con poco aviso · U2 fallo en el peso (el que falla / el rival) · U3 altitud ≥ 1.200 m (favorito, no favorito, local de altura)
- U4 huso horario ≥ 5-8 h más que el rival · U5 público local (país del luchador = sede, rival extranjero; EE. UU. aparte) · U6 Apex (jaula de 25 pies):
  favorito, no favorito, luchador más alto, luchador, pegador · U7 combinación de debutante internacional y viaje
- D (duración y método, Kalshi + Polymarket): D1 tramos de precio de cada mercado (sí/no) · D2 jaula pequeña · D3 altitud · D4 sustituto / peso ·
  D5 peso pesado y mujeres · D6 zurdo contra diestro · D7 los dos ≥ 35 o diferencia de edad ≥ 8 · D8 inactividad ≥ 365 d · D9 modelo (logística con
  combates anteriores a 2025) frente al precio, ventaja ≥ 3/5/8 puntos
- B (boxeo): B1 tramos de precio, favorito/no favorito · B2 primer nombre del cartel (lado del promotor) · B3 método y asaltos si hay n
- G (golf, Kalshi): G1 corte y top-N según turno tarde-temprano / temprano-tarde · G2 cara a cara según hora de salida y descanso ·
  G3 ajuste jugador × longitud del campo · G4 jugador × césped del green · G5 sesgo de precio en cortes y cara a cara
- S (dardos y snooker, Kalshi/Polymarket): S1 formato corto/largo: favorito y no favorito · S2 mismo día: partidos previos y descanso ·
  S3 orden en el cartel (quién figura primero) · S4 clasificado contra cabeza de serie
