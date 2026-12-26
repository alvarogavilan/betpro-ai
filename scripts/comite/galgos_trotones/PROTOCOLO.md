# Galgos y trotones: memoria por categoría y sesgo del mismo día — protocolo escrito ANTES de mirar resultados (26/12/2026)

**Datos.** Betfair Australia/N. Zelanda (Betfair Data Scientists, release `biblioteca-datos`), galgos y trotones ene-2020 → nov-2026; tiempo horario
(lluvia, viento, dirección) de `carreras_tiempo_*`; trote francés (`caballos_francia`). No hay entrenador, conductor, tiempos parciales ni hora de retirada.

**Fases** (las de los dos estudios anteriores): ENTRENO < 17-06-2023 · ELEGIR < 10-03-2025 · CIEGO desde 10-03-2025. 2020 solo alimenta la memoria.
Aviso: el CIEGO de «cajón×sede×distancia, celdas fijas, lay» ya se abrió el 15/12 (+0,7 %); aquí la regla es otra (memoria que se actualiza) y se dirá si se parece.

**Memoria.** Para cada corredor e = gana − p (p = 1/BSP normalizado). Para una categoría c y un día d:
m = Σ e (días < d) / (Σ p (días < d) + K). K = 20 y 60 victorias esperadas. Ventana: toda la historia o últimos 120 días.
Regla: a favor si m ≥ +0,10 / +0,20; en contra si m ≤ −0,10 / −0,20. Solo BSP < 30. La regla depende de la categoría, no del BSP: se puede dejar puesta la
orden «al BSP» antes de la salida (el tope BSP < 30 se pone como límite).

**Precio.** BSP con comisión 10 % (NSW y ACT) y 8 % (el resto): supuesto prudente del rango 7-10 %. Se informa también al 5 %. Errores agrupados por carrera (y por
jornada en las del mismo día). Lay: ROI sobre la responsabilidad. Empates: fracción. Impacto de la propia apuesta (20 € y 50 €) con `carreras_fondo/base.py`.

**Categorías (galgos).** g1 cajón×pista×distancia · g2 ídem×mojado (≥2 mm en 24 h) · g3 cajón×pista×distancia×dirección del viento (4 cuadrantes, ≥15 km/h) ·
g4 cajón×pista×vecino vacío (izq/der) · g5 cajón×fuerza de los dos vecinos (muy por encima/por debajo) · g6 cajón×pista×rango de favorito ·
g7 reserva (9-10) × pista · g8 galgo nuevo en la pista × cajón × pista · g9 pista × banda de cuota · g10 cajón×pista×nº de corredores ·
g11 pista × cambio de distancia · g12 pista × reaparición.
**Categorías (trotones).** t1 número×pista×salida(autostart M / parada S)×distancia · t2 ídem×mojado · t3 número×pista×viento (4 cuadrantes ≥15 km/h) ·
t4 número × retirados por dentro × pista · t5 fila (1.ª/2.ª) × tipo de salida × pista × rango de favorito · t6 pista×banda de cuota ·
t7 nuevo en la pista×número×pista · t8 pista×reaparición · t9 salida parada: número (metros de handicap) × distancia · t10 cambio de tipo de salida/paso (M↔S).
Mercados: ganador y colocado (p de colocado = 1/BSP colocado normalizado a las plazas pagadas; memoria propia).

**Mismo día (S).** Tras ≥ 4 carreras de la jornada (solo las anteriores, y dejando fuera la inmediatamente anterior): s = Σe/(Σp+2) del grupo en esa jornada. Grupos galgos:
cajones 1-2, 7-8, favorito; trotones: números 1-3, segunda fila (≥8), favorito. Regla: s ≥ +0,3 / +0,6 a favor del grupo; s ≤ −0,3 / −0,6 en contra.

**Causas sueltas (U).** Retraso de la salida (≥3 y ≥6 min sobre lo programado) × favorito / BSP 8-30; pista recién abierta (primeros 60 días) × cajones 1-2, 7-8, favorito, cuota 8-30;
pista reabierta tras ≥ 30 días cerrada (primeras 3 jornadas), ídem; poco dinero (tercil bajo de volumen BSP de la carrera) × favorito / 3-8 / 8-30; a favor y en contra.

**Pasa al CIEGO** si en ENTRENO (desde 2021) y ELEGIR ROI > 0 y z > 1, n ≥ 300 en cada una. Se abre UNA vez para las que pasen, juntas.
**Aprueba** si CIEGO ROI > 0, z ≥ 2,4, n ≥ 100, mayoría de años en positivo, y aguanta: K y umbral vecinos, sin las 5 mejores categorías, cuota 3 % peor, 500 repartos
al azar y el impacto de 20 €. Se cuenta todo lo probado.

**Trote francés.** Sin precio de Betfair: solo cuota final PMU (retención 16-28 %). Se mide A/E por puesto×hipódromo×autostart/volte y por metros de handicap; solo interesaría A/E > 1,2 estable.

