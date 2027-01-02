# ÁRBITROS, OLA 6: exprimir la regla del trío (2/01/2027). Escrito y sellado ANTES de calcular ninguna ganancia
Solo se ha mirado: cuántos partidos, árbitros, líneas y precios hay. Regla actual («M0»): coef.json congelado, predicción ≤ −1,1218, tres árbitros con ≥ 15 partidos, y desde hoy hándicap < 18.
**Aviso de honradez:** 2018-26 ya se ha mirado para M0 (y su corte < 18 nace de ahí). Para versiones nuevas de la misma regla (familia A) el CIEGO no es virgen: por eso no «aprueban», solo pueden SUSTITUIR a M0 si la mejoran en ELEGIR y en CIEGO a la vez.
**Épocas (masculino):** ENTRENO < 16/12/2018 (ajuste; ganancia por validación cruzada por temporadas) · ELEGIR 16/12/2018 – 31/07/2022 · CIEGO 1/08/2022 – dic-2026.
**Precio principal:** 1,87 en la línea normal (Kalshi con comisión), igual para Más y Menos. Se informa también con la cuota real de cierre y con +2 a 1,72 y +4 a 1,58. Hándicap y femenino: cuota real de cierre. z siempre agrupada por día.
**Partidos:** hándicap absoluto < 18, total entre 90 y 220, tres filtros de M0. Corte = cuantil de las predicciones de validación cruzada de ENTRENO con hándicap < 18 (en M0, de todos los partidos, como se hizo).

## Variantes (54)
**A. Menos del total (33).** Regresión con la misma regularización (200), a 10, 15 y 20 % más bajo:
M0 actual · M1 reajustada solo con hándicap < 18 · M2 ajustada con todos y hándicap topado en 18 · M3 = M1 sin línea ni hándicap · M4 = M1 con las tendencias del trío por posesión (por 70 posesiones) · M5 = M1 separando árbitro jefe (orden 1) y los otros dos · M6 = M1 con más encogido (k 50, olvido 0,99) · M7 = M1 con menos (k 10, olvido 0,97) · M8 = M1 + tendencia del trío en puntos − línea · M9 = media de M1, M4, M5 y M8 · M1r = M1 con corte móvil (percentil entre los 6.000 partidos válidos anteriores).
**B. Espejo, Más (6).** M1, M4, M8 con percentil móvil ≥ 90 y ≥ 85.
**C. Trío + pista neutral → Menos (3).** M1 ≤ 10, 20 y 30 % en partidos neutrales.
**D. Hándicap (4).** M1 ≤ 10 / 20 % → no favorito; M1 ≥ 90 / 80 % (cortes de ENTRENO) → favorito. Cuota real.
**E. Total de cada equipo (2).** M1 ≤ 10 %: Menos del favorito, Menos del no favorito, sobre la línea que se deduce de total y hándicap. No hay línea guardada: NO puede aprobar, solo dice si el hecho existe y cuál es la cuota mínima.
**F. Total de la 1.ª mitad → Menos (2), ≤ 10 y ≤ 20 %.** Mismas variables que M1, ajustadas a (puntos 1.ª mitad − lo esperable por total y hándicap, recta de ENTRENO). Entreno y elegir, sobre esa línea deducida; CIEGO = precio REAL de Kalshi (feb–dic 2026): compra del NO a los 4 minutos de empezar, línea con precio más cercano a 50, horquilla ≤ 8 céntimos, comisión 0,07·p·(1−p).
**G. Femenino (4).** Coeficientes masculinos de M1 sin reajustar, tendencias propias; hándicap < 18; percentil móvil (3.000 anteriores, mínimo 300): ≤ 10 y ≤ 20 % → Menos; ≥ 90 y ≥ 80 % → Más. ENTRENO hasta 31/07/2022, ELEGIR 2022-23, CIEGO desde 1/08/2023. Ya se sabe que sin el filtro < 18 perdía 3,3 %.

