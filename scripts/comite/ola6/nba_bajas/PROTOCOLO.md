# NBA: cuánto vale cada jugador y dónde falla la línea cuando falta alguien (escrito el 2/01/2027 ANTES de calcular ninguna ganancia)
Ya cerrado y no se repite: calendario, árbitros, pistas, parte oficial con precio de Kalshi/Polymarket 2025-26, props, directo. En `ola4/noticias` ya se miró «estrella falta nueva / sigue fuera / vuelve / ≥3 bajas / debut» definiendo la estrella por PUNTOS; ahí solo había hándicap desde 2012 y total desde 2017. Aquí la estrella se define por VALOR y hay línea desde 2007. Lo que se parezca no es dato del todo nuevo en 2012-20; el CIEGO 2020-27 de aquella no se abrió.

## Modelo (ajustado antes, sin mirar líneas; números elegidos con 2004-05 a 2006-07)
`cajas.py` + `modelo.py`, siempre con partidos anteriores: (1) valor de caja por 48 min (18 datos por jugador, incluido el más/menos respecto al equipo; coeficientes con las 8 temporadas previas); (2) corrección por resultados, jugador a jugador, ataque y defensa (tipo más/menos ajustado); (3) minutos esperados de quien está disponible, sumando 240. Salen margen y total previstos. Acierto del margen 2007-15: desviación 11,78.
**Disponible** = habitual (≥12 min de media) que juega ese día. Los suplentes de menos de 12 min cuentan siempre por su frecuencia, para no mirar quién entró en los minutos basura.

## Cuándo se sabe
- Línea de CIERRE: las bajas y el quinteto son públicos 30 min antes; válido y ejecutable, salvo bajas de última hora (límite: sabemos quién jugó, no la hora del aviso).
- Línea de APERTURA: NO se sabía. Se enseña solo como información («cuánto corrige el mercado»), nunca para aprobar.

## Precio
Hándicap 1,909. Total: cuota guardada o 1,909. Ganador: cuota real de cierre. z agrupada por día. Empate con la línea = 0.
## Fases
ENTRENO 2007-08 a 2014-15 · ELEGIR 2015-16 a 2019-20 · CIEGO 2020-21 a 1/12/2026. Temporada regular y eliminatorias. Pasa al CIEGO lo que tenga n ≥ 100, ROI > 0 y z ≥ 1 en las dos. El CIEGO se abre una vez y solo para eso. Aprueba: ROI ≥ 3 %, n ≥ 100, z ≥ 2 y z de p = 0,025/k (k = las que lleguen).

## Definiciones (solo temporada en curso, con su equipo actual)
v = valor por 48 min (ataque − defensa). **Estrella**: ≥ 8 partidos con el equipo, ≥ 28 min, v ≥ 1,5. **Titular fijo**: ≥ 8 partidos, titular ≥ 60 %, ≥ 20 min. falt = partidos seguidos que ya se había perdido antes de hoy (0 = primera ausencia; máx. 29). **Pérdida** = valor (margen) del equipo completo − valor del equipo de hoy; «completo» incluye a quien falta desde hace ≤ 10 partidos.
Si los dos equipos cumplen la señal no hay hándicap; el total vale con que la cumpla uno. «Contra» = contra el equipo que tiene la señal.

## Las 60 variantes
| Familia | Señal | Apuestas |
|---|---|---|
| M | modelo contra línea: hándicap ≥ 2 y ≥ 3,5 puntos; total ≥ 3 y ≥ 5 | con el modelo (4) |
| MB | lo mismo, solo si algún equipo tiene pérdida ≥ 2 | (4) |
| MG | ganador: probabilidad del modelo × cuota ≥ 1,05 (desviación 12) | (1) |
| P | pérdida ≥ 4 y el rival < 2 | contra, a favor, Menos, Más (4) |
| E1 | estrella fuera, falt 0 | 4 |
| E23 | estrella fuera, falt 1-2 | 4 |
| E4 | estrella fuera, falt 3-29 | 4 |
| T2 | ≥ 2 titulares fijos fuera (falt ≤ 29) | 4 |
| DEF | especialista en defensa fuera (≥ 24 min, defensa ≤ −1,5; falt ≤ 29) | contra, Más (2) |
| BASE | base (PG) titular fijo de ≥ 24 min fuera (falt ≤ 29) | contra, a favor, Menos (3) |
| VTA | estrella vuelve tras ≥ 5 partidos fuera | 4 |
| SUP | titular fijo de ≥ 26 min fuera y pérdida del equipo < 0,5 | contra, a favor (2) |
| CORTO | ≤ 7 disponibles con ≥ 12 min de media | 4 |
| TRA | uno de sus 5 primeros partidos con el equipo de alguien de ≥ 24 min que ya jugó esta temporada en otro | contra, a favor (2) |
| ENT | 10 primeros partidos del entrenador nuevo a media temporada (lista escrita de memoria, `entrenadores.py`) | contra, a favor (2) |
| EX | jugador de ≥ 28 min en su primer partido contra su último equipo anterior | contra, a favor (2) |
| FIN | últimos 14 días de la fase regular y pérdida ≥ 3 | 4 |
| B2B | estrella fuera, falt 0, en el segundo día seguido | contra, a favor, Menos (3) |
| DOS | los dos con pérdida ≥ 2,5 | Menos, Más (2) |
| GE | estrella fuera (falt ≤ 29), ganador del rival a cuota real de cierre | 1 |