## Enmienda 1, escrita tras ENTRENO+ELEGIR de la primera ronda (868 variantes, pasan 3) y ANTES de abrir el CIEGO
El CIEGO sigue cerrado; se abrirá una sola vez con lo que pase de las dos rondas. Se añaden causas que faltaban, con la misma rejilla (K, ventana, umbral, ganador/colocado, a favor/en contra):
- a1 animal (sesgo crónico del propio animal, K = 1 y 3) · a2 animal×pista×distancia (K 1 y 3) · a3 animal×mojado (K 1 y 3) · a4 animal×zona de salida (galgos cuerda/centro/fuera; trotones 1-3/4-7/8+) (K 1 y 3).
- c1 criadero/cuadra: primera palabra del nombre (los datos no traen entrenador) · c2 ídem×pista · c3 ídem, solo con ≤ 5 carreras del animal.
- p1 pista×clase×banda de cuota · p2 pista×día de la semana×banda · p3 pista×número de carrera×favorito o no · p4 temperatura (<10, 10-20, 20-30, ≥30 °C)×distancia×banda×estado · p5 debutante (desde 2021)×pista×banda.
- M modelo conjunto: LightGBM con el BSP (o el BSP de colocado) como punto de partida y TODAS las memorias como variables (la H anterior no las tenía). Se entrena
  2021 → 09-2022, para con 10-2022 → 06-2023, umbral en ELEGIR (a favor si ventaja > 0/3/6/10 %; en contra > 0/1/2/4 % de la responsabilidad); pasa si ELEGIR ROI > 0, z > 1,65, n ≥ 300.
  Para el CIEGO se usa el modelo tal cual, sin reentrenar.

## Enmienda 2, escrita tras ver M en ELEGIR y ANTES de abrir el CIEGO (endurece)
M decide mirando el propio BSP y su volumen, que solo se conocen en la salida: no se puede ordenar así, y con 50 € propios el lado «a favor» pasa a −13 %. M queda contada (32 variantes)
pero NO puede aprobar. La sustituye **M2**, que sí se puede ejecutar:
- Probabilidad de partida = libro a la hora programada (`pprog`); memorias calculadas contra ese libro; sin BSP ni su volumen entre las variables.
- Orden (i): «al BSP con cuota límite», límite = la cuota que deja una ventaja u según el modelo; se casa solo lo que cabe (impacto de 20 € y de 50 €, con límite).
- Orden (ii): coger el mejor precio a favor / en contra que había a la hora programada (no se sabe cuánto dinero había).
- Umbrales iguales que M. Pasa si en ELEGIR, con comisión por estado, ROI > 0, z > 1,65, n ≥ 300; la orden (i) tiene que cumplirlo CON el impacto de 20 €.
- Contraste obligado en trotones: tiene que ganar también fuera de la regla ya conocida (en contra de cuota ≥ 20 que acorta ≥ 20 %).

## Candidatas congeladas antes del CIEGO
Probadas: 868 + 768 + 32 (M, sin derecho a aprobar) + 32 (M2) = 1.700 variantes. Pasan al CIEGO 11:
t3 trotones número×pista×viento K20 todo ≤−0,2 colocado en contra · g9 galgos pista×banda K60 todo ≤−0,1 colocado en contra · g1 galgos cajón×pista×dist K20 todo ≤−0,2 ganador en contra ·
p5 galgos debutante×pista×banda K20 todo ≤−0,1 colocado en contra · M2 al libro de la hora programada: trotones a favor >0,10; trotones en contra >0, >0,01, >0,02, >0,04; galgos a favor >0 y >0,03.

## Enmienda 3, escrita DESPUÉS de abrir el CIEGO (corrige una fuga; solo puede quitar aprobados)
En M2 «al libro de la hora programada» se colaron cuatro variables (movimiento frente al VWAP, distancia al mínimo, volumen total y cuota de volumen) que en los ficheros de Betfair
abarcan hasta la salida REAL, unos 57 s después de la hora programada. Es información futura: todos los resultados de M2 al libro quedan ANULADOS, incluido el que pasaba el CIEGO.
Se repite sin ellas (`--limpio`), 32 variantes más; con 6 celdas de trote francés, el total es 1.738. Se mira primero ELEGIR; el CIEGO solo si pasa ELEGIR, avisando de que ya se había abierto.
Desenlace: sin las variables con fuga, 0 de 32 pasan ELEGIR. De las 4 reglas de memoria, solo g1 gana a ciegas (+4,5 %, z 3,11, n 1.313), pero cae a −2,1 % sin sus 5 mejores celdas y su umbral
vecino (−0,15) pierde en ENTRENO: NO aprueba, queda como candidata para papel. Las tres de colocado pierden de −3 % a −13 % con 20 € propios (volumen BSP mediano 22-25 AUD).
