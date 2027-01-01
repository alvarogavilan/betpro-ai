# Totales poco vigilados: línea extrema + tiempo raro en una sola cuenta (1/01/2027, escrito ANTES de calcular ninguna ganancia)
Solo se han mirado recuentos, medias y dispersión de líneas. Fórmula de partida (béisbol universitario, aprobada en la pretemporada de la MLB):
`P = −0,1448 − 0,4397·(L − centro) + 0,5422·(°C raros/5) + 1,3194·(mph raros hacia fuera, ±20, /10)`; P ≤ −1 → **Menos**, P ≥ +1 → **Más**. Dato del tiempo desconocido = 0 (como en la fórmula congelada).

## Fase 1. Copia de la fórmula. Cambio de escala fijado aquí, un solo intento por mercado
- **Béisbol:** coeficientes tal cual, en carreras. Centro = media de líneas de esa liga en los 365 días anteriores (mín. 100). En Kalshi, con pocas semanas, media de las demás líneas de la misma liga (solo líneas, nunca resultados).
- **Primeras 5 entradas:** la línea se pasa a 9 entradas multiplicando por 9/5 la diferencia con el centro; lo demás igual.
- **Otros deportes:** la línea se mide en desviaciones: (L − centro)/sd de la liga × sd de las líneas universitarias de béisbol (S0, se calcula con `mapa/base.pkl`). Centro y sd: 365 días anteriores (mín. 100 partidos); en mercados con menos de 365 días de datos, los demás partidos de la liga.
- **Fútbol americano:** no hay «hacia fuera»: cualquier viento resta. Término = −1,3194·(mph raros de velocidad/10). Temperatura igual (frío = menos puntos).
- **Baloncesto y hockey:** sin tiempo.
| Código | Mercado | Precio | Tiempo |
|---|---|---|---|
| C1 | MLB temporada regular, campos abiertos, 2011-19, 2021, 2024-26 | apertura, cuota real (1,89 si falta) | GEFS/GFS de la víspera |
| C2 | MLB primeras 5 entradas 2024-junio 2026 | apertura real ESPN BET / DraftKings | GFS víspera |
| C3 | Universitario de fútbol americano (FBS+FCS) 2007-26 | cierre, cuota real o 1,909 | GEFS/GFS víspera |
| C4 | Fútbol americano menor JUNTO: pretemporada NFL 2012-26, CFL 2021-26, UFL 2024-26, XFL 2020 y 2023 | última línea previa, cuota real | GFS víspera donde se pueda (2021-26), si no 0 |
| C5 | Béisbol de invierno (LMP, LIDOM, LVBP) y Clásico Mundial 2026, totales de Kalshi | compra (ask) ≥ 1 h antes + comisión | GFS víspera solo temperatura (no hay orientación de esos campos); Clásico, 0 |
| C6a-g | WNBA · Las Vegas · pretemporada NBA · NBL · universitario femenino · hockey universitario · pretemporada NHL | ESPN, cuota real | — |
| C7 | 21 ligas de baloncesto del mundo en Kalshi, juntas | última compra real del lado, de 6 h a 10 min antes, + comisión | — |
Sin línea de total gratis en ningún sitio (se comprueba y se dice): lacrosse, Liga Mexicana de verano, Triple-A, Puerto Rico, Australia, sófbol. Corea y Japón 2026: reservados, no se abren.
**Normal del tiempo:** la que ya usa cada base (±12 días u mismo mes, otros años). C4 y C5: GFS 12 UTC de la víspera, media a ±12 días en los OTROS años 2021-26, misma hora de validez, mín. 8.

**Ciegos ajenos que no se abren:** F5 jul-oct 2026, universitario femenino último cuarto (`mapa_lineas`), y por prudencia WNBA 2024-26, pretemporada NBA 2025-27 y universitario de fútbol americano 2024-26 + campos reservados (semilla 20261231): esos tramos solo se abren si la regla gana con z ≥ 1 en las dos fases anteriores, y F5 y femenino ni así (se informaría).
Fases de C1: 2011-16 · 2017-19 · 2021 y 2024-26. C3: ≤ 2015 · 2016-23 · resto. WNBA ≤ 2021 · 2022-23 · 2024-26. Pret. NBA ≤ 2022 · 2023-24 · 2025-26. Femenino: 50 % · 25 % · cerrado. F5: 2024-25 · mar-jun 2026 · cerrado. El resto (C4, C5, C7, Las Vegas, NBL, hockeys): todo de una vez, partido en dos mitades por fecha.
**Listón fase 1.** Hipótesis principales: Menos en C1-C5 (5) → z por día ≥ 2,33; las otras (Más y deportes sin tiempo) → z ≥ 2,9. Además n ≥ 100, ROI ≥ 3 %, todas las fases o mitades > 0 y media unidad peor > 0 (en Kalshi: 2 céntimos peor).
Recuento de variantes: 11 mercados × 2 lados = 22 (C6 cuenta 7).

