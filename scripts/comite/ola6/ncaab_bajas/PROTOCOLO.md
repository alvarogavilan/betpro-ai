# Baloncesto universitario (hombres, mujeres) y WNBA: la baja que ya se veía venir (escrito el 2/01/2027 ANTES de calcular ninguna ganancia)
Idea traída de la NBA (regla 61): la línea del total se queda corta con quien falta. Aquí, donde se vigila menos, y con una señal que se conoce ANTES: «faltó el partido anterior → supongo que falta hoy».

## Lo ya visto antes de escribir esto (sin ganancias propias)
Cobertura, calidad de la línea, tamaño de las señales y número de casos. `cuenta.py` (solo ENTRENO, sin líneas): quien juega ≥15 min y faltó 1 partido vuelve a faltar el 50 % de las veces en hombres (2 partidos 70 %, 3-4 80 %, 5-10 91 %). El efecto calculado es real en el marcador: por cada punto previsto, −0,68 ± 0,09 en el total con la señal «supongo que falta» y −0,9 cuando falta de verdad.
Parecido ya hecho (ola4/noticias): «la estrella faltó ayer, en contra» al hándicap de salida ganó hasta 2021 y dio −0,7 % de 2023-24 en adelante (cierre −2,3 %); «≥3 bajas, en contra» +5,4 % a ciegas, no aprobada. Por tanto **el CIEGO del hándicap no está del todo limpio** desde 2021; el del total universitario no lo abrió nadie con señales de bajas.

## Datos
Cajas de ESPN de sportsdataverse (GitHub): hombres 2006-07 a 2/12/2026, mujeres 2015-16 a 2026, WNBA 2012-2026. Línea de cierre de ESPN/SBR guardada en casa (83.695 · 12.103 · 2.268 partidos). Identificadores de partido y equipo: coinciden ≥99,9 %. Cajas incompletas (minutos < 194 o puntos que no suman): no cuentan.

## Modelo (`cajas.py`, `modelo.py`; ajustes elegidos prediciendo marcadores, sin líneas)
Como en la NBA: valor de caja por minuto (regresión con temporadas anteriores) + corrección por resultados jugador a jugador. Para cada jugador, **ef_t** = minutos esperados/40 × (su valor en el total − media de su equipo) y **ef_m** lo mismo en el margen. Solo partidos anteriores.

## Señales (jugador con ≥5 partidos con el equipo esta temporada y ≥15 min de media). falt = partidos seguidos ya perdidos antes de hoy
| Nombre | Quién cuenta | ¿Se sabe antes? |
|---|---|---|
| **P** (principal) | falt 1-10, efecto × probabilidad de que falte (tabla de arriba) | SÍ, desde el partido anterior |
| **A1** | falt 1-10, supongo que falta | SÍ |
| **A2** | falt 2-10, supongo que falta | SÍ |
| V2 | reapareció en el partido anterior tras ≥3 perdidos | SÍ |
| CORTO | faltan jugadores (falt 2-10, ≥10 min) que suman ≥45 minutos | SÍ |
| E | estreno: jugó el anterior y hoy no | solo cerca del inicio |
| H | falt 1-10 y hoy tampoco juega | seguro solo al empezar |
| TODO / R61 | E + H / definición de la NBA (≥8 partidos, ≥20 min) | solo cerca del inicio |
| V | vuelve hoy tras ≥3 perdidos | solo cerca del inicio |
TOTAL: suma de los dos equipos ≥ c → Menos; ≤ −c → Más. HÁNDICAP: diferencia ≥ c → contra el equipo al que le falta valor. En V y V2, al revés.
Ligas: 3 grandes (ACC, Big 12, Big Ten, SEC, Pac, Big East), 2 medias (American, Mountain West, A-10, WCC, MVC), 1 el resto; el partido lleva la mayor de las dos.

## Las 60 variantes
Las que imprime `estudio.py` (la lista exacta está en el código, con huella): universitario hombres 22 de total y 18 de hándicap; mujeres 5 + 6; WNBA 5 + 4.

