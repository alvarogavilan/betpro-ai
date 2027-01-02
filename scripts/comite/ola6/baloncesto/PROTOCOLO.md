# Auditoría de PISTA NEUTRAL y DESCANSO (2/01/2027). Escrito ANTES de calcular nada
Reglas congeladas, no se tocan:
- **A · Pista neutral → Menos**: memoria de la pista (vida media 730 días, K 10) ≤ −3,19. Referencia: 887 apuestas, 59,2 %, +12,5 %, z 3,99.
- **B · Descanso → Más**: trío ≥ 1,7896 y modelo de ritmo ≥ 1,5375. Referencia: casas 2010-21 1.093 apuestas (+15,2 / +10,7 / +7,4 % por fases); Kalshi 2025-26 169 apuestas, +18,3 %, z 2,57.

## Lo que ya estaba visto antes de escribir esto (no es un examen limpio)
Pista: nov-dic y marzo-abril, total por encima y por debajo de 140, y por temporada (auditor, 26/12). Descanso: por temporada, y por mes en Kalshi. **No visto en ninguno: el hándicap.** Lo motiva el fallo de los árbitros, no estos datos.

## Épocas
- A: ANTIGUA temporadas ≤ 2019 (con ellas se eligió el corte) · RECIENTE 2020 a dic-2026.
- B: ANTIGUA casas 2010-2017 (entreno + elegir) · RECIENTE 2018 en adelante (ciego de casas 2018-20 + Kalshi 2025-26). Las dos partes de RECIENTE se enseñan también por separado, porque una es a cuota supuesta y otra a precio real.

## Precios
- A: Kalshi con comisión +0 1,87 · +2 1,72 · +4 1,58 (los del encargo). Se enseña además la línea normal a la cuota de casa (real o 1,909).
- B: se mide en las fotos de Kalshi del descanso (60 s después, compra + comisión) el precio de «Más» a la línea justa y a −2 y −4 puntos, interpolando entre líneas vecinas como hace el aviso (`cuotaMas`). En las apuestas de Kalshi se paga el precio de cada partido; en las de casas, donde no hay escalera, la media medida. Línea normal de casas también a 1,909.
- Cuota mínima: la ESCALERA de cada .mjs (A 1,87 / 1,72 / 1,60; B 1,86 / 1,63 / 1,49) con la línea exacta que manda el aviso (redondeada a ,5 en contra).

## Grupos (ni uno más)
Hándicap <10, 10-18, 18-25, ≥25 (y los sumarios <18, ≥18) · meses nov-dic y ene-abr · total previo <130, 130-140, 140-150, ≥150 · temporada (solo informa, no se puede quitar).

## Criterios de decisión
1. **Quitar un grupo**: rinde menos de +1 % en el conjunto o en la RECIENTE, con n ≥ 100 en la muestra donde falla, y el ROI tiene el mismo signo en las dos épocas. Se decide con el escalón que se avisa hoy primero (+4) a precio real. Si además se cambia de escalón, tiene que fallar también en el nuevo.
2. **Cambiar de escalón**: solo si el nuevo gana más (ROI a precio real) en TODAS las épocas y su peor racha (importes, precio real, apuestas por orden de fecha) no empeora más de un 25 %. Se comprueba igual a la cuota mínima; si los dos precios no coinciden, no se cambia. En B hay tres muestras (antigua, casas 2018-20, Kalshi) y tiene que ganar en las tres.
3. **Extrapolación**: para cada variable que entra en la regla, rango 1 %-99 % de lo visto al ajustar. Se cuenta cuántas apuestas quedan fuera, cuántas entran SOLO por estar fuera (se topa la variable en el borde y se recalcula) y cuánto rinden. Informa; no crea filtros nuevos.
4. Réplica: si no sale la cifra de referencia (±1 punto de ROI), se para y se busca el fallo.
5. Con 10 grupos por método, alguno saldrá en rojo por azar: un grupo malo con n < 100 se cuenta pero no se toca.

# Resultado (2/01/2027)
Réplicas exactas: pista 887, 59,2 %, +12,5 %, z 3,99; descanso casas 1.093 (+12,7 % 2010-17, +7,4 % 2018-20, a 1,909) y Kalshi 169, +18,3 %, z 2,57.
Precio medido del «Más» al descanso en Kalshi: −0 1,87 · −2 1,66 · −4 1,50 (4.092-4.371 descansos).
- **Quitar grupos: ninguno**, en ninguno de los dos métodos.
- **Cambiar de escalón: no**, en ninguno. Pista: +0 gana más en las dos épocas a precio real, pero la peor racha empeora un 26 % (36 % en la reciente) y a la cuota mínima no gana más en la reciente. Descanso: −0 no gana más en casas 2018-20 (+5,2 frente a +5,5 %) y dobla la racha (19,1 frente a 8,9); −2 pierde frente a −4 en la antigua.
- **Extrapolación: no hay fallo como el de los árbitros.** La pista no usa el hándicap. En el descanso el trío resta por hándicap en contra del «Más»: 1 sola apuesta de 1.251 con ≥ 18 puntos.
## Desviaciones y avisos
- Kalshi: las cifras por escalón usan las 158 señales con precio en los tres; las cifras de referencia, 169.
- `extra.py` se escribió después de ver los resultados: informa y no decide.
- Las casas 2010-20 a −2 y −4 se pagan a la cuota media de Kalshi 2025-26: no hay cuota real de entonces.
Orden: cargar.py, pista0.py, pista1.py, trio.py, desc0.py, desc1.py, extra.py (necesitan `f_mt.pkl`, que sale de basket_vivo/fotos.py; borrada la copia).
