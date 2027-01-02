# Tenis de mesa con precio de Bet365 (ola 6) — PROTOCOLO, escrito el 2/01/2027 antes de calcular ninguna ganancia
## Datos (solo recuentos; ninguna ganancia mirada)
- Archivo: tenismesa__repos.zip → base frontier_audit.db (cuotas que un programa ajeno bajó de odds-api.io). Hay 39.270 filas de Bet365, no 94.296: 6.536 partidos, 29/9-29/10/2026, ganador + hándicap de sets + total de puntos. Cada fila es un lado.
- No trae ni liga ni hora. La hora se recupera (media hora exacta) porque el identificador del partido es una huella de hora+nombres: 6.536 de 6.536.
- No trae resultados. Se cruzan con tres fuentes que ya estaban en disco: Setka (Polymarket, resultado), TT Elite/Star (Kalshi, resultado, hasta 16/10) y torneos internacionales (marcador con sets y puntos). Quedan sin resultado ~4.900 partidos, sobre todo Czech Liga Pro y ligas polacas.
- Solo valen fotos anteriores al comienzo de la media hora del partido (se tiran 248 tomadas después o dentro). Precio de la apuesta = ÚLTIMA foto válida (mediana 4,9 h antes). Todo resultado usado en una señal debía haber terminado (inicio+60 min) antes de la foto; del mismo día solo se usa el calendario.
- Partidos útiles: 1.473 (Setka Ucrania 871 aprox., Setka Chequia 213 aprox., internacional, TT Elite 155). Cancelados (sin ganador) fuera.
## Épocas (por día UTC, fijadas con el recuento)
ENTRENO 29/9-17/10 (629) · ELEGIR 18-22/10 (396) · CIEGO 23-29/10 (448).
## Listón
1 unidad por apuesta, una por partido y variante (si valen los dos lados, el de mayor valor). z agrupada por día. Pasa a CIEGO: n≥100, ROI>0 y z≥1 en ENTRENO y en ELEGIR. Aprueba en CIEGO: ROI≥3 %, n≥100, z≥2 y p de una cola < 0,05/k si pasan k. El CIEGO se abre una vez y solo para las que pasen.
Aviso de potencia, sabido de antemano: con ~400 apuestas el error del ROI es de ~5 puntos; solo se puede ver una ventaja enorme. ELEGIR tiene 4 días con partidos: la z por día es ahí poco fiable.
## Variantes (73). F=favorito por cuota, S=sorpresa; si empatan en cuota no hay favorito
- S1-S8 tramos de cuota de ganador: [1,01-1,30) [1,30-1,50) [1,50-1,70) [1,70-1,83) [1,83-2,10) [2,10-2,60) [2,60-3,50) ≥3,50.
- H1-H4 hándicap ±1,5 sets: F −1,5 y S +1,5, con cuota del favorito <1,50 y ≥1,50.
- L1-L2 siempre el primero del cartel; siempre el segundo.
- E1-E6 Elo propio (1500; K 48 hasta 30 partidos y 24 después; separado por fuente): valor >0, >5, >10 %, en todo y solo Setka. Exige ≥30 partidos de los dos.
- B1-B2 mezcla logística (logit del precio sin margen y logit del Elo), coeficientes solo de ENTRENO: valor >0 y >3 %.
- K1-K2 hándicap ±1,5 con modelo de sets iguales e independientes sacado de la mezcla: valor >0 y >5 %.
- F1-F8 cansancio (calendario de las 8 h anteriores): ≥2 partidos más que el rival (con/contra); ≥3 y rival ≤1 (con/contra); jugó hace ≤65 min y rival ≥20 min más parado o debutante (con/contra); debutante frente a rival que ya jugó (con/contra).
- C1-C6 cruces: ganador/perdedor del último cruce si fue hace ≤12 h; ídem ≤7 días; ≥5 cruces y ≥65 % ganados (con/contra).
- N1-N4 primera vez que se ven: F/S; jugador con <30 partidos de historial y rival con ≥30 (con/contra).
- T1-T8 hora UTC 0-6, 6-12, 12-18, 18-24: F/S.
- M1-M2 movimiento ≥3 % entre la primera y la última foto: seguir/contra. (Solo 32 partidos con dos fotos: no evaluable de antemano.)
- X1-X4 sets largos (últimos 20, mínimo 10): media de los dos de partidos a 5 sets ≥35 %: S +1,5 y S ganador; ≤25 %: F −1,5 y F ganador.
- I1-I3 cuotas iguales: primero; segundo; el de más Elo.
- P1-P4 total de puntos (solo internacional): Más; Menos; lado del modelo (media de puntos recientes de los dos frente a la línea, diferencia ≥3); el contrario.
- R1-R2 racha: ≥4 de los últimos 5 y rival ≤2 (con/contra).
- G1-G8 por grupo (Setka UA, Setka CZ, TT Elite, internacional): F/S.
No evaluables de antemano por muestra (<100 en alguna época): M, P, TT Elite e internacional solos.
## Resultado (2/01/2027, añadido después; el texto congelado está en PROTOCOLO_congelado.md, huella en CONGELADO.sha256)
73 variantes, 23 con ≥100 apuestas en ENTRENO y ELEGIR, 0 pasan. CIEGO (23-29/10) SIN ABRIR. Ver salida_f.txt y salida_g.txt.
El precio está muy bien puesto: decía 63,3 % para el favorito y ganó el 64,3 % (1.025 partidos). Margen 7,8 % en ganador y hándicap, 9,2 % en totales.
Mano caliente (F5): +17,8 % en ENTRENO (n 247) y −9,6 % en ELEGIR (n 235): cae. Dentro de ENTRENO, TT Elite +26,8 % (n 91), elegido a posteriori y sin partidos en ELEGIR ni CIEGO: pista, no prueba.
No evaluables: movimiento de cuota, totales, cruce del mismo día, cansancio fuerte, TT Elite, Czech Liga Pro y ligas polacas (4.840 partidos con precio y sin resultado).
