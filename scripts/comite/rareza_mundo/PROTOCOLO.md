# Lo raro para ese sitio y esas fechas, en los deportes al aire libre del mundo (31/12/2026, escrito antes de mirar resultados)
**Qué cambia respecto a lo hecho.** `tiempo_raro` (30/12) probó 7 rarezas en 118.080 partidos de football-data (0 de 73), con lo normal sacado de los partidos anteriores del estadio (8 o más) y sin ligas menores. Aquí: (1) ligas de ESPN con total que nunca se cruzaron con el tiempo previsto (~70: Centroamérica, segundas y terceras de Argentina, Brasil, México, Holanda, Arabia, Sudáfrica, India, USL, copas, selecciones…); (2) lo normal con el MISMO modelo (GFS de la víspera, otros años, ±12 días, misma hora); (3) causas con un solo corte y un solo lado; (4) placebo de otro estadio del país.
**Datos.** Fútbol: `mapa/base.pkl` (línea previa de ESPN, casa real, casi siempre de cierre) + football-data 2021-26 (22 divisiones europeas, cierre de Bet365; si no, media) sin repetir ligas. AFL y NRL: total principal de Betfair a −1 min, comisión 5 % (`lin.pkl` de `deportes_menores`). Solo sedes al aire libre conocidas. **Fuera por falta de muestra o de línea:** CFL/UFL/XFL (201 + 168 partidos: ~15 señales), rugby union (sin total gratis), críquet (sin causa escrita para el total; ya hecho en `criquet` y `deportes_menores`). NFL y NCAAF las llevan otros agentes.
**Sitio.** Ciudad de la sede de ESPN buscada en GeoNames solo dentro del país de la liga; cruzada con `futbol_tiempo/sedes.json`; 32 parejas equipo-ciudad que ESPN da mal, corregidas a mano (`sedes.py`); fuera los partidos de liga a > 150 km de la casa habitual y las ciudades ambiguas.
**Previsión.** GFS 0,25° original, pasada de las 12 UTC del día anterior (12-35 h antes): temperatura y viento a la hora del partido, lluvia de 6 h que lo contiene.
**Rareza** = previsto − normal (`clima.py`). Corte por causa elegido con el clima, no con resultados: ver «Cortes».

## Causas y reglas (11, un solo corte cada una)
| Regla | Causa | Apuesta |
|---|---|---|
| F1 viento | balón largo y centros imprecisos donde no están acostumbrados | Menos |
| F2 calor | calor de verdad y raro: menos ritmo | Menos |
| F3 calor + visitante templado | el visitante viene de un sitio mucho más fresco que ese día | hándicap del local |
| F4a / F4b frío raro en sitio cálido | músculo frío y poca costumbre / alivio y más ritmo | Menos / Más |
| F5a / F5b lluvia rara en sitio seco | campo que no drena, el balón se para / resbala y hay más errores | Menos / Más |
| A1, A2 AFL y NRL viento | patada y pase imprecisos | Menos |
| A3, A4 AFL y NRL lluvia rara en sitio seco | balón resbaladizo | Menos |

**Fases del fútbol.** Se sortea la mitad de las ligas (semilla 20261231): esas son CIEGAS en todos los años. En las otras: ENTRENO hasta 12/2023, ELEGIR 2024, y 2025-26 CIEGO también. AFL/NRL: 2021-22 / 2023-24 / 2025-26.
Al CIEGO pasa quien tenga ROI > 0 y z ≥ 1 (por día) en ENTRENO y en ELEGIR. **Aprueba**: ciego n ≥ 100, ROI ≥ 3 %, z por día ≥ 2, positivo en las dos partes del ciego (ligas cerradas y años nuevos), y mejor que el 99 % de 500 placebos (previsión y normal de otro estadio del mismo país, a más de 200 km, a la misma hora). Después: cuota 3 % peor, línea medio gol peor, sin los 3 mejores días.
Se publica también el efecto en goles (goles − esperado por la línea) para saber si hay causa aunque no haya dinero. Por azar pasarían al ciego ~0,3 de 11.

## Cortes (vistos solo con el clima: 98.165 partidos, `salida_clima.txt`; escritos antes de mirar resultados)
Viento ≥ normal **+8 mph** (percentil 95). Calor: ≥ normal **+8 °C** y además ≥ **22 °C** (percentil 99; +8 en invierno no es calor). F3: lo normal esos días en casa del visitante es ≥ 10 °C menos que lo previsto. Frío: ≤ normal **−6 °C** en sitios con media anual ≥ 20 °C (percentil 2,5 de esos sitios). Lluvia: **≥ 2 mm en 6 h** donde eso pasa en ≤ 5 % de las fechas (percentil 4,5 de esos partidos).

## Resultado (1/1/2027): NADA
De 11 reglas solo pasó al ciego una, frío raro en sitio cálido → Menos (+23,4 % y +19,0 %, 66 apuestas), y allí pierde: **−9,9 % en 302 apuestas** (z −1,92; ligas cerradas −6,8 %, años nuevos −17,9 %); 294 de 500 placebos la superan. Viento raro en fútbol: −3,3 % y −4,2 % en 1.521 apuestas, con solo 0,03 goles menos de lo que dice la línea. Calor, calor con visitante templado y lluvia rara: no pasan. AFL con viento raro: +39,3 % (19) y +15,1 % (18, z 0,79): no pasa por poco y su ciego no se ha abierto; ya está en papel con ≥ 15 mph. Salidas: `salida_1.txt`, `salida_ciego.txt`, `salida_control.txt`.
