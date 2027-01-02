# Deportes rápidos y registro de Smarkets — protocolo (escrito el 1-2/01/2027 ANTES de calcular ganancias)

Datos: rama `mercados-registro` (Smarkets, todos los mercados, 9/12/2026-1/01/2027), sin fútbol ni tenis de mesa (los llevan otros).
Precio: el de compra real (`back`), última foto entre 1 y 80 min ANTES del inicio (salvo que se diga otra foto), con dinero disponible ≥ 5.
En contra (`lay`): se compra lo contrario a cuota 1/(1-1/lay), solo en mercados de más de dos salidas. Comisión 2 % de la ganancia.
Anuladas («voided») y a medias fuera; sin liquidar fuera (se cuenta cuántas).
Épocas por día de inicio (UTC): ENTRENO 9-17/12 · ELEGIR 18-24/12 · CIEGO 25/12-1/01.
Unidad: 1 apuesta plana; varias líneas del mismo mercado en un partido se promedian (peso 1 por partido). z: ENTRENO y ELEGIR agrupada por partido; CIEGO agrupada por partido y por día (vale la menor).
Filtro: z ≥ 1 y ROI > 0 en ENTRENO (≥30 partidos) y en ELEGIR (≥20). Solo lo que pase abre CIEGO, una vez.
Aprueba: CIEGO ROI ≥ 3 %, n ≥ 100 partidos, z ≥ 2 (con Bonferroni por el número de reglas que abren). Si no llega en tamaño: papel congelado con su n necesario.

## A. Calibración
Celda = deporte × tipo de mercado (nombre sin equipos ni números) × lado (local/visitante · favorito/no favorito · más/menos · sí/no · par/impar · empate · resto) × tramo de cuota
[1,01-1,25) [1,25-1,6) [1,6-2,1) [2,1-3) [3-6) [6-15) [15-60), más la celda sin tramo, más la celda por liga (sin tramo).
Aparte, sin dinero: acierto real menos probabilidad justa (punto medio compra/venta), para dar la cuota mínima.

## B. Incoherencias en la misma foto
B1. Seguras: comprar todas las salidas por <1; Más de L1 + Menos de L2 con L1≤L2; hándicap igual; ganador y hándicap ±0,5.
B2. Derivado frente a los principales: modelo SOLO de precios (no usa resultados), ajustado con ENTRENO: probabilidad justa del derivado según ganador + hándicap + total + línea propia.
En ENTRENO se predice por días cruzados. Se compra el derivado si cuota × p_modelo (con comisión) ≥ 1+u, u ∈ {0, 3 %, 7 %}. Por deporte × tipo, y por deporte.
B3. Escalera: cada línea frente a la curva de las demás líneas de su escalera, mismos umbrales.

## C. Tiempo entre fotos
C1. Derivado viejo: el principal se ha movido ≥0,10 (logit) entre la foto de 40-80 min y la última, y el derivado no ha cambiado de precio; se compra hacia donde va el principal.
C2. Impulso y contrario: mercado movido ≥0,10/≥0,20 logit entre esas fotos: seguirlo o ir en contra, a la última foto.
C3. ¿El desvío de B2 en la primera foto predice el precio de la última? (ganancia de cierre, sin resultados; en las tres épocas porque no es una ganancia.)

## Trampa encontrada antes de empezar (corrige también a estudios anteriores con este registro)
La hora `t` de cada foto es la de ANTES de pedir los precios. Las fotos grandes (sábados, universitarios) tardan hasta 35 min en leerse: con «última foto antes del inicio» se cuelan precios de partidos ya empezados.
Regla fijada: duración = hueco hasta la foto siguiente si pasa de 10,6 min; si no, el menor entre ese hueco y 2,6 × lo estimado por nº de peticiones. Una foto vale si inicio − t ≥ duración + 1 min.

## Añadidos ANTES de calcular lo suyo (2/01)
- Liquidación: en mercados con resultado, una selección sin resultado es una que murió antes = PERDIDA (el registro no la guarda). Sin esto las salidas múltiples daban de +30 a +140 % (falso).
- D. Precio temprano (`smarkets-apertura`, primera foto ≥5 h antes): comprar cada lado (favorito/no favorito, local/visitante, más/menos, sí/no, empate) por deporte × tipo y por deporte × liga × tipo. Mismo filtro que A. Aparte, sin resultados: cuánto vale esa compra al precio medio de la última foto.
- D2. Movimiento temprano → última foto: lado que se ha acortado/alargado ≥0,10 y ≥0,25 (logit) desde la foto temprana: seguirlo o ir en contra a la última foto.