## Fase 2. Fórmula propia (mercados con muestra): MLB, F5, universitario de fútbol americano, WNBA, universitario femenino
(resultado − línea)/sd, recortado a ±2, sobre [1, línea en desviaciones, temperatura rara/5, viento raro/10] con freno 50, ajustada SOLO en ENTRENO. Menos en el 10 % más bajo de lo previsto, Más en el 10 % más alto (cortes de ENTRENO). En ENTRENO se mide dejando fuera cada temporada. 5 × 2 = 10 variantes.
Pasa a CIEGO con ROI > 0 y z ≥ 1 en ENTRENO y ELEGIR. Aprueba: CIEGO n ≥ 100, ROI ≥ 3 %, z por día ≥ 2 (Bonferroni si pasan varias).

## Si algo aprueba: intentos de tumbarlo
Media unidad peor · línea de cierre (o de apertura) · sin los 5 mejores días ni 3 mejores campos/equipos · 1.000 barajas de P dentro del mismo mes · cada año y cada casa · sin lo que ya avisan los métodos activos · centro y normales solo con años anteriores. Más de +15 %: buscar el fallo antes de contarlo.

## Precisiones antes de calcular (sin haber mirado ninguna ganancia)
- Si en los 365 días anteriores no hay 100 líneas (pretemporadas, CFL, UFL, Las Vegas, NBL…), centro y sd = líneas de esa liga en las OTRAS temporadas; si solo hay una temporada, los demás partidos de esa temporada.
- S0 = 1,749 (5.283 líneas universitarias de béisbol, media 12,90).
- CFL en Kalshi: «occurrence_datetime» es el FINAL previsto (inicio + 3 h). El estudio viejo `viento_cfl_rugby` lo tomaba como inicio, así que sus 55 precios de Kalshi se colaban en directo. Aquí: inicio = ese dato − 3 h; última compra real del lado entre 24 h y 10 min antes; línea con precio más cercano a 50 %. Polymarket: «startTime» real, igual.
- Pretemporada NFL: primera casa con total y dos cuotas; sin cuota, 1,909. Sedes con techo o neutrales sin coordenadas: tiempo 0.
- Un partido, una apuesta: si está en Kalshi y Polymarket, Kalshi.
- z = suma de (ganancia) por día / raíz de la suma de cuadrados centrada en la media (como en `examen.py` de primavera).

## Examen limpio de la pretemporada de la NFL (1/01/2027, escrito ANTES de abrir esos resultados)
De dónde sale: en la fase 1 el grupo C4 no aprueba, pero dentro de él la pretemporada de la NFL da +15,4 % con los dos lados (n 173, z 2,14; 2014-26). Mirarla aparte se decidió DESPUÉS de verlo, así que eso no vale como prueba.
Datos nuevos: `sbr_html/nfl-preseason-odds-*` (archivo público de SBR). Las temporadas **2007 a 2013** no las ha usado nadie en el proyecto (la base de ESPN empieza a traer total en 2014).
Regla, la misma cuenta sin tiempo: D = (línea de cierre − media)/sd; P = −0,1448 − 0,769·D; **P ≤ −1 (D ≥ +1,112) → Menos; P ≥ +1 (D ≤ −1,489) → Más.** Media y sd = líneas de las OTRAS temporadas 2007-13 (solo líneas). Cuota 1,909. Días y z como siempre.
**Un solo intento, los dos lados juntos.** Confirma si n ≥ 60, ROI ≥ 5 %, z por día ≥ 1,65 y medio punto peor > 0. Aprueba del todo si además, sumando 2014-26: n ≥ 200, z ≥ 2,5, medio punto peor con ROI ≥ 3 %, los dos lados > 0 en 2007-13, mayoría de temporadas en verde, y aguanta sin los 5 mejores días.
Informativo: línea de apertura de SBR; comparación de SBR con ESPN en 2014-21 para ver que las dos fuentes dicen lo mismo.
- Fallo mío en la primera pasada: leía la columna del 4.º cuarto como marcador final (salía «acierta 100 %»). No enseñó ningún resultado real; corregido el número de columna, nada más.