## Listón
- **Pasa a CIEGO (B, C, D, F, G):** n ≥ 100, ROI > 0 y z ≥ 1 en ENTRENO y en ELEGIR. **Aprueba:** ROI ≥ 3 %, n ≥ 100, z ≥ 2 y z ≥ Bonferroni (una cola, 5 % entre las que llegaron, contando las de A).
- **Familia A:** mismas condiciones; además en ELEGIR gana más en total que M0 al 10 % y acierta como mucho 0,5 puntos menos. De las que queden, van a CIEGO las 3 con más ganancia total en ELEGIR.
  **Sustituye a M0** solo si en CIEGO también (1) gana más en total, (2) acierta como mucho 0,5 puntos menos, (3) ROI ≥ 3 % y z ≥ Bonferroni y (4) las apuestas que AÑADE rinden > 0 en las dos épocas y ≥ 3 % juntas.
- **Precio real ejecutable (informativo, solo finalistas y M0):** Kalshi 2025-26, compra del NO a los 4 minutos en la línea más cercana a la previa.
- **Lo que apruebe o sustituya se intenta tumbar:** línea 1 punto peor (ROI > 0), cada mitad del periodo y temporadas, sin los 10 árbitros más rentables, sin los 5 mejores días, y azar: tríos barajados entre partidos del mismo mes, 300 veces (< 1 % igualan).

## Lo que no se prueba y por qué
NBA (reajustada: −3,6 % después), WNBA (dos estudios, 0), Euroliga/Eurocup (el trío no mueve los puntos), NFL, NHL y fútbol: ya cerrados. G-League: hay árbitros de 5.491 partidos, pero ninguna línea guardada. NBL: líneas, sin árbitros. ACB: ni líneas de total ni árbitros en disco. 2.ª parte al descanso: cerrada el 25/12. Árbitros con < 15 partidos: tiene examen en papel con fecha (ola 4), no se toca.

# RESULTADOS (2/01/2027). Todo lo de arriba se selló antes (SELLO.txt)
**54 variantes; 1 llega al CIEGO; 0 aprueban o sustituyen.** Salidas: sal/fase1.txt, sal/ciego.txt, sal/repaso.txt.
- **Finalista: M1 al 10 % (reajustada solo con hándicap < 18).** ELEGIR +10,1 % (n 1.063), CIEGO +6,2 % (n 1.415, z 2,53). Gana más en total que M0 en las dos, pero en CIEGO acierta 0,65 puntos menos y el tope era 0,5: **no sustituye**. Lo que añade: +8,5 % en ELEGIR y +2,0 % en CIEGO (n 320, z 0,40).
- M1 contiene todas las apuestas de M0: es casi la misma fórmula (correlación 0,9986) con un corte más flojo. Comprobado aparte, no es un fallo.
- B (Más), C (neutral), D (hándicap), F (1.ª mitad) y G (femenino) no pasan las dos primeras épocas. El precio de Kalshi de la 1.ª mitad queda SIN ABRIR.
- E (equipos): sobre línea deducida, aciertan parecido favorito y no favorito (54 % en ENTRENO, 57 % en ELEGIR). Sin cuota no prueba nada.
- **Concentración (mirado después de abrir, solo informa):** ver sal/repaso.txt.
Los 10 árbitros que más ganancia dieron en ELEGIR (lista_10_arbitros.json) siguen igual en CIEGO: con alguno de ellos +16,1 % (n 443, z 3,62); sin ninguno +1,5 % (n 652, z 0,41). La pregunta se hizo DESPUÉS de abrir el ciego: no aprueba nada.
**Propuesta de papel, lista congelada hoy:** M0 con hándicap < 18, separado en «con alguno de la lista» y «sin ninguno», partidos desde el 3/01/2027. Examen con ≥ 100 apuestas en cada grupo: el grupo «con» pide ROI ≥ 5 % y z ≥ 1,65, y superar al otro.
**Línea normal o +4 (informa, no tenía listón):** en las mismas apuestas de M0, +0 a 1,87 rinde más que +4 a 1,58 en las tres épocas (+2,7, +3,3 y +4,1 puntos; 2018-26 z 3,15). Al precio medio visto en 169 partidos de Kalshi (1,60) la diferencia baja a unos 2 puntos. Peor bache casi igual: 15,3 y 15,9 importes.
