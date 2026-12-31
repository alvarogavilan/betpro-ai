# Faltas → tarjeta: protocolo escrito el 31/12/2026, antes de bajar el relato y de cruzar nada con cuotas
**Idea del usuario.** Si un jugador lleva muchas faltas, ¿cuántas veces ve la amarilla, cuánto pagaba y qué se habría ganado?
**Ya visto antes de escribir esto** (y por tanto no es prueba): tarjeta a partido acabado según faltas totales (4 % con 0 … 41 % con 5 o más); la cuota de tarjeta de DraftKings pierde alrededor del 25-30 % sin filtro.
**Causas.** (a) Reiteración: el reglamento manda amonestar al que infringe con persistencia, así que la k-ésima falta debería costar más tarjeta que la primera al MISMO jugador. (b) Quien lleva k faltas las seguirá haciendo (duro, mal emparejado, superado). (c) Mala suerte que revierte: muchas faltas y pocas tarjetas. (d) El regateador rival y el árbitro.

## 1. En directo (relato de ESPN, 2023-24 a 2026-27)
Fases: ENTRENO hasta 30/06/2025 · ELEGIR 01/07/2025-30/06/2026 · CIEGO 01/07/2026-30/12/2026. Todo dato de jugador, árbitro o equipo, solo con días anteriores.
- **Unidad.** Cada falta SIN tarjeta en su mismo lance de un jugador que sigue en el campo; y foto cada 10 minutos (10, 20 … 80) de todos los que están en el campo sin tarjeta. **Acierto:** amarilla o roja después y antes de ser cambiado. Si lo cambian, la apuesta pierde.
- **¿Sube o solo refleja?** Se separa P(tarjeta) en faltas futuras × P(tarjeta | falta). Prueba: P(tarjeta | falta k-ésima) con regresión que ya lleva al jugador, árbitro, puesto, minuto y marcador; y comparación del mismo jugador consigo mismo (faltas 1.ª, 2.ª, 3.ª… reales frente a lo esperado por su propia media de otros partidos).
- **Modelo.** Logística con: k, minuto, ritmo de tarjetas y de faltas del jugador, tarjetas por falta del jugador, árbitro, puesto, marcador, faltas en los últimos 10 minutos, falta en campo propio, amarillas ya sacadas, apercibido, fase copa/liga. Se ajusta en ENTRENO; en ELEGIR se decide si las variables extra mejoran (log-loss) y CIEGO comprueba la calibración una vez.
- **Dinero.** No hay cuotas históricas en directo. Se da la cuota mínima (1,03/p) y una estimación rotulada ESTIMADA con margen del 10, 20 y 30 % en dos supuestos: la casa ajusta la cuota con las faltas (se pierde justo el margen) y la casa solo mira al jugador y el tiempo que queda.

## 2. Antes del partido (cuota REAL de DraftKings, titulares)
Fases: ENTRENO hasta 30/09/2026 (abril-julio incluido donde lo haya) · ELEGIR octubre · CIEGO noviembre-diciembre. Última cuota previa; se repite con la de apertura. Un usuario pierde si el jugador no ve tarjeta.
Señales (cortes fijados aquí):
 - S1 mala suerte: ≥ 10 titularidades previas, ≥ 1,5 faltas por partido y tarjetas ≤ 60 % de las que tocan por sus faltas y puesto.
 - S2 emparejamiento: defensa, lateral o medio defensivo contra un equipo cuyo jugador que más faltas recibe (titular, de su banda si es lateral) recibe ≥ 2,5 por partido.
 - S3 árbitro estricto: ≥ 10 partidos previos y tarjetas por partido en el cuarto más alto de su liga.
 - S4 partido caliente: la suma de tarjetas por partido de los dos equipos (≥ 8 previos) en el cuarto más alto.
 - S5 duro de verdad: ≥ 2 faltas por partido.
 - Combinaciones: S1+S2, S1+S3, S2+S3, S3+S4, S5+S3, S5+S2, S2+S3+S4, S1+S3+S4 (13 variantes en tarjeta).
 - Modelo: logística con las mismas causas y la cuota, ajustada en ENTRENO; se apuesta si p × cuota ≥ 1,00 / 1,05 / 1,10.
Mercados de faltas cometidas (1+, 2+, 3+): S2, S5, árbitro que pita mucho (cuarto alto), S5+árbitro, S2+S5 y el modelo con tres umbrales. Faltas recibidas (1+, 2+, 3+): el que recibe ≥ 2,5 por partido, rival que comete mucho (cuarto alto), árbitro, los pares, y el modelo.
Al ciego pasa lo que gane con z > 1 en ENTRENO y ELEGIR (errores agrupados por partido). Aprueba con ROI > 0, z ≥ 2 y n ≥ 100 en ciego, y aguantando cuota 3 % peor y cortes vecinos.

## 3. La pregunta literal
Jugadores que ACABARON con 5 o más faltas: cuántos vieron tarjeta y qué habría pagado la cuota previa. Se rotula «no se puede saber antes».

## Congelado el 31/12/2026 antes de abrir el ciego
- Antes del partido: de 50 variantes, NINGUNA gana con z > 1 y muestra suficiente en ENTRENO y ELEGIR. No pasa nada al ciego; noviembre-diciembre solo se usa para la suma del año, sin elegir nada. ESPN dejó de publicar el árbitro en octubre de 2026: las señales con árbitro solo tienen datos hasta septiembre.
- En directo: queda el modelo completo (mejor log-loss en ELEGIR). El ciego comprueba su calibración una vez.
- Cambios sobre el protocolo hechos antes del ciego: sin porteros en los modelos; se añade «acaba de hacer falta» y la zona de la falta. El relato no trae avisos verbales.

## Resultado (31/12/2026)
**No aprueba nada.** 20.190 partidos con relato, 454.384 faltas. Tras la falta 1/2/3/4/5+ sin tarjeta, el jugador la ve DESPUÉS el 12,7 / 11,7 / 11,0 / 10,1 / 8,4 % de las veces (antes del 80: 14,3 / 13,6 / 13,2 / 12,9 / 11,7 %; desde el 80: 2,7 / 2,8 / 3,3 / 3,4 / 3,1 %). El 20-45 % «a partido acabado» incluye la tarjeta sacada en esa misma falta.
Reiteración: existe pero es pequeña. A igual minuto, jugador, árbitro y puesto, los momios de tarjeta en la 4.ª falta son ×1,17 (z 4,9) y en la 5.ª ×1,24 (z 4,0) frente a la 1.ª. Pesan más el minuto y dónde fue (campo propio 21 %, presión arriba 10,5 %).
El modelo está bien calibrado a ciegas (prevé 27,0 y sale 27,4; prevé 32,2 y sale 34,3), pero sirve para saber la cuota mínima, no hay prueba de que alguna casa la pague.
Precios: ninguna cuota en directo real. La de DraftKings es previa y las señales son de días anteriores más la alineación; la hora que guarda ESPN es posterior al partido y no prueba cuándo se tomó, por eso se repite con la de apertura.
