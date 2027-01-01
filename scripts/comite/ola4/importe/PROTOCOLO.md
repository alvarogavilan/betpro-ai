# ¿100 € en las señales fuertes y 50 € en el resto? (1/01/2027, escrito ANTES de calcular)
**Pregunta.** Dentro de cada método aprobado, ¿gana más la apuesta cuya señal es más fuerte? Sin variables nuevas: solo la medida que ya usa cada regla.

**Regla única para los once:** «fuerte» = la señal está en la MITAD más fuerte de las apuestas de ENTRENO (corte = mediana de la fuerza en ENTRENO; no mira resultados). Un corte por método, ningún otro se prueba para decidir.

| Método | Fuerza (más = más fuerte) | ENTRENO (fija el corte) | POSTERIOR (examina) | Precio |
|---|---|---|---|---|
| viento NFL | la menor de las dos previsiones (−2 y −1 días), mph | 2006-12 GEFS | 2013-19 GEFS + 2022-26 Open-Meteo | cierre, cuota real de nflverse o 1,87 |
| árbitros | −previsión de la fórmula congelada | < 16/12/2018 (validación cruzada) | después | cierre, cuota real o 1,909 |
| pista | −memoria de la pista | temporadas ≤ 2019-20 | 2020-21 en adelante (temp ≥ 2020) | igual |
| descanso | modelo de ritmo + la mitad de la previsión del trío (los dos van en puntos; el trío es de partido entero) | SBR ≤ 2014-15 | SBR 2015-16 a 2020-21 (1,909) + Kalshi 2025-26 (compra real) | |
| calor MLB | grados sobre lo normal | 2011-15 | 2016-19, 2021, 2024-26 | apertura, cuota real |
| vuelo MLB (sin los del calor) | índice 3·viento + 0,33·temp | 2011-15 | 2016-19, 2021, 2024-26 | apertura, cuota real |
| frío raro uni | grados por debajo de lo normal | 2024 | 2025-26 | apertura, cuota real de apertura o 1,87 |
| viento en contra uni (sin frío raro) | mph hacia dentro sobre lo normal | 2024 | 2025-26 | igual |
| suma uni | −S | 2024 | 2025-26 | igual |
| pretemporada MLB | −F (importe fijo por decisión del auditor: solo se mide) | 2021-22 | 2023-25 | su línea y cuota |
| gran favorito | −(total − hándicap)/2 | 2006-19 | 2020-26 | línea y cuota de la tabla del estudio |

**Prueba principal (una):** en POSTERIOR, suma de las once diferencias fuerte − débil, cada una con el peso de su precisión (inversa de la varianza), con los errores agrupados por día y deporte. Pasa con z ≥ 2.
**Por método:** diferencia z ≥ 1,3 (agrupada por día) Y la parte fuerte gana sola (ROI > 0 con z ≥ 1). Con once miradas, por puro azar pasaría 1. Por eso «demostrado» exige la conjunta; lo que pase solo por su cuenta se llama «apunta» salvo diferencia z ≥ 2,3 (Bonferroni a una cola con 11 es 2,6; 2,3 con la conjunta a favor).
**Qué se propone:** 100 € en las fuertes si la conjunta pasa y en ese método la diferencia es > 0 y la fuerte gana sola. Si no, importe único.
**La débil no gana:** si su ROI es ≤ 0 en ENTRENO y en POSTERIOR → proponer dejarla. Solo en POSTERIOR → se dice, sin proponer.
**Informativo, no decide:** tercio más fuerte; pendiente continua; todos los años juntos; peso por euros.

**Euros.** Ventaja prudente de `cinco.py`, repartida: la diferencia fuerte − débil medida en la línea segura, encogida con previa N(0, 10 puntos); la media del método no cambia. Se compara con 50 € para todo y con el mismo dinero repartido por igual (para separar «elegir bien» de «apostar más»). P10 = año malo. Con `ascenso.py`: la fuerte empieza en 100.

**Momento y escalera (descriptivo).** Apertura y cierre a cuota real solo donde no se haya medido. Escalera: cada peldaño del motor a su cuota mínima y a un precio de referencia sacado de los partidos sin señal con el mismo margen que la línea normal; precio real donde exista (Kalshi). Euros por 100 apostados y por apuesta de 50 €, peor bache, días y meses verdes. No se propone quitar la línea segura.

**Ya visto antes de escribir esto (no es un ciego limpio):** árbitros con cortes del 5, 3, 2 y 1 % (`exigente.py`); descanso con el modelo al 15 y 10 % (subía); viento en contra con cortes vecinos (entre +19 y +35 %); S por tramos («más S, más gana»); gran favorito con I ≤ 4, 5 y 6 (plano); frío y calor con cortes vecinos; viento NFL ≥ 12 y 15. Nadie había hecho la prueba por mitades ni la conjunta.

## Resultado de la prueba principal (1/01/2027, abierta una vez): NO
Diferencia fuerte − débil **−1,6 puntos ± 2,3, z −0,69** (pedía +2). La fuerte gana más en 5 de 11 métodos. Salida completa en `salida_prueba.txt`. No se prueba ningún otro corte para decidir.

### Por método (posterior; salida_prueba.txt y salida_detalle.txt)
Ningún método cumple las condiciones para «demostrado». Pasa por su cuenta solo el frío raro (+38,8 puntos, z 2,29; listón 2,3) y en ENTRENO salió al revés (−50,7, z −2,19). Descanso +6,1, z 1,05: no llega. Por azar se espera ~1 de 11. Control barajando la fuerza dentro de método y año (2.000 veces): el 86 % iguala o supera lo real.
Ninguna parte débil pierde en las dos etapas: no se propone dejar de apostar ninguna. Solo en posterior pierde la débil del frío raro (38 apuestas, −4,1 %), que en entreno ganó +47,8 %.

### Euros (salida_euros.txt, salida_pareja.txt), momento y escalera (salida_escalera.txt): descriptivos, no deciden.

### Fallos y avisos
- Viento NFL: la cuota real de nflverse es de casa con poco margen (1,95 de media); a 1,87 rinde unos 5 puntos menos. El archivo Open-Meteo en disco empieza en 2023, no en 2022 como puse arriba.
- El precio de referencia de los peldaños es ESTIMADO. En MLB se queda corto: −2 a 1,37-1,38 frente a 1,42-1,43 visto en Kalshi; por eso calor y vuelo se dan también a ese precio.
- raro, contra y suma: 79-83 % con cuota real de apertura; el resto a 1,87.
- Los años posteriores ya se habían usado para aprobar los métodos; lo nuevo es la comparación fuerte/débil. No es un examen ciego puro.
- cinco.py no reparte fuerte/débil: el reparto por mitades es añadido mío, con la diferencia encogida.

### Reglas congeladas EN PAPEL (1/01/2027; no cambian importes hasta su examen)
1. FRÍO RARO: fuerte = 8,7 °C o más por debajo de lo normal. Examen el 1/07/2028 con las temporadas 2027 y 2028 (~128 apuestas), a cuota real de apertura.
2. DESCANSO: fuerte = previsión del modelo + 0,5 × trío ≥ 3,15. Examen el 15/04/2028 con lo apostado desde el 1/01/2027, a precio real.
Aprueba cada una si fuerte − débil > 0 con z ≥ 1,3 por días y la fuerte gana sola (z ≥ 1). Una sola vez.
