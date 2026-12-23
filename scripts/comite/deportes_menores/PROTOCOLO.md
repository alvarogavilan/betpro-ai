# Deportes menores: protocolo fijado ANTES de mirar resultados (22/12/2026)

Escrito tras mirar solo la cobertura (qué mercados y precios hay), nunca ganancias.

## Fuentes con precio
- **Betfair Exchange (público, sin registro)**: ficheros «All Markets» de Betfair Data Scientists (la misma fuente que ya se usa en
  carreras) de AFL, AFLW, NRL, NRLW (2021-26), BBL y WBBL (2020/21-2026/27): mejor back y mejor lay a −60, −30 y −1 min de TODAS
  las líneas de total y hándicap y de los mercados derivados, con ganador. Los estudios de AFL/NRL anteriores los daban por inexistentes.
- **Polymarket**: operaciones reales de tomador (release poly-operaciones o data-api v2) de críquet, rugby, vóley, balonmano, pickleball.
- **Smarkets**: registro propio desde el 9/12/2026 (precio ejecutable y liquidación): balonmano, vóley, críquet, rugby.
- **Kalshi**: series deportivas menores (API pública, desde Actions).

## Fases
- Betfair AFL/NRL (y femeninas): ENTRENO 2021-22 · ELEGIR 2023-24 · CIEGO 2025-26.
- Betfair BBL/WBBL: ENTRENO BBL10-11/WBBL06-07 · ELEGIR BBL12-13/WBBL08-09 · CIEGO BBL14-16/WBBL10-12.
- Polymarket/Kalshi/Smarkets: 50 / 25 / 25 % por fecha dentro de cada bloque.

## Apuesta
- Precio: mejor back a −1 min (máxima cobertura); robustez a −60 min. Lado «Menos»: su back o, si es mejor, el equivalente a dar
  lay al otro lado (mercados de dos selecciones). Comisión 5 % de la ganancia neta. Una apuesta por partido y regla.
- Línea principal: aquella cuyo punto medio está más cerca de 2,00 con horquilla ≤ 10 %.
- Lay: ganancia por unidad de responsabilidad (precio lay − 1).
- z con errores agrupados por partido.

## Aprobación
z > 1 y ROI > 0 en ENTRENO y en ELEGIR; CIEGO ROI > 0, z > 1,65 y n ≥ 40; y Benjamini-Hochberg al 10 % sobre TODAS las variantes del
estudio. El CIEGO de una variante que no pasa las dos primeras fases solo se publica como información.

## Familias (se prueban los dos lados)
1. Total × tiempo al aire libre (AFL, NRL): lluvia ≥1, ≥3 mm; viento ≥12, ≥15 mph; viento ≥12 o lluvia ≥1; rachas ≥25 mph; césped mojado
   (lluvia en las 3 h previas ≥1 mm y sin lluvia en el partido); calor ≥28 °C; frío ≤10 °C; rocío nocturno (T − punto de rocío ≤2 °C, de noche,
   sin lluvia). Tiempo = previsión archivada (2022+; 2021 con ERA5). Placebo: estadio con techo (Marvel).
2. Hándicap × tiempo: lluvia ≥1, ≥3, viento ≥15, viento ≥12 o lluvia ≥1 → no favorito / favorito.
3. Total estructural: todos; noche; día; jornadas 1-4; últimas 4; finales; favorito muy claro; línea alta / baja (cuartiles de ENTRENO).
4. Hándicap estructural: local; favorito; descanso ≥2 días más que el rival; vuelve de semana libre; visitante que cambia de estado/país;
   favorito muy claro; tras ganar/perder por paliza (cuartil de ENTRENO); periodo State of Origin (NRL).
5. Sesgo favorito-sorpresa por tramo de cuota y mercado derivado (primer anotador, anotar un ensayo, margen, descanso/final, Tri Bet,
   disposals, goles…), back y lay.
6. Críquet Betfair (BBL/WBBL): línea de carreras de 1.ª entrada, seises, cuatros, mejor bateador, sorteo, empate… back y lay por tramo.
7. Críquet Polymarket: sorteo (moneda = 0,50), doble sorteo+partido, más seises, mejor bateador, ganador por tramos (femenino, T20 menor, T10).
8. Rugby, vóley, balonmano, pickleball… : tramos de precio, local/visitante, favorito/no favorito.
