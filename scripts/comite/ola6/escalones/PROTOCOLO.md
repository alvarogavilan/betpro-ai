# Escalones de los métodos del tiempo y del gran favorito (2/01/2027, escrito ANTES de calcular)
**Pregunta.** Los avisos mandan primero la línea más segura. ¿Conviene? ¿Y alguna fórmula se usa fuera del rango en que se ajustó?
**Ya visto antes de escribir esto (no es un ciego):** `ola4/importe/salida_escalera.txt` dio, solo en los años posteriores y todo junto, cada escalón a la cuota mínima y a un precio estimado. `ola5/adelantador` dio la línea normal del calor con Bet365 2021-25. No se había mirado por épocas, ni con la línea EXACTA que escribe el motor, ni con precio real de Kalshi en NFL y universitario, ni los extremos.

## Apuestas (reglas del motor, sin tocar cortes)
| Método | Lado | Épocas | Línea y cuota |
|---|---|---|---|
| viento NFL (−2 y −1 días ≥ 10 mph) | Menos | 2006-12 · 2013-19 · 2022-26 | cierre; nflverse o 1,87 |
| calor MLB | Más | 2011-15 · 2016-19 · 2021-23 · 2024-26 | apertura; Bet365 en 2021-25, ESPN en 2026 |
| frío raro uni | Menos | 2024 · 2025 · 2026 | apertura real o 1,87 |
| viento en contra uni (sin frío raro) | Menos | 2024 · 2025 · 2026 | igual |
| viento y frío a medias uni | Menos | 2024 · 2025 · 2026 | igual |
| primavera MLB | Menos | 2021-23 · 2024-25 | la de su estudio |
| gran favorito NCAAF | Más | 2006-14 · 2015-19 · 2020-26 | la de su estudio |

**Línea del escalón = la que escribe el motor.** NFL: total + 5/3/0. Béisbol: suelo(total − 0,5) + 0,5 y luego ± 2/1/0 (con total entero, el Menos sale media carrera peor y el Más media mejor). NCAAF: techo(total + 0,5) − 0,5 y luego − 7/3/0. Línea igual al resultado = devuelta.

## Precios
1. **Cuota mínima** que pide el aviso.
2. **Precio real** de la línea alternativa si existe (Kalshi: compra + comisión 0,07·p·(1−p), horquilla ≤ 6 céntimos, antes del partido).
3. **Cuota estimada** si no: con TODOS los partidos del deporte se cuenta cuántos ganan en la línea publicada y en la del escalón (enteras y medias por separado); ese salto se suma (en logaritmo de probabilidades) a la probabilidad que da la cuota de la línea publicada; se cobra un **6 %** de margen (se enseña también 5 y 7 %). La línea publicada tal cual se paga a su cuota. Variante de control «directa»: 1 / (frecuencia histórica × 1,06), sin centrar.

## Qué se enseña
Por método, época y escalón: n, acierto, ganancia por 100 € a la mínima y a la estimada (o real), z agrupada por día, peor racha (máxima caída acumulada, en importes), fallos seguidos, días y meses en verde.

## Criterio (no se mueve)
- **El primer escalón cambia** solo si el nuevo gana más que el actual en TODAS las épocas, a la cuota mínima Y a la estimada, y su peor racha (todas las épocas seguidas) no empeora más de un 25 % en ninguno de los dos precios. Si pasan los dos candidatos, se sube al de en medio, y a la normal solo si además bate al de en medio con la misma regla.
- Si solo lo cumple con un precio, o falla una época: no cambia y se dice.
- **Cuota mínima:** no se baja nunca. Se avisa si la estimada o la real no llega a la mínima en la mitad de los partidos (el escalón casi no se podría apostar).
## Extremos (lista cerrada)
«Rango de ajuste» = percentiles 5-95 de la variable en TODOS los partidos de la muestra con la que se ajustó; fuera de 1-99 se cuenta aparte. Para la variable que dispara la regla (siempre está en la cola): extremo = por encima del percentil 80 de las apuestas de la PRIMERA época.
- viento NFL: viento; total bajo; total alto; hándicap grande. · calor: temperatura rara; línea baja; línea alta; viento raro fuera de rango (solo hay desde 2021). · frío raro: grados; línea alta; línea baja. · en contra: viento; línea alta; línea baja. · a medias: suma; línea alta; línea baja. · primavera (fórmula ajustada en el universitario): línea − centro, temperatura rara y viento raro fuera del rango universitario. · gran favorito: hándicap; total bajo; puntos que quedan al débil (los más bajos).
- **Se quita un extremo** solo si, con n ≥ 60, rinde < +1 % en el primer escalón a la cuota mínima Y en la línea normal a su cuota, y es negativo en al menos dos épocas con n ≥ 20 cada una.
- Nada de filtros nuevos. Son 22 miradas: alguna saldrá mal por azar; por eso se piden dos épocas.

