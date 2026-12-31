# Estudios publicados sobre deportes americanos, repetidos con nuestros datos (31/12/2026; escrito ANTES de calcular ningún resultado)
Se eligen 8 hallazgos publicados con causa clara, no probados en la casa (`ya_hecho.txt`) y con datos ya bajados o gratis. El lado lo fija el estudio; no se prueba el contrario. 22 variantes.
**Fases.** NCAAF y NFL: ENTRENO 2006-14 · ELEGIR 2015-19 · CIEGO 2020-26 (por temporada). Con aire: ENTRENO 2013-18 · ELEGIR 2019-22 · CIEGO 2023-26. MLB: 2017-20 · 2021-23 · 2024-26. NHL: 2010-15 · 2015-19 · 2019-26 (solo donde el precio sea fiable). NBA: 2012-17 · 2018-21 · 2022-26. Béisbol universitario: 2023-24 · 2025 · 2026.
**Pasa al CIEGO:** ROI > 0 y z > 1 en ENTRENO y en ELEGIR. **Aprueba:** CIEGO ROI > 0, z por día ≥ 2, n ≥ 100, mayoría de años en positivo, y luego robustez (cortes vecinos, cuota 3 % peor, medio punto peor, sin los 3 mejores días o sedes, 500 repartos al azar). Se abre una vez.
**Precio:** línea y cuota de casa previas al partido si existen; si no, 1,909 (se dice). Nulas devueltas.

## E1. Choque térmico del visitante (Borghesi 2007, NFL 1984-2004; Lackner y Sonnabend 2024, NFL, > 85 °F)
Causa: el equipo no está aclimatado. Medida como rareza PARA EL VISITANTE: D = temperatura del partido − temperatura normal de la ciudad del visitante en esas fechas y a esa hora. Normal = clima (regresión con los campos universitarios más cercanos, todas las temporadas; es clima, no lleva resultados). Al aire libre, sin sede neutral.
Frío: D ≤ −10 °C y T ≤ 10 °C → local al hándicap. Calor: T ≥ 29,4 °C (el corte del estudio) y D ≥ +8 °C → local al hándicap. NFL y NCAAF: 4 variantes. Béisbol universitario (temperatura prevista GFS): D ≤ −10 → gana el local; D ≥ +10 → gana el local: 2 variantes. Total 6.
Temperatura: NFL, previsión GEFS de la víspera 2006-19; NCAAF, tiempo de la base (reanálisis hasta 2021, previsión desde 2022). Lo que pase se repite con la previsión de la víspera.
## E2. Censura en cero (Arscott, J. of Sports Economics 2023)
Nadie puede anotar menos de 0: si la línea da pocos puntos al débil, su media real es mayor. I = (total − |hándicap|)/2 ≤ 7 → Más; e I ≤ 7 → débil al hándicap. NCAAF. 2 variantes.
## E3. Resaca de ciudad de fiesta (Santucci y Lax, arXiv 2412.21181, 2024; dicen ganar en la MLB)
El visitante que jugó AYER en Las Vegas, Miami, Nueva York, Los Ángeles, Chicago, Nueva Orleans o Atlanta (lista fijada aquí; no he podido leer la suya) y juega hoy a menos de 24 h: contra él, a ganador. MLB todos; MLB solo si hoy empieza antes de las 16:00 locales (24 h → noche corta); NHL todos. 3 variantes. NBA ya hecha.
## E4. Partículas en el aire (PMC9819793: más intercepciones y errores con mal aire; Mullins 2023, atletas universitarios)
PM2,5 medida la VÍSPERA (AirNow, media de 24 h, estaciones a ≤ 60 km, peso 1/distancia²): conocida antes de apostar. Aire libre. Alta: ≥ 35,4 µg/m³ (norma de 24 h). Rara: ≥ 15 µg/m³ sobre la mediana del sitio en ±20 días de los demás años.
Menos puntos con alta y con rara, en NCAAF y en NFL (4); rara → Menos carreras en béisbol universitario (1). NCAAF: rara Y ≥ 15 sobre la mediana del sitio del visitante → local al hándicap (1). 6 variantes.
## E5. Se recuerda demasiado el año pasado (Bennett 2019, NCAAF; Fodor 2013, NFL)
NCAAF jornadas 1-2, los dos FBS: contra el equipo cuyo % de victorias del año anterior sea ≥ 0,40 mayor. NFL jornada 1: contra el que jugó eliminatorias si el rival no. Hándicap. 2 variantes.
## E6. Luna llena (Colton 2010, NFL 1978-2007: el local, infravalorado la víspera de luna llena)
Víspera de luna llena (hora de EE. UU.) → local al hándicap. NFL. 1 variante; todo lo posterior a 2007 es fuera de muestra. Sirve de control de lo que da un hallazgo sin causa.
## E7. Conferencia grande contra pequeña (Paul, Weinbach y Higger, J. Prediction Markets)
NCAAF temporada regular, un equipo de conferencia grande (SEC, Big Ten, Big 12, ACC, Pac-10/12, Big East hasta 2012) contra otro FBS que no: el grande al hándicap. 1 variante.
## E8. Local en segundo día seguido tras volver del oeste (Ashman, Bowman y Lambrinos 2010, NBA)
NBA: local que jugó ayer fuera 1 o 2 husos más al oeste y visitante con 1-2 días de descanso → visitante al hándicap. 1 variante. (El descanso y los husos se probaron por separado, no así.)
**Suma:** 6+2+3+6+2+1+1+1 = 22 variantes. Por azar pasarían al ciego unas 0,5 (0,16² × 22) y aprobaría ninguna.