**1.ª mitad**: no hay línea antigua gratis de la 1.ª mitad antes del partido. Se mide si el resultado de la 1.ª mitad se aparta de lo que tocaría por la línea (reparto ajustado en ENTRENO), como información; no puede aprobar.
Lo que apruebe: medio punto peor, por temporada, sin los 3 mejores equipos ni los 5 mejores días, y azar barajado en el mismo mes (1.000).

## Resultado ENTRENO + ELEGIR (2/01/2027): pasa 1 de 60 (por azar ~1,5)
**MB total ≥ 3**: a algún equipo le falta valor ≥ 2 puntos y el total del modelo se aparta ≥ 3 de la línea → con el modelo. +6,4 % (n 387, z 1,39) y +15,6 % (n 294, z 2,90).
## Fijado ANTES de abrir su CIEGO
k = 1: aprueba con ROI ≥ 3 %, n ≥ 100, z ≥ 2. Con la misma apertura, como información o para tumbarla: medio y un punto peor; por temporada; Más y Menos por separado; sin 3 mejores equipos y 5 mejores días; azar en el mismo mes (1.000); cortes vecinos (pérdida 1,5 y 3; diferencia 2, 4 y 5); solo fase regular; error medio resultado − línea; cuánto se mueve la línea.

## Resultado del CIEGO (abierto una vez): NO aprueba
MB total ≥ 3: **+1,4 % (n 857, z 0,44)**; medio punto peor −0,2 %; sin los 3 mejores equipos −3,4 %; sin los 5 mejores días −0,7 %. Se cierra. El corte vecino «pérdida ≥ 3» da +14,8 / +16,3 / +5,3 % (z 1,15 a ciegas), pero está elegido después de mirar: no vale como prueba.
## Medida (2007-2020, `medida.py`, `control.py`)
Hándicap: la línea de cierre ya cuenta la baja (sobra +0,05 ± 0,06 puntos por punto de valor). Total: NO del todo; por cada punto que cambia el total quien falta, quedan sin contar +0,45 ± 0,10 (ENTRENO) y +0,49 ± 0,12 (ELEGIR); sale igual sin «decisión del entrenador» y con quien ya faltó el partido anterior.
## Regla 61, congelada sin calcular
`regla61.py`. Sería la variante 61 y el encargo fijaba 60: no se ha ejecutado. Aviso: su CIEGO comparte partidos con el de MB, ya abierto, así que no sería del todo limpio; lo limpio son los partidos desde el 2/12/2026.
## Límites
Entrenadores: lista de memoria, sin contrastar con una fuente. Vuelta de la estrella (86 casos) y los dos equipos con bajas (29): sin muestra. Sin línea antigua de 1.ª mitad. Hora del aviso de la baja: no consta. La línea de ESPN 2023-24 puede no ser exactamente la del último minuto.
Nota: J.pkl y P.pkl borrados por espacio; se rehacen con cajas.py (30 s) y modelo.py 300 (5 s).

Coordinación, 2/01/2027: regla 61 en ENTRENO +9,4 % (n 549, z 2,29) y ELEGIR +6,7 % (n 402, z 1,47): pasa. Se abre el CIEGO una vez; listón escrito antes de mirarlo: ROI >= 3 %, n >= 100 y z >= 2,24 (dos reglas llegadas).
Resultado CIEGO regla 61: n 551, +3,7 %, z +0,94 → NO APRUEBA. Lo que sigue (diag61.py) es diagnóstico con todo ya abierto.