## Cambios después de la primera pasada (2/01/2027; se dicen porque ya había visto resultados)
1. **Margen de la línea publicada.** La primera pasada suponía 4,7 % a todos. Se cambió por el margen de verdad de cada cuota (NFL 2,8 %, MLB 4,7 %, universitario 7,2 %). Está guardada en `salida_escalones_1a_pasada.txt`: **las siete decisiones son las mismas**, y también con 5 y 7 % de margen.
2. **Fallo encontrado en el calor** (`beisbol-tiempo.mjs`, `preparar`): con total entero (9) el motor redondea la base hacia ABAJO (8,5) también en el Más, así que pide Más de 6,5 / 7,5 / 8,5 a las mismas cuotas mínimas que con 8,5. Nadie paga eso: en Kalshi 2026 llega a la mínima el 0-5 % de las veces. La cifra «a la cuota mínima» del calor mezcla apuestas que no se pueden hacer. NCAAF, también Más, redondea hacia ARRIBA y está bien.
   **Anexo, escrito antes de calcularlo y solo informativo:** calor con la base hacia arriba cuando el total es entero; mismos escalones, épocas y criterio; precio real de Kalshi 2026 con esa línea. No decide el escalón por sí solo: se propone arreglar la línea, que es una corrección, no un filtro.
3. NCAAF en Kalshi: el cruce automático solo casa 5 apuestas; se añaden a mano las que se reconocen por las siglas (fecha y equipos), sin mirar lo que ganan.

# Resultado (2/01/2027)
- **Cambian dos de siete:** viento en contra universitario y primavera de la MLB pasan a empezar por el escalón de +1 (1,58 y 1,64). Los dos ganan más en todas las épocas y con los dos precios, y la peor racha baja (−1 y −13 %). Salen igual con 5, 6 y 7 % de margen. La diferencia apuesta a apuesta a la cuota mínima es de +3,5 puntos (z 1,96) y +3,0 (z 1,55): apunta, no es una certeza.
- **No cambian:** viento NFL (a la mínima solo mejora en 1 de 3 épocas), calor, frío raro y «a medias» (falla 2026 o la racha), gran favorito (gana más en las tres épocas con la normal, pero la racha empeora un 57 %).
- **Extremos:** no se quita ninguno. Al final son 27 miradas (arriba puse 22 por contar mal: línea y total van por los dos lados) y solo 7 tienen 60 apuestas o más; en las otras 20 no se puede decidir.
- **Calor:** hay que arreglar la línea con total entero. Con la línea corregida y a la mínima gana +1,6 / +1,0 / +1,4 %; el +8 % de antes no se podía apostar.
- Precio real: NFL 136 partidos y NCAAF 532 en Kalshi; MLB 2026. En universitario de béisbol y primavera NO hay precio real de la línea alternativa: es estimado.
- Apuestas reales con precio de Kalshi: 21 de viento, 9 de gran favorito y 85 de calor. Sirven para saber la cuota, no para decidir el escalón.
- **Limitación:** `base.py` y `kalshi.py` leen `games.csv`, las previsiones y `kal.pkl` de la carpeta temporal de la sesión; si se borra, hay que bajarlos otra vez de las publicaciones del repositorio.