## Apertura del CIEGO (una vez; 3 reglas pasaron → listón z ≥ 2,39)
R1 críquet, local, «Match winner (including super over)», cuota 1,60-2,10 · R2 NHL, empate en tiempo reglamentario · R3 baloncesto, hándicap a la primera foto (≥35 min) con valor del modelo ≥3 %.

# RESULTADOS (2/01/2027)
Muestra: 568.158 selecciones, ~15.850 eventos, 182.836 mercados completos, 16 deportes (sin fútbol ni tenis de mesa). 2.642 variantes con muestra suficiente. **Aprueba: ninguna.**

| Parte | Variantes | Pasan ENTRENO+ELEGIR | Pasan CIEGO | ROI típico |
|---|---|---|---|---|
| A calibración | 1.723 | 2 | 0 | −10 % |
| B2/B3 incoherencias y C tiempo entre fotos | 213 | 1 | 0 | de −25 a −1 % según regla |
| D precio temprano (≥5 h) y su movimiento | 706 | 0 | – | −11 % |

CIEGO: R1 críquet local 1,60-2,10: +24 % / +15 % / **−14,5 % (n 21)**. R2 NHL empate: +40 % / +32 % / **−30,9 % (n 48, z −1,4)**. R3 baloncesto hándicap frente al modelo: +25 % / +43 % / **−57,6 % (n 10)**. Las tres se cierran (ciego corto, pero ninguna llegaba al listón y el signo es contrario).

- Precio medio de Smarkets calibrado: 999 celdas con probabilidad 5-95 %, desviación típica de z = 1,02 (1,00 = puro azar). Los fallos «grandes» que quedan son colas: galgos y sorpresas a <5 % salen menos de lo pagado, y salidas imposibles (empate en el hándicap de la NBA, «sin goles», 0 de ~340).
- Coherencia: modelo solo de precios explica el 97,8 % del precio de los derivados (R² en escala logit, días no usados). 1 sola compra segura en 10.229 escaleras de totales (+1,1 %), 0 en 5.185 de hándicap y 0 en 10.114 pares ganador+hándicap.
- El desvío entre derivado y principal no se corrige después: pendiente mediana 0,018 (0 = nada, 1 = se corrige entero). No es un retraso, es margen/ruido. Comprar el derivado «viejo»: −25 % / −8 %.
- Coste mínimo por deporte (lo que se pierde comprando al azar en el tipo más barato): NFL/NCAAF 2,7 %, NHL 2,8 %, snooker 4,1 %, dardos 5,2 %, críquet 6,1 %, baloncesto 6,2 %, voleibol 8,3 %, tenis menor 9,3 %, balonmano ~15-18 %.

## Fallos encontrados y corregidos
1. Selecciones sin resultado = perdidas (sin esto, «filones» falsos de +30 a +140 % en descanso/final, cuarto más anotador, marcador de set…).
2. Hora de la foto anterior a la lectura de precios (hasta 35 min de retraso en fotos grandes). La mitad de los eventos tenía una última foto dudosa; el daño real es pequeño (0,5 % de los partidos de baloncesto y 4,3 % de los de críquet cambian >5 puntos). Arreglo: guardar la hora de cada cotización en `smarkets_registro.mjs`.
3. El falso +32 % de «valor de cierre» en descanso/final era el recorte de probabilidades a 0,3 % en cuotas de 500-1.000.
4. «Triple double» no es un mercado de una sola salida ganadora: sus sumas <1 no son compra segura.

## Potencia
24 días detectan ventajas grandes, no de 3 %: con 200 partidos por celda hace falta ≈ +14 % para z 2. Para confirmar un +5 % harían falta ~1.600 apuestas; un +3 %, ~4.400.
## Fuentes nuevas miradas
Ninguna gratuita y permitida con cuotas de voleibol, balonmano, dardos, snooker, bádminton, futsal, floorball o speedway. Ver informe.
