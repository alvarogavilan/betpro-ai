# La línea rara para ese campo, béisbol universitario (1/01/2027, escrito ANTES de calcular ganancias)
De dónde sale: en `../suelo_cero/` una recta con los tres años dijo que (carreras − línea) baja 0,54 por cada carrera que la línea se aleja de la media de líneas de ese campo (z −11). **2026 ya está visto en esa recta: no es un ciego limpio.** Por eso se pide más y, pase lo que pase, hace falta confirmarlo.
**Rareza D** = línea de hoy − media de las líneas de apertura de los últimos 20 partidos ANTERIORES en ese campo (días anteriores, mínimo 8, hasta 400 días).
**Reglas:** D ≥ +1,5 · +2 · +2,5 · +3 → Menos; D ≤ −1,5 · −2 · −2,5 · −3 → Más. Cuota real de apertura.
ENTRENO 2024 · ELEGIR 2025 · CIEGO 2026. De cada lado se elige UN corte: el de mayor z mínima en 2024 y 2025 con n ≥ 60 en cada uno; pasa si z ≥ 1 en los dos.
**Aprueba** un lado si: 2026 ROI ≥ 3 % y z por día ≥ 2; con la línea de CIERRE (rareza calculada igual, sobre el cierre) ROI ≥ 2 % y z ≥ 1,65; media carrera peor ROI > 0; sin 5 mejores días ni 3 mejores campos ≥ 3 %; sin los métodos activos ≥ 3 %; cada año > 0; y barajando las líneas raras entre partidos del mismo mes (500 veces) lo iguala ≤ 1 %.
**Desconfianza principal:** si ESPN apunta mal algunas aperturas, la línea mala no existió y no se pudo apostar. Se mira: (a) cuánto se corrige la línea hasta el cierre en los partidos raros; si se corrige más de la mitad de la rareza, es sospechoso; (b) el resultado quitando los partidos en que la línea se mueve ≥ 1,5.

**Resultado:** ningún lado pasa ENTRENO + ELEGIR (Menos ≥ +1,5: +5,0 % z 0,64 y +19,2 % z 4,09; en 2024 casi no hay historial para la media del campo). **No aprueba.** 2026 no se abrió para decidir.
## Modelo para el examen de 2027 (escrito antes de calcularlo)
Ya no queda ciego en el pasado, así que lo que sigue solo sirve para CONGELAR una fórmula; el examen es la temporada 2027.
Carreras − línea (recortado ±12) = a + b·(línea − 12,8) + c·rareza de la línea en el campo (encogida: suma de diferencias / (n + 8), 0 si no hay historial) + d·temperatura rara + e·viento raro hacia fuera (0 sin orientación). Regresión con freno 50. Se informa año a año dejando fuera ese año.
Apuesta cuando la previsión pasa de ±1,0 · ±1,5 · ±2,0 carreras. Se congela el corte con mayor z dejando fuera cada año.

## Resultado del modelo y examen con partidos nunca usados (escrito antes de mirarlos)
Fuera de su año, P ≤ −1 → Menos: +22,3 / +21,5 / +21,6 % (2024, 25, 26), total +21,9 % (n 968, z 7,33); sin lo activo +19,3 % (n 638, z 5,48); media carrera peor +15,9 %; línea de cierre +20,1 % (z 4,92). **Se congela P ≤ −1 → Menos** y la fórmula de `formula.json`. El lado Más (P ≥ +1,5: +18,9 %, n 286) queda en papel. Aviso: las piezas se eligieron viendo los tres años; no es un ciego.
**Examen A, 2023 (mayo y junio):** nunca usado por la fórmula; línea final de ESPN con su cuota (no hay apertura). Visto antes solo «línea ≥ 13 → Menos». Fórmula congelada, rareza de línea con el historial que haya.
**Examen B, Polymarket:** partidos universitarios con total que no estén en la tabla (ESPN no trae cuotas de febrero y marzo de 2026), si los hay.
**Confirma** si A y B juntos dan ROI > 0 con n ≥ 60 y z ≥ 1,65. Con menos n o z, papel y examen con la temporada 2027: pasa a dinero en cuanto haya ≥ 60 apuestas nuevas con ROI ≥ 5 % y z ≥ 1; se para si con ≥ 100 el ROI es ≤ 0.

**Examen A (2023):** P ≤ −1 → Menos, n 40, +24,0 %, z 2,39, acierta 68 % (Menos a todo: +10,1 %, n 256; sin datos de viento ese año). **Examen B:** no hay partidos. **n 40 < 60: NO confirma. Queda en papel hasta 2027**, como estaba escrito.
Comprobaciones informativas (no cambian la decisión): cierre con la cuota de cierre; quitar el tiempo de la fórmula; quitar la línea de la fórmula; azar barajando P dentro del mismo mes; partidos en campos ya vigilados.

## Lo que se congela para 2027 (1/01/2027, antes de que empiece la temporada)
Sin la rareza de la línea sale igual (+23,0 / +22,3 / +22,8 %) y no hace falta guardar historial, así que se sigue **la versión sencilla**:
`P = −0,1448 − 0,4397·(línea − 12,8) + 0,5422·(°C raros / 5) + 1,3194·(mph raros hacia fuera, entre −20 y 20 / 10)`; sin viento conocido, 0. **P ≤ −1 → Menos.**
Fuera de su año: n 981, +22,7 %, z 7,72; sin los partidos que ya avisan los métodos activos n 648, +20,6 % (+23,0 / +17,6 / +19,7 %); media carrera peor +16,7 %; 2023 (informativo) n 44, +21,1 %. Acierta 76,5 / 71,9 / 65,7 % con +2, +1 y 0 carreras.
Está en `radar-betfair/src/beisbol-tiempo.mjs` (regla `formula`, BEISBOL_FORMULA), en papel y sin Telegram. Examen: `examen_2027.py <registro>`, primer aviso de cada partido, línea y cuota que había en ese momento.
**Se aprueba** con ≥ 60 apuestas nuevas, ROI ≥ 5 % y z por día ≥ 1, y además ≥ 30 que no avisara ya otro método con ROI > 0. **Se cierra** con ≥ 100 y ROI ≤ 0. Se mira el 3/03, el 24/03, el 14/04 y al acabar junio; no más veces.
**Aviso sobre los datos:** ESPN no conserva cuotas de febrero y marzo de 2026. Si en febrero de 2027 no da línea, la fórmula no puede apuntar nada.
