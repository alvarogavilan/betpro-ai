# Auditoría de las tres reglas con dinero (26/12/2026, escrito antes de calcular nada)
Objetivo: demostrar que están mal. Todo se programa de nuevo desde los ficheros crudos de ESPN (lib/) y nflverse; del estudio solo se usan las líneas SBR ya unidas (ncaab.pkl), que se contrastan con las de ESPN donde hay las dos.

## 1. Pista neutral
Regla fija (no se toca): memoria = Σ(puntos − cierre, recortado a ±45)·0,5^(días/730) / (N+10) de partidos neutrales de esa pista en días anteriores; Menos si ≤ −3,19.
Pruebas, todas se cuentan aunque salgan mal:
a) Réplica. b) Línea de cierre contaminada: regresión de (puntos − apertura) sobre (cierre − apertura); pendiente > 1 = la línea «sabe» el resultado; ESPN frente a SBR en los mismos partidos. c) Marca neutral: ¿partidos marcados neutral donde el local juega en su pista habitual? ¿neutrales sin marcar en la misma sede? d) Cuota real frente a supuesta 1,909. e) Apertura; todas las casas del campo core. f) Memoria solo de temporadas anteriores frente a solo de este mismo torneo (≤ 30 días). g) Controles: media del torneo/mes, equipos (efecto de cada equipo en sus partidos previos), total de la línea. Azar: barajar sedes dentro de (temporada, mes) y dentro de (temporada, tipo de torneo), 1.000 veces. h) Regresión de puntos − línea sobre la memoria en TODOS los neutrales de 2020-26: da la ganancia esperada sin escoger la cola. i) Esta temporada: probabilidad binomial.
**Estimación futura:** media a posteriori con previa N(−3 %, 4 %) [lo que rinde una regla al azar del comité y su dispersión] usando solo 2020-26, y corrección por nº de variantes sobre el p del ciego.
**Mala** si: la fuga se demuestra, o la réplica no sale (±1 punto de ROI), o la ganancia encogida es ≤ 0 al precio real.

## 2. Árbitros
Regla fija: coef.json + umbral −1,12. Réplica desde cero; mismas pruebas de línea; el precio en directo: con los partidos en papel (Kalshi), línea justa en directo frente a (previa + marcador fuera de ritmo): si es más baja, el mercado ya lo sabe. Ganancia = P(acierto con la línea en directo) × cuota real de Kalshi con comisión, para +0/+2/+4. **Mala** si la ganancia a precio en directo es ≤ 0.

## 3. Viento
Regla fija: previsión ≥ 10 mph, Menos. Señal que de verdad se usa: la previsión −2/−1 días (previous-runs) y el «primer aviso que llegue a 10» (−2 ó −1 ó 0). Línea: apertura, cierre y punto medio. Escalera +0/+3/+5/+7 con la distribución de partidos sin viento como precio justo (margen 4,5 % y 6 %).

## 4. Reparto
Se ELIGE solo con datos anteriores al examen de cada regla (árbitros < 16/12/2018 por validación cruzada, pista ≤ 2019-20, viento ≤ 2020) y se CONFIRMA una vez con lo posterior. Esquemas (12): plano 100/50/50; plano igual; proporcional a la ventaja encogida; Kelly ¼; × {línea +0, +4/+5 segura} × {sin tope, tope de 3 al día}. Dobles aparte. Criterio: más días verdes sin perder más del 10 % de la ganancia por euro y sin empeorar la peor racha.

## Resultado (26/12/2026)
- **Sin fuga ni error de cálculo**: pista 887 apuestas +12,5 % (z 3,99) y árbitros 3.085, +6,3 % (z 3,73), salen iguales con código nuevo.
- **Pista**: la señal existe (pendiente 0,35 y 0,34 en las dos épocas, z 4,2 y 2,8), pero en 2020-26 explica un 54,9 % de aciertos, no el 59 %. No cumplió su propio listón (z 2,23 < 2,4). Ventaja honesta +4 % (de −1 a +9). Con las cuotas mínimas del aviso (1,55 / 1,68 / 1,80) la ganancia esperada es ≤ 0.
- **Árbitros**: la línea de Kalshi en directo no baja (+0,4 ± 0,5 puntos sobre el ritmo, 29 partidos): el mercado no cuenta al trío. Queda +3,3 % (línea normal a 1,88), +3,6 % (+2 a 1,71), +2,1 % (+4 a 1,57).
- **Viento**: el aviso sale la primera vez que la previsión llega a 10 mph y nunca se había medido así: −3,2 % al cierre, +1,9 % a media línea (n 230). Confirmado a −2 y −1 días +13,1 % al cierre (n 115); los que saltan tarde −27 % (n 41). Visto después de mirar: hay que confirmarlo.
- **Reparto**: ninguno de los 24 esquemas cumple el criterio en las dos etapas. Las líneas seguras suben los días verdes entre 5 y 7 puntos y cuestan parte de la ganancia por euro (de +3,5 a +0,9 % antes; de +6,8 a +4,2 % después). Dobles: no dan más días verdes y doblan la oscilación.
- **Desviaciones del protocolo**: 24 esquemas y no 12 (se añadió la bolsa diaria y se cruzó con los cuatro pesos); la estimación de la pista usa también la regresión con todos los años; los cortes del viento en `viento2.py` son a posteriori.
- Orden: cargar.py, pista.py, pista2.py, arbitros.py, vivo.py, viento.py, viento2.py, reparto.py, final.py.