## Precio
Cuota guardada; si no hay, 1,909. Línea de CIERRE, salvo dos variantes a la de APERTURA (A1, que ya se sabía entonces). z agrupada por día. Empate = 0.
## Fases
Hombres: ENTRENO 2007-08 a 2015-16 · ELEGIR 2016-17 a 2020-21 · CIEGO 2021-22 a 2/12/2026. Mujeres (40/30/30): corte 28/01/2023 y 29/12/2023. WNBA: 8/06/2022 y 28/09/2024.
Pasa: n ≥ 100, ROI > 0 y z ≥ 1 en las dos primeras. CIEGO: una vez, solo lo que pase. Aprueba: ROI ≥ 3 %, n ≥ 100, z ≥ 2 y z de p = 0,025/k (k = las que lleguen).
Además, un hándicap tiene que ganar también en 2021-22 y 2022-23 (lo no abierto en ola4).
Lo que apruebe: medio y un punto peor, por temporada, por liga, sin 5 mejores días ni 3 mejores equipos, azar barajado en el mismo mes (1.000), y separar cuándo el jugador sí jugó.
## Medida sin ganancias (`medida.py`), solo ENTRENO + ELEGIR
Cuánto queda sin contar en la línea: pendiente de (resultado − línea) sobre el efecto de quien falta, por nivel de liga.

## Resultado ENTRENO + ELEGIR (2/01/2027): pasan 10 de 60 (por azar ~1,5). La principal (P) NO pasa
Total universitario: A1≥2 ligas grandes · A1≥2 solo Menos · A1≥2 apertura · E≥3 · TODO≥3 · R61≥3. Hándicap universitario: E≥1,5 · TODO≥2 · V≥1. Mujeres: hándicap TODO≥2.
## Fijado ANTES de abrir el CIEGO de esas diez
k = 10: aprueba con ROI ≥ 3 %, n ≥ 100 y **z ≥ 2,81**. Con la misma apertura, solo para tumbar o explicar lo que llegue a z ≥ 2: medio y un punto peor, por temporada, por liga, sin 5 mejores días, azar del mismo mes. Solo tres de las diez se pueden jugar de verdad con días de antelación (las A1).

## Resultado del CIEGO (abierto una vez, `salida_ciego.txt`): 2 de 10 superan el listón, ninguna demostrada como jugable
R61≥3 total hombres **+11,8 % (n 567, z 3,05)** y E≥1,5 hándicap hombres **+11,4 % (n 752, z 3,34)**. TODO≥3 +9,0 % (z 2,57) no llega a 2,81. Las A1 al cierre: −1,6 % y −3,6 %; A1 a la apertura +4,1 % (z 1,62). V −2,7 %. Mujeres TODO +0,8 %.
## Intento de tumbarlas (`tumbar.py`, `diag2.py`, `diag3.py`; todo ya abierto, es diagnóstico)
- R61≥3: un punto peor +7,3 %; sin 5 mejores días +8,6 %; sin 3 mejores equipos +7,9 %; azar 0 de 1.000; verde en 19 de 20 temporadas. Aguanta aunque la línea ya se haya movido ≥1 punto a favor (+16, +21, +14 %).
- E hándicap: un punto peor +3,6 %, y si la línea ya se movió (la noticia se sabía) −4,5 %; solo gana con la línea quieta (+20,6 %). Es la sorpresa del último momento: no es jugable.
- Lo que falta por demostrar: R61 usa quién NO jugó. La caja no dice a qué hora se supo. Si se supone fuera a quien faltó el anterior y luego juega, −15,7 % a ciegas: saberlo es toda la ventaja.
## Reglas congeladas para papel (2/01/2027), examen con partidos posteriores a los de este estudio, al acabar la temporada 2026-27
1. R61≥3 confirmada ANTES del inicio: se apunta la hora en que se supo la baja, la línea y la cuota en ese momento. Solo cuenta si se supo antes.
2. Previsible, sin confirmar: misma cuenta con quien ya faltó los 2 a 10 últimos partidos (≥8 partidos, ≥20 min, corte 3). Da +5,6 / +6,8 / +7,5 % pero está elegida después de mirar: no vale como prueba.
Errata: el CIEGO de hombres llega al 14/12/2026 (arriba ponía 2/12), el de mujeres al 22/12/2026 y el de WNBA al 29/10/2026. Los archivos intermedios se borraron por espacio; se rehacen con cajas.py, modelo.py y senales.py (menos de 1 minuto).
