# Caballos: sesgo de la pista descubierto el mismo día, viento en la recta y memoria; AFL/NRL: memoria de estadio
Escrito el 26/12/2026 ANTES de mirar ningún resultado (solo se ha mirado qué columnas hay).

## Datos y precio
- **Galope Australia/N. Zelanda 2020-26** (Betfair Data Scientists): BSP con 5 % de comisión (robustez 8 %), impacto de 85 AUD propios
  (`carreras_fondo/base.py`), errores agrupados por carrera; en las reglas «del día», z también agrupado por JORNADA y manda el menor.
  Fases de siempre: ENTRENO < 17-06-2023 · ELEGIR < 10-03-2025 · CIEGO desde 10-03-2025 (otros estudios ya abrieron el CIEGO de estos
  ficheros con otras ideas; ninguna de estas).
- El fichero NO trae cajón, jinete, posición en carrera ni estado de la pista. «Delantero» se deduce de carreras ANTERIORES del caballo:
  cuánto baja su precio en directo cuando pierde y cuánto sube antes de colocarse (el que viene de atrás se encarece antes de llegar).
- Una carrera anterior de la jornada solo cuenta si su salida programada fue ≥ 25 min antes.
- **Francia (PMU)**: cajón, jinete y orden de llegada, pagado a dividendo real (retención 16-28 %). Sirve para medir si el mercado cuenta
  el sesgo del día (A/E); para apostar haría falta ROI > 0 a dividendo real. Fases 50/25/25 por fecha.
- **Reino Unido/Irlanda**: solo Smarkets desde el 9/12/2026: sin muestra. No se prueba.
- **AFL/NRL 2021-26**: líneas reales de Betfair (mejor back a −1 min, 5 %). ENTRENO 2021-22 · ELEGIR 2023-24 · CIEGO 2025-26.
- Rugby union, balonmano, voleibol, waterpolo: no hay histórico con precio; solo se dirá lo que haya.

## Familias de galope (back al alto y lay al bajo de cada señal; umbrales = 5 % y 10 % extremos medidos en ENTRENO; BSP 2-30)
- A. Sesgo del MISMO DÍA: en las carreras ya corridas de la jornada se mide la pendiente (encogida) entre «rindió más de lo que decía el
  precio» y un perfil; la señal es pendiente × perfil en las siguientes. Perfiles: delantero, peso (dorsal), favoritismo, cambio de
  distancia, descanso, experiencia en la pista. Rendimiento: ganar − p, y colocarse+ganar. Y el «día de rematadores» (cuánto se encareció
  el ganador antes de ganar) × delantero.
- B. Viento: fuerte (≥20, ≥30 km/h) × delantero/rematador; memoria hipódromo × dirección del viento (8 sectores) × delantero, solo días previos.
- C. Ritmo: único delantero de la carrera; muchos delanteros → rematador; con pista mojada.
- D. Mojado: memoria del caballo con ≥5 mm en 24 h; lluvia que empieza durante la jornada; debut en mojado.
- E. Memoria encogida de (ganó − p) por categoría, solo días previos: hipódromo × {distancia, favoritismo, peso, mes, lluvia, hora}, clase,
  caballo, caballo × hipódromo, caballo × distancia.
- F. Salida retrasada (≥3, ≥6, ≥10 min sobre lo programado): favorito, medios, sorpresas.
- G. Días grandes (volumen de la jornada en el 2 % más alto del año anterior) por banda.
- H. Viaje: cambia de estado, de NZ a Australia, primera vez en la pista.

## Familias AFL/NRL (los dos lados)
Memoria encogida (k = 5, 10, 20 partidos) de total − línea por estadio, estadio × viento/lluvia, estadio × noche, equipo, pareja; y de
margen + hándicap por estadio (local). Apuesta si |memoria| ≥ 1, 2, 4 puntos (AFL ×2,5). Árbitro solo si aparece un dato público con historial.

## Criterio
Al CIEGO: ROI > 0 y z > 1 en ENTRENO y en ELEGIR (n ≥ 300 en galope; ≥ 40 en AFL/NRL), también con el impacto. Aprueba: ROI > 0, z ≥ 2,4,
n ≥ 100 en ciego, mayoría de años en positivo y aguanta umbrales vecinos, quitar las mejores categorías, cuota un 3 % peor y ≥ 500 repartos al azar.
Se cuentan todas las variantes.

## Enmienda (26/12, tras ENTRENO+ELEGIR y antes de abrir ningún CIEGO)
1. **Galope ANZ**: 198 variantes, 0 pasan. Su CIEGO no se abre.
2. **Fuga encontrada en PMU**: el jinete falta casi solo en caballos que no puntuaron (A/E 0,32). Se rellena con su jinete anterior.
3. En Francia el sesgo del cajón del mismo día SÍ predice y el mercado no lo cuenta entero (A/E ≈ 1,10-1,13 en las dos fases), pero una señal
   sola no paga la retención. Se añade UN modelo conjunto (logit condicional sobre la cuota, coeficientes solo con ENTRENO) con causas
   visibles: cajón (habitual y del día), jinete, entrenador, caballo, peso, descanso, equipo. Regla única que irá al CIEGO:
   **apostar al ganador si probabilidad × cuota ≥ umbral**, con el umbral (1,00 / 1,05 / 1,10) que en ELEGIR tenga ROI > 0 y z > 1 con n ≥ 300;
   si no hay ninguno, el CIEGO solo se abre como medida de las señales (A/E), no para aprobar nada.
4. La cuota final no se conoce al apostar: se repite eligiendo con una cuota «con ruido» (error del 10 % y del 20 %) y cobrando la final.

## Regla única que va al CIEGO de Francia (escrita antes de abrirlo)
`pmu_final.py --arbol`: reentrenado cada año solo con años anteriores. **Ganador si probabilidad × cuota ≥ 1,10 (cuota ≤ 40), apuesta plana,
dividendo PMU.** ENTRENO (2016-18) +17,4 % z 2,53 (n 2.934); ELEGIR +13,3 % z 1,76 (n 2.239). Vecinos informativos: 1,05 y 1,15.
Variantes hasta aquí: 198 (ANZ) + 810 (AFL/NRL) + 54 (señales PMU) + unas 45 celdas de modelo/umbral = 1.107. Señales del cajón sueltas: solo A/E.

## Tras abrir el CIEGO (correcciones de cuenta, no de reglas)
- Celdas de modelo/umbral realmente miradas: unas 84, no 45. Total ≈ 1.146 variantes.
- La prueba «cuota con ruido» no vale: el error se cancela en la fórmula y casi no cambia la selección. Queda SIN comprobar qué pasa eligiendo con la cuota de minutos antes.
- Regla única en CIEGO: +3,6 %, z 0,40, n 1.082 → no aprueba.
