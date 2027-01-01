# Auditoría de BEISBOL_PRIMAVERA (1/01/2027). Escrito ANTES de calcular nada propio
Ya he leído sus programas y sus salidas (n 228, +20,7 %, z 3,20). No he calculado todavía nada mío.
Todo se rehace con programas propios, desde los `.jsonl.gz` crudos de `prim/` y el GFS de NOAA.

## Qué me haría pedir la PAUSA (basta una)
P1. La línea no es previa: indicios de línea del directo en ≥ 10 % de las apuestas, y quitándolas el ROI baja de +5 % o la z de 1,65.
P2. Rehecho por mí, la misma regla da ROI < +5 % o z por día < 1,65 (error de programa o de datos).
P3. El tiempo no es de la víspera (pasada posterior) o la hora/campo/orientación está mal en > 10 % de las apuestas, y corregido cae por debajo de P2.
P4. «Normal» y «centro» calculados solo con años anteriores → ROI < +5 % o z < 1,65.
P5. La z ajustada por el número de ideas parecidas ya miradas en estos mismos datos queda en p > 0,05 (Bonferroni con el recuento que encuentre), Y además no hay confirmación independiente de la fórmula.
P6. Contando solo líneas apostables (rango que de verdad se ofrece antes del partido, media carrera peor) ROI < +3 %.
P7. El programa que avisa no hace lo mismo que el examen (signo, unidades, hora, campo, línea, cuota mínima) de forma que cambie el lado o > 15 % de los avisos.
## Qué me haría pedir MANTENER CON CAMBIOS
Fallos reales que no hunden el resultado por debajo de esos listones: importe, cuotas mínimas, campos, techo de línea, duplicados, partidos de equipos divididos, franjas del calendario que pierden de forma clara.
## Comprobaciones, fijadas de antemano
A. Línea: dispersión por año y casa; correlación con el resultado frente a temporadas regulares; número de líneas fuera de 8-12; si una casa previa da el mismo partido con otra línea (diferencia entre casas); relación de la línea con las carreras de las primeras entradas (una línea previa no puede saberlas más allá de lo que predice el resto).
   Prueba clave: correlación de la línea con las carreras de las entradas 1-3 y con las de 7-9. Previa: parecidas. Del directo: mucho más alta con las primeras.
B. Cuota: margen por casa, pares repetidos, cuota distinta entre casas para la misma línea.
C. Tiempo: bajar yo mismo un muestreo de GFS de S3 (60 apuestas) y comparar; fecha y pasada; temperatura en °C.
D. Campo: lat/lon, orientación independiente cuando la haya, y signo: viento previsto hacia fuera frente a la etiqueta oficial («Out To CF»/«In From CF»).
E. Duplicados, doble partido, equipo dividido, empates y partidos de < 9 entradas: qué pasa si los acortados cuentan como apuesta válida.
F. Normales y centro solo con pasado.
G. Recuento de ideas parecidas sobre estos datos en los PROTOCOLO.md y ajuste de z.
H. Ventanas del calendario, campos, años, sin mejores días, azar barajado dentro del mismo campo y año y dentro de la misma semana.
I. El motor: rehacer su cuenta con los mismos partidos.
J. Universitario (menos detalle): rehacer con mis programas desde la tabla más cruda que haya, mismas preguntas A, E, F.
## Anotado antes de calcular ganancias (tras mirar líneas, planos y código, sin dinero)
- Línea: no hay rastro de directo (correlación con entradas 1-3 igual que en la liga regular; cuotas de ganador normales; las casas de 2024 dan lo mismo ±0,5).
- Orientación: en el plano de OpenStreetMap, JetBlue (motor 101,7°), Scottsdale (19,3°) y Sloan (353,9°) están mal: yo leo 40°, 48° y 30°. Clover y CoolToday, sin comprobar. Fijo esas tres y calculo una sola vez la regla corregida.

# RESULTADO (1/01/2027): MANTENER CON CAMBIOS. Ningún criterio de pausa se cumple
| Comprobación | Suyo | Mío |
|---|---|---|
| Regla, 2021-25 | 228 · +20,7 % · z 3,20 | 228 · +20,7 % · z 3,20 |
| 2024-25 | +13,6 % | +13,6 % (z 1,44) |
| Media carrera peor / además cuota −3 % | +13,8 % / — | +13,8 % / +10,5 % (z 1,74) |
| Solo años anteriores | 169 · +20,7 % · z 2,99 | 170 · +20,0 % · z 2,90 |
| Tres campos con la orientación del plano | — | 232 · +18,6 % · z 2,89; 2024-25 +14,8 % |
| Viento con el signo al revés / girado 90° / −90° | — | −0,8 % / +9,5 % / +1,8 % |
| Solo líneas 8-12 | — | 203 · +22,3 % · z 3,31 |
| Carreras − línea frente a la fórmula (1 = perfecta) | — | 0,75, z por día 4,9 (2021-23 3,4; 2024-25 3,7) |
| Primer aviso (apertura o final) 2024-25 | — | 137 · +13,4 % · z 1,78; 2025 solo +3,5 % |
| Lo que avisaría el motor | 220 · +19,1 % | 220 · +19,1 %; 208 coinciden |
Criterios: P1 no · P2 no · P3 orientación dudosa en 33 de 228 (14 %), pero corregida aguanta · P4 no · P5 por los pelos: 69 ideas ya miradas piden z 3,18 y hay 3,20 (con la orientación corregida no llegaría; la sostiene la relación carreras-fórmula, con pesos de otra liga) · P6 no · P7 no (13 % de avisos distintos).
## Universitario (papel)
Rehecho: 982 · +23,0 % · z 7,75 (suyo 981 · +22,7 %). **Fallo:** la línea es la de apertura, pero la cuota es la FINAL (`examen.py` de temperatura_rara: `qu_` = `cu`). Con la de apertura: 888 · +19,9 % · z 6,40; sin las activas 585 · +16,6 % (suyo +20,6 %). Línea y cuota finales: 682 · +19,9 %. Las activas aguantan con la cuota buena: raro +20,7 % (156), contra +29,2 % (173), suma +18,6 % (102).