## Precisiones técnicas (antes de calcular; no cambian ninguna regla)
- La previsión GEFS bajada para la NFL es solo de viento: la temperatura de la NFL es la medida al saque (nflverse), a favor de la regla. Si algo pasa, se repite con previsión de la víspera antes de creerlo.
- NHL: el ganador de la base solo es fiable desde 2023: fases 2023-24 · 2025 · 2026 (año natural).
- Conferencias grandes: ESPN pone a los equipos de 2006-10 en su conferencia de hoy; se corrige a mano (Utah, TCU y BYU no lo eran; Oregon St. y Washington St. sí hasta 2023).

## E2 «Más» pasa el ciego (+17,8 %, n 213, z por día 2,91). Intentos de tumbarla, escritos ANTES de calcularlos (31/12)
1. Línea «Live» colada: comparar la línea usada con la mediana de casas (ctot) y con la apertura (toap); repetir con la mediana, con la apertura y quedándose siempre con la línea MÁS ALTA de las disponibles (la peor para el Más). Tiene que quedar ROI ≥ 5 %.
2. Cortes vecinos I ≤ 5, 6, 8, 9, 10: ROI > 0 en 6 y 8. 3. Medio punto y un punto peor; cuota 3 % peor: ROI > 0. 4. Sin los 3 mejores días, sin las 3 mejores sedes, sin las 2 mejores temporadas: ROI > 0.
5. Azar: (a) partidos de la misma temporada con el mismo hándicap (±3) y I > 7; (b) mismo total (±3) y favorito por menos: el Más no debe ganar igual, porque la causa es la censura y no «hándicap grande» ni «total bajo» a secas. 500 repartos dentro de la temporada: lo superan ≤ 1 %.
6. Placebo de la causa: la ganancia tiene que venir de los puntos del DÉBIL (no del favorito). Se descompone en los dos.
7. Por separado FBS-FBS y FBS-FCS, y FCS-FCS (no mirado: muestra nueva con la misma regla). 8. Solo cuota real de casa (2020-26).
9. Muestras nuevas con la misma causa y sin haberlas mirado: NFL con I ≤ 14 no procede (nunca baja de 7). No hay otra liga con cero frecuente y línea.
**Se propone activar** solo si se cumplen 1-5 y FCS-FCS no pierde (ROI > −5 %) si tiene n ≥ 40.

## Resultado de los intentos 1-8 (31/12): pasa 1-5 y 7. En el 6, solo un tercio de los puntos de más son del débil: la causa del estudio (censura) es parcial
El débil marca 1,1-1,7 más de lo que dicen las líneas y el favorito 2,3-3,2 más; el hándicap no falla (débil −4 %). Lectura corregida: cuando la línea implica 7 puntos o menos para el débil, las dos líneas se contradicen y la que está mal es el total, baja.
## Hermanas de E2, escritas ANTES de mirarlas (31/12)
H1. **Fuente independiente:** hojas de SportsbookReviewsOnline 2007-21 (apertura y cierre): I ≤ 7 con sus dos líneas → Más, a cierre y a apertura, 1,909. Confirma si ROI > +5 % en cada una (mismos partidos en parte; comprueba el dato, no es muestra nueva, salvo los que no estén en la base).
H2. **Misma contradicción en otros deportes:** I = (total − |hándicap|)/2 en el 2 % más bajo de ENTRENO → Más, línea previa y cuota real si la hay: NFL, NCAAB masculino, NCAAB femenino, NBA y WNBA. 5 variantes, fases 50/25/25 % por fecha. Pasa y aprueba igual que arriba.

## Resultado final (31/12)
22 variantes del protocolo + 5 hermanas. Pasa al ciego y **aprueba 1: E2 NCAAF, I ≤ 7 → Más**. La NBA (H2) pasó a ciego con 12 casos: no cuenta (nivel de puntos de hace diez años). SBR, fuente independiente: +19,6 % a apertura (n 142) y +23,1 % a cierre (n 208), 2007-21.
E1, E3-E8: nada; varias al revés de lo publicado. Tabla en ESTUDIOS.md; salidas en salida_*.txt.
**Regla congelada:** fútbol americano universitario (FBS o FCS), (total − |hándicap|)/2 ≤ 7 con la línea principal de la casa → Más del partido, a la línea principal, cuota ≥ 1,83. Parada: n ≥ 40 y rendimiento peor que −10 %.