# RESULTADOS (1/01/2027): NADA APRUEBA. 33 variantes (22 copias, 10 ajustes propios, 1 examen limpio)
## Fase 1, copia de la fórmula (salida_fase1.txt)
| Mercado | Menos | Más |
|---|---|---|
| MLB (apertura) | +1,1 / +7,0 % (z 0,50 / 2,57): no pasa | +4,1 / +7,4 % pasa; CIEGO +3,5 % (n 683, z 0,99) **no aprueba**; media carrera peor −5,0 %; al cierre −6,5 % |
| MLB 5 entradas | −12,8 / +5,5 % | −11,5 / −4,2 % |
| Universitario fútbol am. | +2,3 / +5,4 % (z 0,62 / 1,51) | −1,7 / 0,0 % |
| CFL + UFL + XFL + pret. NFL | +4,3 % (n 213, z 0,61), 2.ª mitad −10,2 % | +2,3 % (n 115) |
| Invierno + Clásico (Kalshi) | **+30,3 % (n 17, z 1,88)** | n 6 |
| WNBA | −12,7 / +16,1 % | −13,9 % |
| Las Vegas · NBL · pret. NBA | −17,3 % · −4,1 % · n 9 | +11,6 % (n 65, z 1,0) · n 15 · n 29 |
| Universitario femenino | **−12,8 % (n 1.232, z −4,8)**: aquí la línea alta NO está alta | −10,6 % |
| Hockey univ. · pret. NHL | +14,4 % (n 36) · +13,7 % (n 134, z 1,83; 2.ª mitad −1,0 %, medio gol peor +1,2 %) | n 4 · n 1 |
| 21 ligas de baloncesto (Kalshi) | +1,6 % (n 72) | +0,9 % (n 61) |
## Fase 2, fórmula propia (salida_fase2.txt)
Solo pasa universitario de fútbol americano, Menos: +8,1 % (z 1,49), +11,2 % (z 2,34) y CIEGO **+5,7 % (n 795, z 1,60; se pedía 2)**: no aprueba. Es casi todo viento raro. Congelada en `ncaaf_papel.json`.
## Examen limpio, pretemporada NFL 2007-13
Lo que en 2014-26 daba +15,4 % (n 173) da **−7,7 % (n 89, z −0,87)** en años que nadie había mirado; medio punto peor −12,0 %. **Cerrado.** Recordatorio de lo que valen las pistas sacadas después de mirar.
## Por qué funciona en unos sitios y en otros no (salida_pendiente.txt)
Lo que se queda corto el resultado por cada punto que la línea se aleja de lo normal: pretemporada MLB −0,88 (z −9), béisbol universitario −0,17 con la línea final (z −3,5), MLB −0,07, universitario de fútbol americano −0,06, WNBA −0,04, universitario femenino +0,04. El fallo es propio del béisbol poco vigilado; en los demás mercados vigilados la línea extrema está bien puesta. En invierno, −0,62 ± 0,35 (n 126).
## Dudas del béisbol de invierno
Las 9 apuestas mexicanas son TODAS del mismo campo (Charros, en Zapopan, 1.560 m de altitud) y siempre a la línea 13,5; 2 son del Cibao y 6 del Clásico. Son 17 casos de 4 sitios: no es prueba de nada todavía. La cuota de compra del Menos fue de 1,42 a 2,29 (media 1,66 en México).
**Regla congelada (papel):** `invierno.json` + `invierno_papel.py`: P ≤ −1 → Menos. En la práctica, línea ≥ centro + 1,95 (11,75 en México y Dominicana, 13,1 en Venezuela) con temperatura normal; 1,2 carreras menos por cada 5 °C de frío raro.
**Examen:** se mira el 15/02/2027 (solo informativo) y se decide con n ≥ 60 apuestas nuevas, ≥ 4 campos, ninguno con más de la mitad; aprueba con ROI ≥ 5 % y z por día ≥ 1,65. Lo previsible es llegar a 60 en enero de 2028.
## Fallos encontrados
- `viento_cfl_rugby`: los 55 precios de Kalshi de la CFL tomaban la hora del FINAL como inicio (cuotas de 1,008): eran en directo. Su conclusión (no) no cambia, pero esos números no valen.
- Mío: en baloncesto de Kalshi se colaban compras viejas a céntimos (+542 %). Ahora se exige que las dos compras cuadren (suma 0,90-1,15) y precio 0,30-0,75.
- Mío: un `import descarga` cogió el programa de otra carpeta, que intentó abrir `/home/user/ag_datos/gefs` para escribir; es una carpeta y falló sin tocar nada.
- F5: la tabla empieza en junio de 2025, no en 2024.
## Sin datos (no es un «no»)
Lacrosse, Liga Mexicana de verano, Triple-A, Puerto Rico, Australia y sófbol: nadie da gratis línea de total (Kalshi solo ganador). Ciegos ajenos sin abrir: F5 jul-oct 2026, WNBA 2024-26, pretemporada NBA 2025-26, último cuarto del femenino. El del universitario de fútbol americano (2024-26 y campos reservados de `ncaaf_viento`) SÍ se ha abierto aquí, para la fórmula propia que pasó.
- Universitario de fútbol americano, más detalle: el +5,7 % del CIEGO sale de los campos reservados antes de 2024 (+9,2 %, n 492); en 2024-26, con cuota real, +0,0 % (n 303). Papel con pocas esperanzas.
